// Preferences and positions are optional. Private browsing or a full quota
// must never prevent a document from opening.
function read(key) {
  try { return JSON.parse(localStorage.getItem("ad:" + key)); }
  catch { return null; }
}

function write(key, value) {
  try { localStorage.setItem("ad:" + key, JSON.stringify(value)); }
  catch { /* Storage may be disabled. */ }
}

export function readerSettings(setWidth) {
  const phone = matchMedia("(max-width: 640px), (pointer: coarse) and (max-height: 500px)");
  const widthKey = () => phone.matches ? "phone-width" : "desktop-width";
  function apply() {
    const width = read(widthKey());
    const fallback = phone.matches ? "fill" : "wide";
    setWidth(["narrow", "default", "wide", "fill"].includes(width) ? width : fallback);
  }
  apply();
  phone.addEventListener("change", apply);
  return {
    choose(width) {
      write(widthKey(), width);
      setWidth(width);
    },
    // Preserve the existing preference across viewer upgrades.
    toolbarHidden: () => read("immersive") !== false,
    rememberToolbarHidden: value => write("immersive", value),
  };
}

// Keep a bounded list of fractions. No HTML, titles, access keys or URLs.
export function readingProgress() {
  history.scrollRestoration = "manual";
  let key, timer, pending, lastTop;
  function flush() {
    clearTimeout(timer);
    if (!key || pending != null || lastTop == null) return;
    const range = document.documentElement.scrollHeight - innerHeight;
    if (range <= 0) return;
    const saved = read("positions");
    const entries = Array.isArray(saved) ? saved.filter(e => e?.key && e.key !== key) : [];
    if (lastTop > 0) entries.unshift({ key, ratio: Math.min(1, lastTop / range) });
    write("positions", entries.slice(0, 100));
    lastTop = null;
  }
  window.addEventListener("scroll", () => {
    if (!key || pending != null) return;
    lastTop = window.scrollY;
    clearTimeout(timer);
    timer = setTimeout(flush, 200);
  }, { passive: true });
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  return {
    begin(doc, version) {
      flush();
      lastTop = null;
      key = [doc.id, doc.createdAt, version].join("/");
      const saved = read("positions");
      const ratio = Array.isArray(saved) && saved.find(e => e?.key === key)?.ratio;
      pending = Number.isFinite(ratio) && ratio > 0 && ratio <= 1 ? ratio : 0;
    },
    measured() {
      if (pending == null) return;
      const range = document.documentElement.scrollHeight - innerHeight;
      // A long document may still be waiting for images or a script to render.
      if (pending && range <= 0) return;
      const top = pending * range;
      pending = null;
      window.scrollTo({ top, behavior: "instant" });
    },
  };
}

export function watchVersions({ current, check, open, showToast }) {
  const banner = document.getElementById("update-banner");
  const button = document.getElementById("open-latest");
  let checking = false, dismissed = 0, offered = 0, lastCheck = 0;
  async function poll() {
    const doc = current();
    if (!doc || document.hidden || checking || Date.now() - lastCheck < 5000) return;
    if (!doc.isOwner && !doc.member && doc.shareVersion != null) return;
    checking = true;
    lastCheck = Date.now();
    try {
      const next = await check();
      if (doc !== current() || next.createdAt !== doc.createdAt || next.latest <= Math.max(doc.latest, dismissed)) return;
      offered = next.latest;
      document.getElementById("update-label").textContent = "Version " + offered + " available";
      banner.hidden = false;
    } catch (err) {
      if ([401, 403, 404].includes(err.status)) banner.hidden = true;
    } finally { checking = false; }
  }
  button.onclick = async () => {
    button.disabled = true;
    try { await open(); }
    catch (err) { showToast(err.message); }
    finally { button.disabled = false; }
  };
  document.getElementById("dismiss-update").onclick = () => {
    dismissed = offered;
    banner.hidden = true;
  };
  window.addEventListener("focus", poll);
  document.addEventListener("visibilitychange", poll);
  setInterval(poll, 90000);
  return () => {
    if (current().latest >= offered) banner.hidden = true;
  };
}
