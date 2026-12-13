import { readingProgress } from "./_reading.js";

// Runs inside the opaque preview sandbox. Keep its viewport the size of the
// screen so vh units, sticky navigation and fixed controls keep working.
function trackDocument(id) {
  addEventListener("DOMContentLoaded", () => {
    const root = document.scrollingElement || document.documentElement;
    const style = document.createElement("style");
    style.textContent = `
      html { overflow-y: hidden !important; overscroll-behavior-y: auto !important; }
      html, body { scrollbar-width: none !important; }
      html::-webkit-scrollbar, body::-webkit-scrollbar { display: none !important; }
    `;
    document.head.append(style);

    let lastHeight = -1;
    let applied = 0;
    let jumpTimer;
    function measure() {
      const height = root.scrollHeight;
      if (height === lastHeight) return;
      lastHeight = height;
      parent.postMessage({ type: "reader:height", id, height }, "*");
    }
    const observer = new ResizeObserver(measure);
    observer.observe(document.documentElement);
    if (document.body) observer.observe(document.body);
    addEventListener("resize", measure);
    addEventListener("load", measure, true);
    addEventListener("message", event => {
      const data = event.data;
      if (event.source !== parent || data?.type !== "reader:scroll" || data.id !== id) return;
      // scrollIntoView can also animate the parent. Let the document finish first.
      if (jumpTimer || Math.abs(window.scrollY - applied) >= 1) return;
      if (Math.abs(data.top - window.scrollY) < 1) return;
      window.scrollTo({ top: data.top, behavior: "instant" });
      applied = window.scrollY;
    });
    // In-page anchors, focus jumps and document scripts can initiate scrolling.
    addEventListener("scroll", () => {
      // Scrolling the parent mid-animation cancels smooth anchor jumps in Chromium.
      clearTimeout(jumpTimer);
      jumpTimer = null;
      if (Math.abs(window.scrollY - applied) < 1) return;
      jumpTimer = setTimeout(() => {
        jumpTimer = null;
        applied = window.scrollY;
        parent.postMessage({ type: "reader:jump", id, top: applied }, "*");
      }, 100);
    });
    measure();
  }, { once: true });
}

export function pageScroller(frame, toolbar) {
  const stage = frame.parentElement;
  const progress = readingProgress();
  let id = 0;
  function sync() {
    frame.contentWindow?.postMessage({ type: "reader:scroll", id, top: window.scrollY }, "*");
  }
  new ResizeObserver(() => {
    document.body.style.setProperty("--toolbar", toolbar.offsetHeight + "px");
  }).observe(toolbar);
  window.addEventListener("scroll", sync, { passive: true });
  window.addEventListener("message", event => {
    const data = event.data;
    if (event.source !== frame.contentWindow || data?.id !== id) return;
    if (data.type === "reader:height" && Number.isFinite(data.height)) {
      stage.style.setProperty("--document-height", Math.max(0, Math.min(data.height, 1e7)) + "px");
      progress.measured();
      sync();
    } else if (data.type === "reader:jump" && Number.isFinite(data.top)) {
      window.scrollTo({ top: data.top, behavior: "instant" });
    }
  });
  return (page, doc, version) => {
    progress.begin(doc, version);
    id++;
    window.scrollTo({ top: 0, behavior: "instant" });
    stage.style.removeProperty("--document-height");
    // Only instrument the transient preview. Keep the original snapshot intact.
    const doctype = page.match(/^\s*<!doctype\s+html[^>]*>/i)?.[0] || "";
    const hook = `<script>(${trackDocument})(${id})</script>`;
    frame.srcdoc = doctype + hook + page.slice(doctype.length);
  };
}
