const escape = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function inline(line) {
  return escape(line).replace(/`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_, code, bold, label, url) => code ? "<code>" + code + "</code>" :
      bold ? "<strong>" + bold + "</strong>" : '<a href="' + url + '">' + label + '</a>');
}

// Deliberately small Markdown subset. Raw HTML stays literal.
export function markdown(source) {
  const out = [];
  let fence = false, list = null;
  for (const line of source.split(/\r?\n/)) {
    const bullet = /^(?:([-*])|\d+\.)\s+(.+)$/.exec(line);
    const kind = !fence && bullet ? (bullet[1] ? "ul" : "ol") : null;
    if (list !== kind) {
      if (list) out.push("</" + list + ">");
      list = kind;
      if (list) out.push("<" + list + ">");
    }
    if (line.startsWith("```")) {
      out.push(fence ? "</code></pre>" : "<pre><code>");
      fence = !fence;
    } else if (fence) out.push(escape(line) + "\n");
    else if (bullet) out.push("<li>" + inline(bullet[2]) + "</li>");
    else if (line.startsWith("> ")) out.push("<blockquote>" + inline(line.slice(2)) + "</blockquote>");
    else if (line.trim()) {
      const heading = /^(#{1,6})\s+/.exec(line);
      const tag = heading ? "h" + heading[1].length : "p";
      out.push("<" + tag + ">" + inline(line.slice(heading?.[0].length || 0)) + "</" + tag + ">");
    }
  }
  if (list) out.push("</" + list + ">");
  return out.join("");
}

export function preview(raw, format) {
  if (format === "html") return raw;
  const body = format === "svg"
    ? '<img alt="SVG preview" src="data:image/svg+xml;charset=utf-8,' + encodeURIComponent(raw) + '">'
    : markdown(raw);
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
  body{margin:0 auto;padding:clamp(20px,5vw,60px);line-height:1.65;font-family:system-ui;color:#222136;overflow-wrap:anywhere}
  img{width:100%;max-height:88vh}h1,h2,h3{line-height:1.3;letter-spacing:-.025em}
  blockquote{border-left:3px solid #9064ff;padding:8px 16px;margin-inline:0;background:#f7f4ff}
  a{color:#6940dc}code,pre{background:#f2f2f7;border-radius:6px;padding:3px}pre{overflow:auto;padding:12px}
  @media print{body{padding:0}pre{white-space:pre-wrap}h1,h2,h3{break-after:avoid}}
  </style>${body}`;
}
