import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { runInNewContext } from "node:vm";
import { applyPreviewPolicy, bridge, previewPolicy, themedPage } from "../public/_palette.js";
import { pageScroller } from "../public/_scroll.js";
import { downloadHtml, printPdf } from "../public/_download.js";

const cspTag = `<meta http-equiv="Content-Security-Policy" content="${previewPolicy}">`;

function withDom(fn) {
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    history: globalThis.history,
    ResizeObserver: globalThis.ResizeObserver,
    innerHeight: globalThis.innerHeight,
  };
  const winListeners = new Map();
  const docListeners = new Map();
  const scrolls = [];
  const appended = [];
  let blobParts = null;

  const windowMock = {
    scrollY: 0,
    addEventListener(type, listener) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      winListeners.get(type)?.delete(listener);
    },
    scrollTo(opts) {
      scrolls.push(opts);
      if (typeof opts?.top === "number") windowMock.scrollY = opts.top;
    },
  };

  const documentMock = {
    hidden: false,
    documentElement: { scrollHeight: 1200 },
    body: {
      style: { setProperty() {} },
      append(node) { appended.push(node); },
    },
    addEventListener(type, listener) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(listener);
    },
    createElement(tag) {
      const attrs = new Map();
      return {
        tagName: tag.toUpperCase(),
        contentWindow: {},
        setAttribute(k, v) { attrs.set(k, String(v)); },
        getAttribute(k) { return attrs.get(k); },
        remove() {},
        click() {},
      };
    },
  };

  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;
  const origBlob = globalThis.Blob;
  const origSetTimeout = globalThis.setTimeout;

  globalThis.window = windowMock;
  globalThis.document = documentMock;
  globalThis.history = { scrollRestoration: "auto" };
  globalThis.innerHeight = 800;
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  globalThis.setTimeout = (...args) => {
    const timer = origSetTimeout(...args);
    timer.unref?.();
    return timer;
  };
  globalThis.Blob = class extends origBlob {
    constructor(parts, opts) {
      super(parts, opts);
      blobParts = parts;
    }
  };
  URL.createObjectURL = () => "blob:mock";
  URL.revokeObjectURL = () => {};

  try {
    return fn({
      windowMock,
      winListeners,
      scrolls,
      appended,
      getBlobParts: () => blobParts,
    });
  } finally {
    globalThis.setTimeout = origSetTimeout;
    globalThis.Blob = origBlob;
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    for (const [key, val] of Object.entries(saved)) {
      if (val === undefined) delete globalThis[key];
      else globalThis[key] = val;
    }
  }
}

it("places the preview CSP meta immediately after doctype and before every script, handling BOM and missing doctype", () => {
  const cases = [
    ["<!doctype html><script>alert(1)</script><body>ok</body>", "<!doctype html>"],
    ["\uFEFF<!doctype html><script>alert(1)</script><body>ok</body>", "<!doctype html>"],
    ["<!DOCTYPE HTML><head><script>alert(1)</script></head>", "<!DOCTYPE HTML>"],
    ["  \uFEFF<!DOCTYPE html><html><script>alert(1)</script></html>", "<!DOCTYPE html>"],
    ["\uFEFF  <!DOCTYPE html><html><script>alert(1)</script></html>", "  <!DOCTYPE html>"],
    ["<script>alert(1)</script><p>no doctype</p>", ""],
  ];
  for (const [input, expectedPrefix] of cases) {
    const out = applyPreviewPolicy(input);
    assert.ok(!out.includes("\uFEFF"), "BOM must be stripped before doctype");
    assert.ok(out.startsWith(expectedPrefix + cspTag), `Expected CSP right after "${expectedPrefix}"`);
    assert.ok(out.indexOf(cspTag) < out.indexOf("<script>"), "CSP must precede authored <script>");
  }
});

