import { renderMermaidSvg } from "./_mermaid.js";

const escape = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function inline(line) {
  return escape(line).replace(/`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_, code, bold, label, url) => code ? "<code>" + code + "</code>" :
      bold ? "<strong>" + bold + "</strong>" : '<a href="' + url + '">' + label + '</a>');
}

// Deliberately small Markdown subset. Raw HTML stays literal.
export function markdown(source) {
  const out = [];
  let fence = false, mermaidLines = null, list = null;
  function flushMermaid() {
    const code = mermaidLines.join("\n");
    const svg = renderMermaidSvg(code);
    out.push(svg
      ? '<figure class="mermaid-diagram">' + svg + "</figure>"
      : "<pre><code>" + escape(code) + "</code></pre>");
    mermaidLines = null;
  }
  for (const line of source.split(/\r?\n/)) {
    const inFence = fence || mermaidLines !== null;
    const bullet = /^(?:([-*])|\d+\.)\s+(.+)$/.exec(line);
    const kind = !inFence && bullet ? (bullet[1] ? "ul" : "ol") : null;
    if (list !== kind) {
      if (list) out.push("</" + list + ">");
      list = kind;
      if (list) out.push("<" + list + ">");
    }
    if (!inFence && /^```mermaid\s*$/i.test(line)) {
      mermaidLines = [];
    } else if (mermaidLines !== null) {
      if (line.startsWith("```")) flushMermaid();
      else mermaidLines.push(line);
    } else if (line.startsWith("```")) {
      out.push(fence ? "</code></pre>" : "<pre><code>");
      fence = !fence;
    } else if (fence) out.push(escape(line) + "\n");
    else if (/^(-{3,}|\*{3,})$/.test(line.trim())) out.push("<hr>");
    else if (bullet) out.push("<li>" + inline(bullet[2]) + "</li>");
    else if (line.startsWith("> ")) out.push("<blockquote>" + inline(line.slice(2)) + "</blockquote>");
    else if (line.trim()) {
      const heading = /^(#{1,6})\s+/.exec(line);
      const tag = heading ? "h" + heading[1].length : "p";
      out.push("<" + tag + ">" + inline(line.slice(heading?.[0].length || 0)) + "</" + tag + ">");
    }
  }
  if (mermaidLines !== null) flushMermaid();
  if (fence) out.push("</code></pre>");
  if (list) out.push("</" + list + ">");
  return out.join("");
}

export function preview(raw, format) {
  if (format === "html") return raw;
  const body = format === "svg"
    ? '<img alt="SVG preview" src="data:image/svg+xml;charset=utf-8,' + encodeURIComponent(raw) + '">'
    : markdown(raw);
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
  *{box-sizing:border-box}
  body{margin:0;padding:clamp(18px,4vw,56px);font:17px/1.75 system-ui,sans-serif;color:var(--ad-text,#242424);overflow-wrap:anywhere}
  img{display:block;width:100%;max-height:88vh}
  h1,h2,h3,h4,h5,h6{line-height:1.3;letter-spacing:-.025em;margin:1.55em 0 .65em}
  h1{font-size:clamp(26px,4vw,40px)}h2{font-size:1.55em}h3{font-size:1.25em}
  p,ul,ol,blockquote,pre{margin:0 0 1em}body>:first-child{margin-top:0}
  li+li{margin-top:.3em}ul,ol{padding-inline-start:1.6em}
  hr{border:0;border-top:1px solid var(--ad-border,#e5e3df);margin:2em 0}
  blockquote{border-left:3px solid var(--ad-accent,#6840df);color:var(--ad-text-secondary,#686764);padding:.7em 1em;background:var(--ad-surface,#fff)}
  a{color:var(--ad-accent,#6840df);text-underline-offset:3px}
  code{font: .9em/1.6 ui-monospace,monospace;background:var(--ad-surface-hover,#f0efec);border-radius:5px;padding:.1em .3em}
  pre{overflow:auto;border:1px solid var(--ad-border,#e5e3df);background:var(--ad-surface,#fff);border-radius:10px;padding:16px}
  pre code{padding:0;background:none}
  .mermaid-diagram{margin:1.25em 0;text-align:center;overflow-x:auto}
  .mermaid-diagram svg{display:block;max-width:100%;height:auto;margin:0 auto}
  @media print{body{padding:0;font-size:11pt}pre{white-space:pre-wrap}h1,h2,h3{break-after:avoid}.mermaid-diagram{break-inside:avoid}}
  </style>${body}`;
}
