import { htmlTheme } from "../public/_palette.js";

// Advisory checks on common literal CSS declarations. Never execute or rewrite
// uploaded markup. This is not a CSS parser or an access-control boundary.
export function authoringWarnings(content, format = "html") {
  if (format === "svg") {
    return /<svg\b[^<>]*\bviewBox\s*=/.test(content) ? [] : ["Add a viewBox so the SVG scales at every reader width."];
  }
  if (format !== "html") return [];
  const warnings = new Set();
  const theme = htmlTheme(content);
  function inspect(css) {
    for (const declaration of css.split(";")) {
      const [name, value] = declaration.toLowerCase().split(":", 2).map(s => s.trim());
      if (!value) continue;
      if (theme === "adaptive" && name === "color" && !/^(?:var\(|inherit|currentcolor|unset|canvastext)/.test(value)) {
        warnings.add("Use var(--ad-text, #242424) for page text so it stays legible in both themes.");
      }
      if (theme === "adaptive" && (name.startsWith("--ad-") || name === "color-scheme")) {
        warnings.add("Let the reader set color-scheme and --ad-* variables. Use your own names for custom colors.");
      }
      if (theme !== "original" && /^background(-color|-image)?$/.test(name) && !/^(transparent|none|initial|unset|inherit)(\s*!important)?$/.test(value)) {
        warnings.add("Keep the page background transparent. Apply colors only to local elements.");
      }
      if (/^(min-|max-)?(width|inline-size)$/.test(name) && !/^(?:0+(?:px|r?em|ch|vw)?|100%)(?:\s*!important)?$/.test(value)
        && /^(?:[\d.]+(?:px|r?em|ch|vw|%)|min\(|clamp\()/.test(value)) {
        warnings.add("Use Fill with width:100% and min-width:0. Remove page width caps and viewport widths.");
      }
      if ((name === "height" && /^100[ds]?vh/.test(value)) || (/^overflow(-y)?$/.test(name) && /^(hidden|scroll)/.test(value))) {
        warnings.add("Let the reader scroll vertically. Remove page height locks and overflow overrides.");
      }
    }
  }
  const scripts = [];
  const html = content.replace(
    /<!--[\s\S]*?(?:-->|$)|<script\b([^<>]*)>([\s\S]*?)(?:<\/script\s*>|$)/gi,
    (_, attrs, body) => {
      if (attrs !== undefined) scripts.push([attrs, body]);
      return "";
    }
  );
  let hasExternalAsset = scripts.some(([attrs]) => /\bsrc\s*=\s*["']?\s*(?:https?:|\/\/)/i.test(attrs));
  let hasOutboundCall = false;
  for (const [attrs, body] of scripts) {
    const typeMatch = attrs.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
    const type = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? "").trim().toLowerCase();
    if (type && !/^(?:text\/javascript|application\/javascript|module)$/.test(type)) continue;
    const code = body.replace(
      /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\/\*[\s\S]*?(?:\*\/|$)|(?<![:\\])\/\/[^\n]*/g,
      m => (m[0] === "/" ? " " : '""')
    );
    if (/\b(?:fetch|sendBeacon)\s*\(|\bnew\s+XMLHttpRequest\b|\bnew\s+WebSocket\b|\bnew\s+EventSource\b/.test(code)) {
      hasOutboundCall = true;
      break;
    }
  }
  let hasTableOverflow = false;
  let hasPrintMedia = false;
  const markup = html.replace(/<style\b[^<>]*>([\s\S]*?)(?:<\/style\s*>|$)/gi, (_, raw) => {
    const styles = raw.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, "");
    if (/@import\s+(?:url\(\s*)?["']?\s*(?:https?:|\/\/)|(?<![\w-])url\(\s*["']?\s*(?:https?:|\/\/)/i.test(styles)) {
      hasExternalAsset = true;
    }
    if (/\boverflow(?:-x)?\s*:\s*(?:auto|scroll)\b/i.test(styles)) hasTableOverflow = true;
    if (/@media\b[^{]*\bprint\b/i.test(styles)) hasPrintMedia = true;
    for (const rule of styles.matchAll(/(?:^|(?<=[{}]))([^{}]+)\{([^{}]*)\}/g)) {
      if (rule[1].split(",").some(s => /^(?:html|body|main|:root)$/i.test(s.trim()))) inspect(rule[2]);
    }
    return "";
  });
  if (!/<meta\b[^<>]*\bname\s*=\s*["']?viewport\b/i.test(markup)) {
    warnings.add("Include a viewport meta tag with width=device-width for phones and HTML downloads.");
  }
  for (const tag of markup.matchAll(/<(?:html|body|main)\b[^<>]*>/gi)) {
    const style = tag[0].match(/\sstyle\s*=\s*(["'])([\s\S]*?)\1/i);
    if (style) inspect(style[2]);
  }
  if (!theme && /<!doctype\s+html|<(html|head)\b/i.test(markup)) {
    warnings.add('Declare <meta name="agent-docs-theme" content="adaptive"> in the head for theme support or use "original" for fixed designs. Unmarked HTML keeps a white canvas.');
  } else if (theme && !["original", "adaptive"].includes(theme)) {
    warnings.add('Use "adaptive" or "original" for agent-docs-theme. Unknown values keep a white canvas.');
  }
  if (theme === "adaptive" && /<canvas\b/i.test(markup) && !content.includes("agent-docs:themechange")) {
    warnings.add("For theme-dependent canvas graphics, redraw on the agent-docs:themechange window event.");
  }
  if (!hasExternalAsset && /<img\b[^<>]*\bsrc\s*=\s*["']?\s*(?:https?:|\/\/)/i.test(markup)) {
    hasExternalAsset = true;
  }
  if (!hasExternalAsset) {
    for (const tag of markup.matchAll(/<link\b[^<>]*\bhref\s*=\s*["']?\s*(?:https?:|\/\/)[^<>]*>/gi)) {
      const relMatch = tag[0].match(/\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
      const rel = (relMatch?.[1] ?? relMatch?.[2] ?? relMatch?.[3] ?? "").toLowerCase().trim();
      if (rel.split(/\s+/).some(t => ["stylesheet", "preload", "modulepreload", "icon", "apple-touch-icon"].includes(t))) {
        hasExternalAsset = true;
        break;
      }
    }
  }
  if (hasExternalAsset) {
    warnings.add("Remove external assets (CDN scripts, remote stylesheets, fonts or images). Inline CSS/JS and use data: URIs so the page works offline in the sandbox.");
  }
  if (hasOutboundCall) {
    warnings.add("Avoid network calls (fetch, XHR, sendBeacon) inside document scripts; the preview sandbox blocks outbound requests. Embed data inline instead.");
  }
  if (/<table\b/i.test(markup)) {
    if (!hasTableOverflow) {
      for (const tag of markup.matchAll(/<[^<>]+\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi)) {
        if (/\boverflow(?:-x)?\s*:\s*(?:auto|scroll)\b/i.test(tag[1] ?? tag[2] ?? tag[3] ?? "")) {
          hasTableOverflow = true;
          break;
        }
      }
    }
    if (!hasTableOverflow) {
      warnings.add('Wrap each <table> in a <div style="min-width:0;overflow-x:auto"> container so wide tables scroll horizontally without breaking mobile layout.');
    }
  }
  if (((markup.match(/<section\b/gi) || []).length >= 3 || /<nav\b/i.test(markup)) && !hasPrintMedia) {
    warnings.add("Add @media print rules (e.g. hide nav/toolbars, allow table/code wrapping) so multi-section documents paginate cleanly when exported to PDF.");
  }
  return [...warnings];
}