it("protects both adaptive and original preview HTML while keeping downloaded HTML free of preview CSP", () => {
  const raw = '<!doctype html><html><head><meta name="agent-docs-theme" content="adaptive"></head><body><script>1</script></body></html>';
  const adaptiveView = applyPreviewPolicy(themedPage(raw, "view", "dark"));
  assert.ok(adaptiveView.startsWith("<!doctype html>" + cspTag));
  assert.ok(adaptiveView.indexOf(cspTag) < adaptiveView.indexOf(bridge));
  assert.ok(adaptiveView.indexOf(cspTag) < adaptiveView.indexOf("<script>1</script>"));

  const originalRaw = "<!doctype html><html><head><script>1</script></head><body>legacy</body></html>";
  const originalView = applyPreviewPolicy(originalRaw);
  assert.ok(originalView.startsWith("<!doctype html>" + cspTag));
  assert.ok(originalView.indexOf(cspTag) < originalView.indexOf("<script>1</script>"));

  const download = themedPage(raw, "download");
  assert.ok(!download.includes("Content-Security-Policy"));
});

it("explicitly forbids silent network and embedding exfiltration vectors in previewPolicy", () => {
  const directives = new Map(
    previewPolicy.split(";").map(part => {
      const [name, ...values] = part.trim().split(/\s+/);
      return [name, values];
    }),
  );
  assert.deepEqual(directives.get("default-src"), ["'none'"]);
  assert.deepEqual(directives.get("connect-src"), ["'none'"]);
  assert.deepEqual(directives.get("form-action"), ["'none'"]);
  assert.deepEqual(directives.get("object-src"), ["'none'"]);
  assert.deepEqual(directives.get("media-src"), ["'none'"]);
  assert.deepEqual(directives.get("frame-src"), ["'none'"]);
  assert.deepEqual(directives.get("worker-src"), ["'none'"]);
  assert.deepEqual(directives.get("base-uri"), ["'none'"]);
  assert.deepEqual(directives.get("font-src"), ["data:"]);
  assert.deepEqual(directives.get("style-src"), ["'unsafe-inline'"]);
  assert.deepEqual(directives.get("script-src"), ["'unsafe-inline'"]);
  assert.deepEqual(directives.get("img-src"), ["data:", "blob:"]);
  for (const values of directives.values()) {
    assert.ok(!values.some(v => /^https?:|\*$/i.test(v)));
  }
});

