// The host and its isolated documents share one set of semantic colors.
const palette = {
  bg: ["#faf9f7", "#191919"],
  surface: ["#ffffff", "#242424"],
  "surface-hover": ["#f0efec", "#303030"],
  text: ["#242424", "#f0efed"],
  "text-secondary": ["#686764", "#aaa9a6"],
  border: ["#e5e3df", "#383838"],
  accent: ["#6840df", "#b39aff"],
  success: ["#18794e", "#63c799"],
  warning: ["#985c00", "#e8b86d"],
  danger: ["#c43d3d", "#ff9084"],
};

function declarations(theme) {
  const colors = Object.entries(palette).map(([name, pair]) =>
    "--ad-" + name + ":" + pair[theme === "dark" ? 1 : 0]);
  return "color-scheme:" + theme + ";" + colors.join(";");
}

const light = declarations("light"), dark = declarations("dark");
export const paletteCSS = `:root{${light}}
:root[data-theme="dark"]{${dark}}
@media (prefers-color-scheme:dark){:root:not([data-theme]){${dark}}}
@media print{:root,:root[data-theme]{${light};--ad-bg:#fff}}`;

// Only an explicit head declaration opts HTML into a different canvas.
// Inspect a bounded string, never parse untrusted HTML on the host origin.
export function htmlTheme(source) {
  const head = source.slice(0, 65536)
    .replace(/<!--[\s\S]*?(?:-->|$)|<(script|style|title|template|noscript)\b[^<>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "")
    .split(/<\/head\s*>|<body\b/i, 1)[0];
  for (const [tag] of head.matchAll(/<meta\s[^<>]*>/gi)) {
    const attributes = {};
    for (const match of tag.matchAll(/\s([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+))/g)) {
      attributes[match[1].toLowerCase()] = (match[2] ?? match[3] ?? match[4]).trim().toLowerCase();
    }
    if (attributes.name === "agent-docs-theme") return attributes.content || "invalid";
  }
  return null;
}

export function isAdaptive(source, format) {
  if (format === "md") return true;
  if (format === "svg") return /prefers-color-scheme\s*:\s*dark/i.test(source);
  return htmlTheme(source) === "adaptive";
}

// Runs in an opaque sandbox. The only input from the host is light or dark.
function receiveTheme() {
  const root = document.documentElement;
  function apply(theme) {
    if (theme !== "light" && theme !== "dark") return;
    if (root.dataset.theme === theme) return;
    root.dataset.theme = theme;
    window.dispatchEvent(new CustomEvent("agent-docs:themechange", { detail: { theme } }));
  }
  apply(document.currentScript.dataset.initial);
  window.addEventListener("message", event => {
    if (event.source === parent && event.data?.type === "agent-docs:theme") apply(event.data.theme);
  });
}

// Hash this constant script in the library CSP for the trusted template preview.
export const bridge = "(" + receiveTheme + ")()";

function standaloneTheme() {
  // When a download is republished, let the reader drive its theme again.
  if (window !== window.top && document.documentElement.dataset.theme) return;
  const media = matchMedia("(prefers-color-scheme: dark)");
  function apply(theme) {
    document.documentElement.dataset.theme = theme;
    window.dispatchEvent(new CustomEvent("agent-docs:themechange", { detail: { theme } }));
  }
  function update() { apply(media.matches ? "dark" : "light"); }
  update();
  media.addEventListener("change", update);
  addEventListener("beforeprint", () => apply("light"));
  addEventListener("afterprint", update);
}

export function injectHead(page, markup) {
  const clean = page.replace(/^(?:\s*\uFEFF)+/, "");
  const doctype = clean.match(/^\s*<!doctype\s+html[^>]*>/i)?.[0] || "";
  return doctype + markup + clean.slice(doctype.length);
}

// Meta CSP blocks silent background exfiltration (fetch/XHR/sendBeacon/img/font/form/media/iframe/worker);
// browser meta CSP cannot block top-less iframe self-navigation (window.location / meta refresh).
export const previewPolicy =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; object-src 'none'; media-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'";

export function applyPreviewPolicy(page) {
  return injectHead(page, `<meta http-equiv="Content-Security-Policy" content="${previewPolicy}">`);
}

export function themedPage(page, target, theme = "light") {
  const initial = target === "print" || theme !== "dark" ? "light" : "dark";
  const css = `<meta charset="utf-8"><style>${paletteCSS}
    :root{color:var(--ad-text);background:var(--ad-bg)}
    @media print{html{background:white}}</style>`;
  if (target === "cover") return injectHead(page, css);
  const script = target === "download" ? "(" + standaloneTheme + ")()" : bridge;
  return injectHead(page, css + `<script data-initial="${initial}">${script}</script>`);
}
