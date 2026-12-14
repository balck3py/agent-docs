import { isAdaptive, themedPage } from "./_palette.js";
import { preview } from "./_formats.js";

// Library previews are passive snapshots. Do not enable scripts, forms,
// same-origin access or remote resources, even for an authenticated owner.
const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">`;
const style = `<style>html{scrollbar-width:none}body{margin:0}
  img:not([src^="data:"]){visibility:hidden}
  *{animation:none!important;transition:none!important}</style>`;

export function covers() {
  const pending = new Set();
  const active = new Map();
  const sources = new WeakMap();
  const loaded = new Set();
  // Passive frames cannot listen for theme messages. Repaint only these
  // thumbnails from their existing markup without fetching the file again.
  const prefix = () => '<!doctype html><html data-theme="' + document.documentElement.dataset.theme + '">';
  document.addEventListener("appearancechange", () => {
    for (const cover of loaded) {
      const frame = cover.querySelector('iframe[data-mode="adaptive"]');
      if (frame) frame.srcdoc = frame.srcdoc.replace(/^<!doctype html><html data-theme="(light|dark)">/, prefix());
    }
  });
  const resize = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      target.style.setProperty("--scale", contentRect.width * .86 / 800);
    }
  });

  async function load(cover) {
    const doc = sources.get(cover);
    const controller = new AbortController();
    active.set(cover, controller);
    try {
      const path = "/api/docs/" + encodeURIComponent(doc.id) + "/v/" + doc.latest;
      const response = await fetch(path, { cache: "no-store", signal: controller.signal });
      if (!response.ok) return;
      const raw = await response.text();
      if (controller.signal.aborted || !cover.isConnected) return;
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "");
      frame.setAttribute("inert", "");
      frame.tabIndex = -1;
      frame.referrerPolicy = "no-referrer";
      frame.title = "Static document preview";
      const page = preview(raw, doc.format || "html");
      const adaptive = isAdaptive(raw, doc.format);
      frame.dataset.mode = adaptive ? "adaptive" : "original";
      frame.srcdoc = (adaptive ? prefix() : "<!doctype html>") + policy + style + (adaptive ? themedPage(page, "cover") : page);
      cover.append(frame);
      resize.observe(cover);
      loaded.add(cover);
      cover.classList.add("ready");
    } catch {
      // A failed preview must leave the link, title and format accessible.
    } finally {
      active.delete(cover);
      pump();
    }
  }

  function pump() {
    for (const cover of pending) {
      if (active.size >= 3) break;
      pending.delete(cover);
      if (cover.isConnected && !loaded.has(cover)) load(cover);
    }
  }

  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        if (!active.has(target) && !loaded.has(target)) pending.add(target);
      } else {
        pending.delete(target);
        if (loaded.size > 16 && loaded.delete(target)) {
          target.querySelector("iframe")?.remove();
          target.classList.remove("ready");
          resize.unobserve(target);
        }
      }
    }
    pump();
  }, { rootMargin: "200px" });

  return {
    watch(cover, doc) {
      sources.set(cover, doc);
      observer.observe(cover);
    },
    clear() {
      observer.disconnect();
      observer.takeRecords();
      resize.disconnect();
      pending.clear();
      loaded.clear();
      for (const controller of active.values()) controller.abort();
    },
  };
}
