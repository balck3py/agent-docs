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
  const html = content.replace(/<!--[\s\S]*?(?:-->|$)|<script\b[^<>]*>[\s\S]*?(?:<\/script\s*>|$)/gi, "");
  if (!/<meta\b[^<>]*\bname\s*=\s*["']?viewport\b/i.test(html)) {
    warnings.add("Include a viewport meta tag with width=device-width for phones and HTML downloads.");
  }
  for (const tag of html.matchAll(/<(?:html|body|main)\b[^<>]*>/gi)) {
    const style = tag[0].match(/\sstyle\s*=\s*(["'])([\s\S]*?)\1/i);
    if (style) inspect(style[2]);
  }
  for (const block of html.matchAll(/<style\b[^<>]*>([\s\S]*?)(?:<\/style\s*>|$)/gi)) {
    const styles = block[1].replace(/\/\*[\s\S]*?(?:\*\/|$)/g, "");
    for (const rule of styles.matchAll(/(?:^|(?<=[{}]))([^{}]+)\{([^{}]*)\}/g)) {
      if (rule[1].split(",").some(s => /^(?:html|body|main|:root)$/i.test(s.trim()))) inspect(rule[2]);
    }
  }
  if (!theme && /<!doctype\s+html|<(html|head)\b/i.test(html)) {
    warnings.add('Declare <meta name="agent-docs-theme" content="adaptive"> in the head for theme support or use "original" for fixed designs. Unmarked HTML keeps a white canvas.');
  } else if (theme && !["original", "adaptive"].includes(theme)) {
    warnings.add('Use "adaptive" or "original" for agent-docs-theme. Unknown values keep a white canvas.');
  }
  if (theme === "adaptive" && /<canvas\b/i.test(html) && !content.includes("agent-docs:themechange")) {
    warnings.add("For theme-dependent canvas graphics, redraw on the agent-docs:themechange window event.");
  }
  return [...warnings];
}
