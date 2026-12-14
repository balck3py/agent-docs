import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { runInNewContext } from "node:vm";
import { authoringWarnings } from "../lib/authoring.mjs";
import { bridge, htmlTheme, isAdaptive, themedPage } from "../public/_palette.js";

const adaptive = '<meta name="agent-docs-theme" content="adaptive">';
const viewport = '<meta name="viewport" content="width=device-width">';
const source = '<!doctype html><html><head>' + viewport + adaptive + '</head><body>Report</body></html>';

it("recognizes explicit theme opt-in without treating examples or legacy documents as adaptive", () => {
  assert.equal(htmlTheme(source), "adaptive");
  assert.equal(htmlTheme("<META content='Adaptive' name = agent-docs-theme>"), "adaptive");
  assert.equal(htmlTheme('<meta name=agent-docs-theme content=original>'), "original");
  for (const html of ["<h1>Legacy</h1>", "<body>" + adaptive, "</head>" + adaptive,
    "<!--" + adaptive + "-->", "<script>let sample = '" + adaptive + "'</script>",
    "<style>/*" + adaptive + "*/</style>", "<template>" + adaptive + "</template>",
    " ".repeat(65536) + adaptive, adaptive.replace("adaptive", "unknown")]) {
    assert.equal(isAdaptive(html, "html"), false);
  }
});

it("adapts Markdown and SVG with a dark media query, preserving fixed SVG", () => {
  assert.equal(isAdaptive("# Heading", "md"), true);
  assert.equal(isAdaptive("<svg><text>Hello</text></svg>", "svg"), false);
  const diagram = readFileSync(new URL("../public/templates/flow.svg", import.meta.url), "utf8");
  assert.equal(isAdaptive(diagram, "svg"), true);
});

it("initializes the sandbox before authored scripts and accepts only resolved parent themes", () => {
  const parent = {}, root = { dataset: {} }, events = [];
  let message;
  const window = {
    addEventListener(type, listener) { if (type === "message") message = listener; },
    dispatchEvent(event) { events.push([event.type, event.detail.theme]); },
  };
  const document = { documentElement: root, currentScript: { dataset: { initial: "dark" } } };
  runInNewContext(bridge, { window, parent, document, CustomEvent });
  assert.equal(root.dataset.theme, "dark");
  function send(theme, sender = parent, type = "agent-docs:theme") {
    message({ source: sender, data: { type, theme } });
  }
  send("light", {});
  send("light", parent, "other");
  send("system");
  send("dark");
  assert.equal(root.dataset.theme, "dark");
  send("light");
  assert.equal(root.dataset.theme, "light");
  assert.deepEqual(events, [["agent-docs:themechange", "dark"], ["agent-docs:themechange", "light"]]);
});

it("keeps passive thumbnails script-free and separates live, print and standalone themes", () => {
  const view = themedPage(source, "view", "dark");
  assert.ok(view.startsWith("<!doctype html>"));
  assert.ok(view.indexOf(bridge) < view.indexOf("Report"));
  assert.match(view, /data-initial="dark"/);
  assert.doesNotMatch(themedPage(source, "cover"), /<script/);
  assert.match(themedPage(source, "print", "dark"), /data-initial="light"/);
  const offline = themedPage(source, "download");
  assert.match(offline, /matchMedia/);
  assert.match(offline, /beforeprint/);
  assert.doesNotMatch(offline, /postMessage|reader:scroll|localStorage/);
});

it("warns about incompatible colors, missing declarations and canvas redraws without flagging fixed artwork", () => {
  const fixed = '<style>body{color:black;background:#fff}</style><canvas></canvas>';
  assert.deepEqual(authoringWarnings(source), []);
  assert.equal(authoringWarnings(source + fixed).length, 3);
  assert.deepEqual(authoringWarnings(source.replace("adaptive", "original") + fixed), []);
  assert.match(authoringWarnings(source.replace(adaptive, ""))[0], /agent-docs-theme/);
  assert.match(authoringWarnings(source.replace("adaptive", "auto"))[0], /original/);
  assert.match(authoringWarnings(source + '<style>:root{--ad-text:red}</style>')[0], /--ad-/);
  assert.deepEqual(authoringWarnings(source + '<canvas></canvas><script>addEventListener("agent-docs:themechange", draw)</script>'), []);
});
