import { paletteCSS, isAdaptive, themedPage } from "./_palette.js";

const root = document.documentElement;
const media = matchMedia("(prefers-color-scheme: dark)");
const key = "ad:theme";
const palette = document.createElement("style");
palette.textContent = paletteCSS;
document.head.append(palette);
const selectors = document.querySelectorAll("[data-theme-picker]");
let preference;

function apply(value) {
  preference = ["light", "dark"].includes(value) ? value : "system";
  const theme = preference === "system" ? (media.matches ? "dark" : "light") : preference;
  for (const select of selectors) {
    select.value = preference;
    select.parentElement.title = "Appearance · " + select.selectedOptions[0].textContent;
  }
  if (theme === root.dataset.theme) return;
  root.dataset.theme = theme;
  document.dispatchEvent(new Event("appearancechange"));
}
for (const select of selectors) {
  select.addEventListener("change", () => {
    apply(select.value);
    try { localStorage.setItem(key, preference); } catch { /* Keep the current tab usable. */ }
  });
}
media.addEventListener("change", () => { if (preference === "system") apply(preference); });
window.addEventListener("storage", event => {
  if (event.key === key || event.key === null) apply(event.newValue);
});
try { apply(localStorage.getItem(key)); } catch { apply("system"); }

// Attach once per live frame. Never replace an active document on a theme switch.
export function themeFrame(frame) {
  function sync() {
    if (frame.dataset.mode !== "adaptive") return;
    frame.contentWindow?.postMessage({ type: "agent-docs:theme", theme: root.dataset.theme }, "*");
  }
  frame.addEventListener("load", sync);
  document.addEventListener("appearancechange", sync);
  return (page, content, format) => {
    const adaptive = isAdaptive(content, format);
    frame.dataset.mode = adaptive ? "adaptive" : "original";
    return adaptive ? themedPage(page, "view", root.dataset.theme) : page;
  };
}