it("wires applyPreviewPolicy into live viewer and print sandbox srcdoc without adding CSP to downloadHtml", () => {
  const scrollSrc = readFileSync(new URL("../public/_scroll.js", import.meta.url), "utf8");
  const downloadSrc = readFileSync(new URL("../public/_download.js", import.meta.url), "utf8");
  assert.match(scrollSrc, /frame\.srcdoc\s*=\s*applyPreviewPolicy\(/);
  assert.match(downloadSrc, /sheet\.srcdoc\s*=\s*applyPreviewPolicy\(/);

  withDom(({ winListeners, appended, getBlobParts }) => {
    const stageStyle = new Map();
    const frame = {
      contentWindow: {},
      parentElement: { style: { setProperty(k, v) { stageStyle.set(k, v); }, removeProperty(k) { stageStyle.delete(k); } } },
      srcdoc: "",
    };
    const toolbar = { offsetHeight: 48 };
    const display = pageScroller(frame, toolbar);

    const raw = "\uFEFF<!doctype html><html><head><script>console.log(1)</script></head><body>Hi</body></html>";
    display(raw, { id: "doc1", createdAt: "2026-01-01" }, 1);
    assert.ok(frame.srcdoc.startsWith("<!doctype html>" + cspTag));
    assert.ok(frame.srcdoc.indexOf(cspTag) < frame.srcdoc.indexOf("trackDocument"));
    assert.ok(frame.srcdoc.indexOf("trackDocument") < frame.srcdoc.indexOf("console.log(1)"));

    printPdf(raw, () => {});
    const sheet = appended.at(-1);
    assert.equal(sheet.getAttribute("sandbox"), "allow-scripts allow-modals");
    assert.ok(sheet.srcdoc.startsWith("<!doctype html>" + cspTag));
    assert.ok(sheet.srcdoc.indexOf(cspTag) < sheet.srcdoc.indexOf("agent-docs:ready"));
    assert.ok(sheet.srcdoc.indexOf("agent-docs:ready") < sheet.srcdoc.indexOf("console.log(1)"));
    for (const listener of winListeners.get("message") || []) {
      listener({ source: sheet.contentWindow, data: "agent-docs:printed" });
    }

    const cleanDownload = themedPage(raw, "download");
    downloadHtml(cleanDownload, "report-v1");
    const [downloadedText] = getBlobParts();
    assert.ok(!downloadedText.includes("Content-Security-Policy"));
  });
});

it("ignores forged, wrong-id, wrong-type, and non-finite postMessage attacks in pageScroller and trackDocument", () => {
  withDom(({ winListeners, scrolls }) => {
    const stageStyle = new Map();
    const frameWindow = { postMessage() {} };
    const frame = {
      contentWindow: frameWindow,
      parentElement: { style: { setProperty(k, v) { stageStyle.set(k, v); }, removeProperty(k) { stageStyle.delete(k); } } },
      srcdoc: "",
    };
    const display = pageScroller(frame, { offsetHeight: 48 });
    display("<!doctype html><body>Doc</body>", { id: "doc1", createdAt: "2026-01-01" }, 1);
    scrolls.length = 0;

    const onHostMessage = [...winListeners.get("message")].at(-1);
    // Attack pageScroller: forged source, wrong id, wrong type, non-finite height/top
    onHostMessage({ source: {}, data: { type: "reader:height", id: 1, height: 500 } });
    onHostMessage({ source: frameWindow, data: { type: "reader:height", id: 2, height: 500 } });
    onHostMessage({ source: frameWindow, data: { type: "reader:other", id: 1, height: 500 } });
    for (const bad of [NaN, Infinity, -Infinity, "500", null, undefined]) {
      onHostMessage({ source: frameWindow, data: { type: "reader:height", id: 1, height: bad } });
      onHostMessage({ source: frameWindow, data: { type: "reader:jump", id: 1, top: bad } });
    }
    assert.equal(stageStyle.has("--document-height"), false);
    assert.equal(scrolls.length, 0);

    // Valid host messages succeed and clamp height
    onHostMessage({ source: frameWindow, data: { type: "reader:height", id: 1, height: 5e8 } });
    assert.equal(stageStyle.get("--document-height"), "10000000px");
    onHostMessage({ source: frameWindow, data: { type: "reader:jump", id: 1, top: 240 } });
    assert.deepEqual(scrolls, [{ top: 0, behavior: "instant" }, { top: 240, behavior: "instant" }]);

    // Extract and run trackDocument inside a vm sandbox
    const hookMatch = frame.srcdoc.match(/<script>(\(function trackDocument[\s\S]*?\)\(\d+\))<\/script>/);
    assert.ok(hookMatch, "Expected trackDocument hook script in frame.srcdoc");

    const parentMock = { postMessage() {} };
    const docListeners = new Map();
    const sandboxListeners = new Map();
    const sandboxScrolls = [];
    const sandboxWindow = {
      scrollY: 0,
      scrollTo(opts) {
        sandboxScrolls.push({ top: opts.top, behavior: opts.behavior });
        if (typeof opts?.top === "number") sandboxWindow.scrollY = opts.top;
      },
    };
    const sandboxDocument = {
      documentElement: { scrollHeight: 1000 },
      scrollingElement: { scrollHeight: 1000 },
      head: { append() {} },
      body: null,
      createElement() { return { textContent: "" }; },
    };
    runInNewContext(hookMatch[1], {
      window: sandboxWindow,
      parent: parentMock,
      document: sandboxDocument,
      ResizeObserver: class { observe() {} },
      addEventListener(type, fn) {
        if (!sandboxListeners.has(type)) sandboxListeners.set(type, new Set());
        sandboxListeners.get(type).add(fn);
      },
      setTimeout,
      clearTimeout,
    });
    for (const fn of sandboxListeners.get("DOMContentLoaded") || []) fn();

    const onFrameMessage = [...sandboxListeners.get("message")].at(-1);
    onFrameMessage({ source: {}, data: { type: "reader:scroll", id: 1, top: 150 } });
    onFrameMessage({ source: parentMock, data: { type: "reader:scroll", id: 99, top: 150 } });
    onFrameMessage({ source: parentMock, data: { type: "other:scroll", id: 1, top: 150 } });
    for (const bad of [NaN, Infinity, -Infinity, "150", null, undefined]) {
      onFrameMessage({ source: parentMock, data: { type: "reader:scroll", id: 1, top: bad } });
    }
    assert.equal(sandboxScrolls.length, 0);

    onFrameMessage({ source: parentMock, data: { type: "reader:scroll", id: 1, top: 150 } });
    assert.deepEqual(sandboxScrolls, [{ top: 150, behavior: "instant" }]);
  });
});
