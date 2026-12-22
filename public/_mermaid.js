import { injectHead } from "./_palette.js";

// Self-contained pure string -> SVG Mermaid renderer for offline host-free use.
// Supports flowchart/graph and sequenceDiagram subsets; returns null otherwise.
// IMPORTANT: Keep all helpers inside renderMermaidSvg so Function.prototype.toString()
// can serialize it directly into sandboxed HTML documents.
export function renderMermaidSvg(source) {
  if (typeof source !== "string" || source.length > 65536) return null;
  const rawTrimmed = source.trim();
  if (!rawTrimmed) return null;

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function stripQuotes(s) {
    const t = s.trim();
    if (t.length >= 2 && ((t[0] === '"' && t[t.length - 1] === '"') || (t[0] === "'" && t[t.length - 1] === "'"))) {
      return t.slice(1, -1);
    }
    return t;
  }

  function stripComment(line) {
    let q = "";
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === "\\" && i + 1 < line.length) { i++; continue; }
        if (ch === q) q = "";
      } else {
        if (ch === '"' || ch === "'") q = ch;
        else if (ch === "%" && line[i + 1] === "%") return line.slice(0, i);
      }
    }
    return line;
  }

  function splitLines(raw) {
    const normalized = String(raw)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/\\n/g, "\n")
      .replace(/\r\n?/g, "\n");
    const parts = normalized.split("\n").map(s => s.trim());
    while (parts.length > 1 && !parts[0]) parts.shift();
    while (parts.length > 1 && !parts[parts.length - 1]) parts.pop();
    return parts.length ? parts : [""];
  }

  const cjkRe = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/;
  const narrowRe = /[ilI1.,|:;\s'`!()[\]{}]/;
  const wideRe = /[MW@#%QGOD]/;

  function measureLineWidth(str, fontSize) {
    let w = 0;
    for (const ch of str) {
      if (cjkRe.test(ch)) w += 1.0 * fontSize;
      else if (narrowRe.test(ch)) w += 0.35 * fontSize;
      else if (wideRe.test(ch)) w += 0.8 * fontSize;
      else w += 0.6 * fontSize;
    }
    return w;
  }

  function measureTextWidth(str, fontSize) {
    let max = 0;
    for (const line of splitLines(str)) {
      const lw = measureLineWidth(line, fontSize);
      if (lw > max) max = lw;
    }
    return max;
  }

  function svgText(x, y, raw, fontSize, opts) {
    const o = opts || {};
    const lines = splitLines(raw);
    const lh = fontSize * 1.35;
    const anchor = o.anchor || "middle";
    const fill = o.fill || "var(--ad-text, #242424)";
    const weight = o.weight ? ` font-weight="${o.weight}"` : "";
    const family = o.family || "system-ui, -apple-system, sans-serif";
    if (lines.length === 1) {
      return `<text x="${x.toFixed(1)}" y="${(y + fontSize * 0.35).toFixed(1)}" text-anchor="${anchor}" font-family="${family}" font-size="${fontSize}"${weight} fill="${fill}">${esc(lines[0])}</text>`;
    }
    const totalH = lines.length * lh;
    const startY = y - totalH / 2 + lh * 0.72;
    const tspans = lines.map((line, i) =>
      `<tspan x="${x.toFixed(1)}" y="${(startY + i * lh).toFixed(1)}">${esc(line)}</tspan>`
    ).join("");
    return `<text text-anchor="${anchor}" font-family="${family}" font-size="${fontSize}"${weight} fill="${fill}">${tspans}</text>`;
  }

  // Deterministic short prefix so multiple diagrams on one page keep unique marker IDs.
  let hash = 2166136261;
  for (let i = 0; i < source.length; i++) {
    hash = Math.imul(hash ^ source.charCodeAt(i), 16777619);
  }
  const uid = "md" + (hash >>> 0).toString(36);

  const lines = [];
  for (const rawLine of rawTrimmed.split(/\r?\n/)) {
    const cleaned = stripComment(rawLine).trim();
    if (cleaned) lines.push(cleaned);
  }
  if (!lines.length) return null;

  const flowHeader = /^(?:flowchart|graph)(?:\s+(TD|TB|LR|RL|BT))?\s*;?\s*$/i.exec(lines[0]);
  if (flowHeader) {
    return renderFlowchart(lines.slice(1), (flowHeader[1] || "TD").toUpperCase());
  }
  if (/^sequenceDiagram\s*;?\s*$/i.test(lines[0])) {
    return renderSequence(lines.slice(1));
  }
  return null;

  function renderFlowchart(bodyLines, dir) {
    const nodes = new Map();
    const edges = [];
    const subgraphs = [];
    const sgStack = [];

    function splitStatements(line) {
      const out = [];
      let q = "", dp = 0, db = 0, dc = 0, start = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (q) {
          if (ch === "\\" && i + 1 < line.length) { i++; continue; }
          if (ch === q) q = "";
        } else {
          if (ch === '"' || ch === "'") q = ch;
          else if (ch === "(") dp++;
          else if (ch === ")" && dp > 0) dp--;
          else if (ch === "[") db++;
          else if (ch === "]" && db > 0) db--;
          else if (ch === "{") dc++;
          else if (ch === "}" && dc > 0) dc--;
          else if (ch === ";" && !dp && !db && !dc) {
            const part = line.slice(start, i).trim();
            if (part) out.push(part);
            start = i + 1;
          }
        }
      }
      const tail = line.slice(start).trim();
      if (tail) out.push(tail);
      return out;
    }

    function registerNode(id, shape, label, hasExplicit) {
      if (!nodes.has(id)) {
        nodes.set(id, {
          id,
          shape: shape || "rect",
          label: label != null ? label : id,
          hasExplicit,
          order: nodes.size,
          sgDepth: sgStack.length,
          sgIndex: sgStack.length ? subgraphs.indexOf(sgStack[sgStack.length - 1]) : -1,
        });
      } else if (hasExplicit) {
        const existing = nodes.get(id);
        if (!existing.hasExplicit) {
          existing.shape = shape;
          existing.label = label;
          existing.hasExplicit = true;
        }
      }
      for (const sg of sgStack) sg.nodeIds.add(id);
      return nodes.get(id);
    }

    function readDelimited(str, pos, openStr, closeStr) {
      let i = pos + openStr.length;
      let q = "";
      while (i < str.length) {
        const ch = str[i];
        if (q) {
          if (ch === "\\" && i + 1 < str.length) { i += 2; continue; }
          if (ch === q) q = "";
          i++;
          continue;
        }
        if (ch === '"' || ch === "'") { q = ch; i++; continue; }
        if (str.startsWith(closeStr, i)) {
          return { text: stripQuotes(str.slice(pos + openStr.length, i)), nextPos: i + closeStr.length };
        }
        i++;
      }
      return null;
    }

    function readNode(str, startPos) {
      let pos = startPos;
      while (pos < str.length && /\s/.test(str[pos])) pos++;
      const idMatch = /^[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*/u.exec(str.slice(pos));
      if (!idMatch) return null;
      const id = idMatch[0];
      pos += id.length;
      const rest = str.slice(pos);
      const shapes = [
        ["([", "])", "stadium"],
        ["((", "))", "circle"],
        ["[[", "]]", "rect"],
        ["[(", ")]", "rect"],
        ["{{", "}}", "diamond"],
        ["[", "]", "rect"],
        ["(", ")", "round"],
        ["{", "}", "diamond"],
      ];
      for (const [openStr, closeStr, shape] of shapes) {
        if (rest.startsWith(openStr)) {
          const parsed = readDelimited(str, pos, openStr, closeStr);
          if (!parsed) return null;
          return { id, shape, label: parsed.text || id, hasExplicit: true, nextPos: parsed.nextPos };
        }
      }
      return { id, shape: "rect", label: id, hasExplicit: false, nextPos: pos };
    }

    function readEdge(str, startPos) {
      let pos = startPos;
      while (pos < str.length && /\s/.test(str[pos])) pos++;
      const rest = str.slice(pos);
      let m;
      if ((m = /^(-->|---|-\.->|==>)\s*\|([^|]*)\|/.exec(rest))) {
        return { op: m[1], label: stripQuotes(m[2]), nextPos: pos + m[0].length };
      }
      if ((m = /^--\s+(.+?)\s*(-->|---)/.exec(rest))) {
        return { op: m[2], label: stripQuotes(m[1]), nextPos: pos + m[0].length };
      }
      if ((m = /^-\.\s*(.+?)\s*\.->/.exec(rest))) {
        return { op: "-.->", label: stripQuotes(m[1]), nextPos: pos + m[0].length };
      }
      if ((m = /^==\s*(.+?)\s*==>/.exec(rest))) {
        return { op: "==>", label: stripQuotes(m[1]), nextPos: pos + m[0].length };
      }
      if ((m = /^(-\.->|-\.-|==>|===|-->|---)/.exec(rest))) {
        return { op: m[1], label: "", nextPos: pos + m[0].length };
      }
      return null;
    }

    for (const line of bodyLines) {
      for (const stmt of splitStatements(line)) {
        const sgMatch = /^subgraph\s+(.+)$/i.exec(stmt);
        if (sgMatch) {
          const body = sgMatch[1].trim();
          const bracketM = /^([A-Za-z0-9_.-]+)\s*\[(.+)\]\s*$/.exec(body);
          let sgId, sgTitle;
          if (bracketM) {
            sgId = bracketM[1];
            sgTitle = stripQuotes(bracketM[2]);
          } else {
            sgTitle = stripQuotes(body);
            sgId = "sg_" + subgraphs.length;
          }
          const sg = { id: sgId, title: sgTitle, nodeIds: new Set(), depth: sgStack.length };
          subgraphs.push(sg);
          sgStack.push(sg);
          continue;
        }
        if (/^end$/i.test(stmt)) {
          if (sgStack.length) sgStack.pop();
          continue;
        }
        if (/^(?:direction\s+(?:TD|TB|LR|RL|BT)|classDef\b|class\b|style\b|linkStyle\b|click\b|accTitle\b|accDescr\b)/i.test(stmt)) {
          continue;
        }
        let pos = 0;
        const first = readNode(stmt, pos);
        if (!first) return null;
        let prev = registerNode(first.id, first.shape, first.label, first.hasExplicit);
        pos = first.nextPos;
        while (pos < stmt.length) {
          while (pos < stmt.length && /\s/.test(stmt[pos])) pos++;
          if (pos >= stmt.length) break;
          const edge = readEdge(stmt, pos);
          if (!edge) return null;
          const next = readNode(stmt, edge.nextPos);
          if (!next) return null;
          const curr = registerNode(next.id, next.shape, next.label, next.hasExplicit);
          edges.push({
            from: prev.id,
            to: curr.id,
            label: edge.label,
            style: edge.op.includes(".") ? "dotted" : edge.op.includes("=") ? "thick" : "solid",
            arrow: edge.op.endsWith(">"),
          });
          prev = curr;
          pos = next.nextPos;
          if (nodes.size > 120 || edges.length > 250) return null;
        }
        if (nodes.size > 120 || edges.length > 250) return null;
      }
    }

    if (nodes.size === 0) return null;

    // 1. Cycle-safe back-edge detection via DFS
    const adj = new Map();
    for (const id of nodes.keys()) adj.set(id, []);
    for (const e of edges) adj.get(e.from).push(e);
    const dfsState = new Map();
    const backEdges = new Set();
    function markCycles(u) {
      dfsState.set(u, 1);
      for (const e of adj.get(u)) {
        const st = dfsState.get(e.to);
        if (st === 1) backEdges.add(e);
        else if (!st) markCycles(e.to);
      }
      dfsState.set(u, 2);
    }
    for (const id of nodes.keys()) {
      if (!dfsState.get(id)) markCycles(id);
    }

    // 2. Topological longest-path rank assignment on DAG
    const inDeg = new Map();
    const dagOut = new Map();
    for (const id of nodes.keys()) {
      inDeg.set(id, 0);
      dagOut.set(id, []);
    }
    for (const e of edges) {
      if (backEdges.has(e) || e.from === e.to) continue;
      dagOut.get(e.from).push(e.to);
      inDeg.set(e.to, inDeg.get(e.to) + 1);
    }
    const queue = [];
    const rank = new Map();
    for (const [id, deg] of inDeg) {
      rank.set(id, 0);
      if (deg === 0) queue.push(id);
    }
    let qi = 0;
    while (qi < queue.length && qi <= nodes.size) {
      const u = queue[qi++];
      const ru = rank.get(u);
      for (const v of dagOut.get(u)) {
        if (rank.get(v) < ru + 1) rank.set(v, ru + 1);
        inDeg.set(v, inDeg.get(v) - 1);
        if (inDeg.get(v) === 0) queue.push(v);
      }
    }

    let maxRank = 0;
    for (const r of rank.values()) if (r > maxRank) maxRank = r;
    const layers = Array.from({ length: maxRank + 1 }, () => []);
    for (const node of nodes.values()) layers[rank.get(node.id)].push(node);
    for (const layer of layers) {
      layer.sort((a, b) => (a.sgIndex !== b.sgIndex ? a.sgIndex - b.sgIndex : a.order - b.order));
    }

    // 3. Barycenter crossing minimization
    const parents = new Map();
    const children = new Map();
    for (const id of nodes.keys()) { parents.set(id, []); children.set(id, []); }
    for (const e of edges) {
      if (backEdges.has(e) || e.from === e.to) continue;
      children.get(e.from).push(e.to);
      parents.get(e.to).push(e.from);
    }
    function orderPass(forward) {
      const pos = new Map();
      for (let r = 0; r <= maxRank; r++) {
        layers[r].forEach((n, idx) => pos.set(n.id, idx));
      }
      const start = forward ? 1 : maxRank - 1;
      const end = forward ? maxRank + 1 : -1;
      const step = forward ? 1 : -1;
      for (let r = start; r !== end; r += step) {
        layers[r].sort((a, b) => {
          const nbA = (forward ? parents.get(a.id) : children.get(a.id)).filter(id => rank.get(id) === r - step);
          const nbB = (forward ? parents.get(b.id) : children.get(b.id)).filter(id => rank.get(id) === r - step);
          const avgA = nbA.length ? nbA.reduce((s, id) => s + pos.get(id), 0) / nbA.length : pos.get(a.id);
          const avgB = nbB.length ? nbB.reduce((s, id) => s + pos.get(id), 0) / nbB.length : pos.get(b.id);
          return avgA - avgB || a.order - b.order;
        });
        layers[r].forEach((n, idx) => pos.set(n.id, idx));
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      orderPass(true);
      orderPass(false);
    }

    // 4. Node sizing
    const fontSize = 13.5;
    for (const n of nodes.values()) {
      const lns = splitLines(n.label);
      const tw = measureTextWidth(n.label, fontSize);
      const th = lns.length * fontSize * 1.35;
      if (n.shape === "circle") {
        const d = Math.max(54, Math.hypot(tw, th) + 22);
        n.w = d;
        n.h = d;
      } else if (n.shape === "diamond") {
        n.w = Math.max(92, tw * 1.38 + 40);
        n.h = Math.max(60, th * 1.38 + 30);
      } else if (n.shape === "stadium") {
        n.w = Math.max(84, tw + 40);
        n.h = Math.max(42, th + 20);
      } else {
        n.w = Math.max(76, tw + 32);
        n.h = Math.max(42, th + 20);
      }
    }

    // 5. Coordinate placement
    const isHoriz = dir === "LR" || dir === "RL";
    const isRev = dir === "RL" || dir === "BT";
    const nodeGap = isHoriz ? 32 : 40;
    const rankLabelW = new Array(maxRank + 1).fill(0);
    for (const e of edges) {
      if (!e.label || backEdges.has(e) || e.from === e.to) continue;
      const rFrom = rank.get(e.from);
      const lw = measureTextWidth(e.label, 12) + 20;
      if (lw > rankLabelW[rFrom]) rankLabelW[rFrom] = lw;
    }

    if (isHoriz) {
      const layerW = layers.map(l => Math.max(...l.map(n => n.w)));
      const layerSpan = layers.map(l => l.reduce((s, n) => s + n.h, 0) + Math.max(0, l.length - 1) * nodeGap);
      const maxSpan = Math.max(...layerSpan);
      let cursorX = 0;
      for (let r = 0; r <= maxRank; r++) {
        let cursorY = (maxSpan - layerSpan[r]) / 2;
        for (const n of layers[r]) {
          n.x = cursorX + (layerW[r] - n.w) / 2;
          n.y = cursorY;
          cursorY += n.h + nodeGap;
        }
        const gap = Math.max(60, rankLabelW[r] ? rankLabelW[r] + 24 : 60);
        cursorX += layerW[r] + gap;
      }
      if (isRev) {
        const maxX = Math.max(...[...nodes.values()].map(n => n.x + n.w));
        for (const n of nodes.values()) n.x = maxX - n.x - n.w;
      }
    } else {
      const layerH = layers.map(l => Math.max(...l.map(n => n.h)));
      const layerSpan = layers.map(l => l.reduce((s, n) => s + n.w, 0) + Math.max(0, l.length - 1) * nodeGap);
      const maxSpan = Math.max(...layerSpan);
      let cursorY = 0;
      for (let r = 0; r <= maxRank; r++) {
        let cursorX = (maxSpan - layerSpan[r]) / 2;
        for (const n of layers[r]) {
          n.x = cursorX;
          n.y = cursorY + (layerH[r] - n.h) / 2;
          cursorX += n.w + nodeGap;
        }
        const gap = rankLabelW[r] ? 70 : 54;
        cursorY += layerH[r] + gap;
      }
      if (isRev) {
        const maxY = Math.max(...[...nodes.values()].map(n => n.y + n.h));
        for (const n of nodes.values()) n.y = maxY - n.y - n.h;
      }
    }

    // Subgraph boxes (innermost to outermost)
    const sgBoxes = [];
    let maxSgDepth = 0;
    for (const sg of subgraphs) if (sg.depth > maxSgDepth) maxSgDepth = sg.depth;
    for (const sg of subgraphs) {
      if (!sg.nodeIds.size) continue;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const id of sg.nodeIds) {
        const n = nodes.get(id);
        if (n.x < minX) minX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.x + n.w > maxX) maxX = n.x + n.w;
        if (n.y + n.h > maxY) maxY = n.y + n.h;
      }
      const level = maxSgDepth - sg.depth;
      const pad = 16 + level * 12;
      const topPad = 30 + level * 18;
      const titleW = measureTextWidth(sg.title, 12.5) + 28;
      const boxW = Math.max(maxX - minX + pad * 2, titleW);
      sgBoxes.push({
        sg,
        x: minX - pad,
        y: minY - topPad,
        w: boxW,
        h: maxY - minY + topPad + pad,
      });
    }

    function borderPoint(node, tx, ty) {
      const cx = node.x + node.w / 2;
      const cy = node.y + node.h / 2;
      const dx = tx - cx;
      const dy = ty - cy;
      if (!dx && !dy) return { x: cx, y: cy };
      const hw = node.w / 2;
      const hh = node.h / 2;
      if (node.shape === "circle") {
        const d = Math.hypot(dx, dy);
        return { x: cx + (dx / d) * hw, y: cy + (dy / d) * hw };
      }
      if (node.shape === "diamond") {
        const t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
        return { x: cx + dx * t, y: cy + dy * t };
      }
      const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
      return { x: cx + dx * t, y: cy + dy * t };
    }

    // Precompute edge curves and label pills in unshifted coordinates so bounds cover everything
    const edgeSpecs = [];
    let loopIdx = 0;
    for (const e of edges) {
      const u = nodes.get(e.from);
      const v = nodes.get(e.to);
      const ucx = u.x + u.w / 2, ucy = u.y + u.h / 2;
      const vcx = v.x + v.w / 2, vcy = v.y + v.h / 2;
      let pts, lx, ly;
      if (u === v) {
        const idx = loopIdx++;
        const r = 24 + idx * 10;
        const sx = u.x + u.w, sy = ucy - 6;
        const tx = u.x + u.w, ty = ucy + 8;
        pts = [sx, sy, sx + r, sy - 18, tx + r, ty + 18, tx, ty];
        lx = sx + r * 0.78;
        ly = ucy;
      } else if (backEdges.has(e) || rank.get(u.id) === rank.get(v.id)) {
        const idx = loopIdx++;
        if (isHoriz) {
          const sx = ucx, sy = u.y + u.h;
          const tx = vcx, ty = v.y + v.h;
          const drop = Math.max(sy, ty) + 34 + idx * 18;
          pts = [sx, sy, sx, drop, tx, drop, tx, ty];
          lx = (sx + tx) / 2;
          ly = 0.25 * (sy + ty) / 2 + 0.75 * drop;
        } else {
          const sx = u.x + u.w, sy = ucy;
          const tx = v.x + v.w, ty = vcy;
          const side = Math.max(sx, tx) + 34 + idx * 18;
          pts = [sx, sy, side, sy, side, ty, tx, ty];
          lx = 0.25 * (sx + tx) / 2 + 0.75 * side;
          ly = (sy + ty) / 2;
        }
      } else {
        const p1 = borderPoint(u, vcx, vcy);
        const p2 = borderPoint(v, ucx, ucy);
        let cx1, cy1, cx2, cy2;
        if (isHoriz) {
          const mx = (p1.x + p2.x) / 2;
          cx1 = mx; cy1 = p1.y; cx2 = mx; cy2 = p2.y;
        } else {
          const my = (p1.y + p2.y) / 2;
          cx1 = p1.x; cy1 = my; cx2 = p2.x; cy2 = my;
        }
        pts = [p1.x, p1.y, cx1, cy1, cx2, cy2, p2.x, p2.y];
        lx = 0.125 * p1.x + 0.375 * cx1 + 0.375 * cx2 + 0.125 * p2.x;
        ly = 0.125 * p1.y + 0.375 * cy1 + 0.375 * cy2 + 0.125 * p2.y;
      }
      const pw = e.label ? measureTextWidth(e.label, 12) + 14 : 0;
      const ph = e.label ? splitLines(e.label).length * 16 + 6 : 0;
      edgeSpecs.push({ e, pts, lx, ly, pw, ph });
    }

    // Compute overall bounds including nodes, subgraphs, edge control points, and label pills
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function includeBox(x1, y1, x2, y2) {
      if (x1 < minX) minX = x1;
      if (y1 < minY) minY = y1;
      if (x2 > maxX) maxX = x2;
      if (y2 > maxY) maxY = y2;
    }
    for (const n of nodes.values()) includeBox(n.x, n.y, n.x + n.w, n.y + n.h);
    for (const b of sgBoxes) includeBox(b.x, b.y, b.x + b.w, b.y + b.h);
    for (const sp of edgeSpecs) {
      for (let i = 0; i < sp.pts.length; i += 2) {
        includeBox(sp.pts[i], sp.pts[i + 1], sp.pts[i], sp.pts[i + 1]);
      }
      if (sp.pw) includeBox(sp.lx - sp.pw / 2, sp.ly - sp.ph / 2, sp.lx + sp.pw / 2, sp.ly + sp.ph / 2);
    }
    const margin = 28;
    const shiftX = margin - minX;
    const shiftY = margin - minY;
    for (const n of nodes.values()) { n.x += shiftX; n.y += shiftY; }
    for (const b of sgBoxes) { b.x += shiftX; b.y += shiftY; }
    const W = Math.ceil(maxX - minX + margin * 2);
    const H = Math.ceil(maxY - minY + margin * 2);

    const parts = [];
    parts.push(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" style="background:transparent;max-width:100%;height:auto">`
    );
    parts.push(`<title>${esc("Flowchart diagram")}</title>`);
    parts.push(
      `<defs>` +
      `<marker id="${uid}-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">` +
      `<path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--ad-text-secondary, #686764)"/></marker>` +
      `<marker id="${uid}-arr-thick" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">` +
      `<path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--ad-accent, #6840df)"/></marker>` +
      `</defs>`
    );

    // Subgraphs
    for (const b of sgBoxes) {
      parts.push(
        `<g class="mermaid-subgraph">` +
        `<rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" rx="10" ` +
        `fill="var(--ad-surface-hover, #f0efec)" fill-opacity="0.45" stroke="var(--ad-border, #d0d7de)" stroke-width="1.2" stroke-dasharray="5,4"/>` +
        svgText(b.x + 12, b.y + 15, b.sg.title, 12.5, { anchor: "start", weight: "600", fill: "var(--ad-text-secondary, #686764)" }) +
        `</g>`
      );
    }

    // Edges
    for (const { e, pts, lx: rawLx, ly: rawLy, pw, ph } of edgeSpecs) {
      const strokeColor = e.style === "thick" ? "var(--ad-accent, #6840df)" : "var(--ad-text-secondary, #686764)";
      const strokeW = e.style === "thick" ? "2.4" : "1.5";
      const dash = e.style === "dotted" ? ' stroke-dasharray="5,4"' : "";
      const marker = e.arrow ? ` marker-end="url(#${uid}-${e.style === "thick" ? "arr-thick" : "arr"})"` : "";
      const pathD = `M ${(pts[0] + shiftX).toFixed(1)} ${(pts[1] + shiftY).toFixed(1)} ` +
        `C ${(pts[2] + shiftX).toFixed(1)} ${(pts[3] + shiftY).toFixed(1)}, ` +
        `${(pts[4] + shiftX).toFixed(1)} ${(pts[5] + shiftY).toFixed(1)}, ` +
        `${(pts[6] + shiftX).toFixed(1)} ${(pts[7] + shiftY).toFixed(1)}`;
      parts.push(`<path d="${pathD}" fill="none" stroke="${strokeColor}" stroke-width="${strokeW}"${dash}${marker}/>`);
      if (e.label) {
        const lx = rawLx + shiftX;
        const ly = rawLy + shiftY;
        parts.push(
          `<rect x="${(lx - pw / 2).toFixed(1)}" y="${(ly - ph / 2).toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}" rx="6" ` +
          `fill="var(--ad-surface, #ffffff)" stroke="var(--ad-border, #d0d7de)" stroke-width="1"/>` +
          svgText(lx, ly, e.label, 12, { fill: "var(--ad-text-secondary, #686764)" })
        );
      }
    }

    // Nodes
    for (const n of nodes.values()) {
      const cx = n.x + n.w / 2;
      const cy = n.y + n.h / 2;
      let shapeSvg;
      if (n.shape === "circle") {
        shapeSvg = `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(n.w / 2).toFixed(1)}" fill="var(--ad-surface, #ffffff)" stroke="var(--ad-accent, #6840df)" stroke-width="1.6"/>`;
      } else if (n.shape === "diamond") {
        const pts = `${cx.toFixed(1)},${n.y.toFixed(1)} ${(n.x + n.w).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(n.y + n.h).toFixed(1)} ${n.x.toFixed(1)},${cy.toFixed(1)}`;
        shapeSvg = `<polygon points="${pts}" fill="var(--ad-surface-hover, #f0efec)" stroke="var(--ad-accent, #6840df)" stroke-width="1.5" stroke-linejoin="round"/>`;
      } else if (n.shape === "stadium") {
        shapeSvg = `<rect x="${n.x.toFixed(1)}" y="${n.y.toFixed(1)}" width="${n.w.toFixed(1)}" height="${n.h.toFixed(1)}" rx="${(n.h / 2).toFixed(1)}" fill="var(--ad-surface-hover, #f0efec)" stroke="var(--ad-border, #d0d7de)" stroke-width="1.5"/>`;
      } else if (n.shape === "round") {
        shapeSvg = `<rect x="${n.x.toFixed(1)}" y="${n.y.toFixed(1)}" width="${n.w.toFixed(1)}" height="${n.h.toFixed(1)}" rx="12" fill="var(--ad-surface, #ffffff)" stroke="var(--ad-border, #d0d7de)" stroke-width="1.5"/>`;
      } else {
        shapeSvg = `<rect x="${n.x.toFixed(1)}" y="${n.y.toFixed(1)}" width="${n.w.toFixed(1)}" height="${n.h.toFixed(1)}" rx="7" fill="var(--ad-surface, #ffffff)" stroke="var(--ad-border, #d0d7de)" stroke-width="1.5"/>`;
      }
      parts.push(`<g class="mermaid-node">${shapeSvg}${svgText(cx, cy, n.label, fontSize, { weight: "500" })}</g>`);
    }

    parts.push("</svg>");
    return parts.join("");
  }

  function renderSequence(bodyLines) {
    const participants = [];
    const pMap = new Map();
    const items = [];
    const blocks = [];
    const blockStack = [];
    let autoNumber = false;
    let msgCounter = 0;

    function ensureParticipant(id, label, kind) {
      if (!pMap.has(id)) {
        const p = { id, label: label || id, kind: kind || "participant", index: participants.length };
        participants.push(p);
        pMap.set(id, p);
      } else if (label) {
        const p = pMap.get(id);
        p.label = label;
        if (kind) p.kind = kind;
      }
      return pMap.get(id);
    }

    for (const line of bodyLines) {
      if (/^autonumber\s*;?$/i.test(line)) { autoNumber = true; continue; }
      if (/^(?:activate|deactivate|destroy|create)\s+/i.test(line)) continue;
      if (/^(?:title|accTitle|accDescr)\b/i.test(line)) continue;

      let m;
      if ((m = /^(participant|actor)\s+([\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*)(?:\s+as\s+(.+))?$/iu.exec(line))) {
        ensureParticipant(m[2], m[3] ? stripQuotes(m[3]) : m[2], m[1].toLowerCase());
        continue;
      }
      if ((m = /^(alt|opt|loop|par|critical|break)\b(.*)$/i.exec(line))) {
        const blk = {
          type: m[1].toLowerCase(),
          label: m[2].trim(),
          depth: blockStack.length,
          elbows: [],
          involved: new Set(),
        };
        blocks.push(blk);
        blockStack.push(blk);
        items.push({ kind: "blockStart", blk });
        continue;
      }
      if ((m = /^(else|and)\b(.*)$/i.exec(line))) {
        const top = blockStack[blockStack.length - 1];
        if (!top) return null;
        const divider = { kind: "blockElse", blk: top, label: m[2].trim() };
        top.elbows.push(divider);
        items.push(divider);
        continue;
      }
      if (/^end\s*;?$/i.test(line)) {
        const top = blockStack.pop();
        if (!top) return null;
        items.push({ kind: "blockEnd", blk: top });
        continue;
      }
      if ((m = /^Note\s+(over|right\s+of|left\s+of)\s+([^:]+):(.*)$/i.exec(line))) {
        const pos = m[1].toLowerCase().replace(/\s+/g, " ");
        const targets = m[2].split(",").map(s => s.trim()).filter(Boolean);
        if (!targets.length) return null;
        for (const t of targets) {
          ensureParticipant(t);
          for (const b of blockStack) b.involved.add(t);
        }
        items.push({ kind: "note", pos, targets, text: m[3].trim() });
        continue;
      }
      if ((m = /^([\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*)\s*(-->>|->>|-->|->|--x|-x|--\)|-\))([+-]?)\s*([\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*)\s*:(.*)$/u.exec(line))) {
        const from = m[1], arrow = m[2], to = m[4];
        let text = m[5].trim();
        ensureParticipant(from);
        ensureParticipant(to);
        for (const b of blockStack) { b.involved.add(from); b.involved.add(to); }
        if (autoNumber) {
          msgCounter++;
          text = text ? `${msgCounter}. ${text}` : String(msgCounter);
        }
        items.push({ kind: "msg", from, to, arrow, text });
        continue;
      }
      return null;
    }

    if (!participants.length || participants.length > 60 || items.length > 250) return null;

    // Participant sizing and column gaps
    for (const p of participants) {
      p.w = Math.max(88, measureTextWidth(p.label, 13) + 28);
      p.h = p.kind === "actor" ? 56 : 40;
    }
    const gaps = new Array(Math.max(0, participants.length - 1)).fill(0);
    for (let i = 0; i < gaps.length; i++) {
      gaps[i] = Math.max((participants[i].w + participants[i + 1].w) / 2 + 32, 128);
    }

    let leftPad = 28 + participants[0].w / 2;
    let rightPad = 28 + participants[participants.length - 1].w / 2;

    for (const it of items) {
      if (it.kind === "msg") {
        const a = pMap.get(it.from).index;
        const b = pMap.get(it.to).index;
        const tw = measureTextWidth(it.text, 12.5);
        if (a === b) {
          const needed = tw + 56;
          if (a < gaps.length && gaps[a] < needed) gaps[a] = needed;
          if (a === participants.length - 1) rightPad = Math.max(rightPad, tw + 68);
        } else {
          const lo = Math.min(a, b), hi = Math.max(a, b);
          const span = gaps.slice(lo, hi).reduce((s, g) => s + g, 0);
          const needed = tw + 44;
          if (span < needed) {
            const add = (needed - span) / (hi - lo);
            for (let k = lo; k < hi; k++) gaps[k] += add;
          }
        }
      } else if (it.kind === "note") {
        const nw = Math.max(84, measureTextWidth(it.text, 12) + 24);
        const a = pMap.get(it.targets[0]).index;
        if (it.pos === "left of") {
          if (a === 0) leftPad = Math.max(leftPad, nw + 36);
          else if (gaps[a - 1] < nw + 32) gaps[a - 1] = nw + 32;
        } else if (it.pos === "right of") {
          if (a === participants.length - 1) rightPad = Math.max(rightPad, nw + 36);
          else if (gaps[a] < nw + 32) gaps[a] = nw + 32;
        } else if (it.targets.length === 1) {
          if (a === 0) leftPad = Math.max(leftPad, nw / 2 + 24);
          if (a === participants.length - 1) rightPad = Math.max(rightPad, nw / 2 + 24);
        } else {
          const b = pMap.get(it.targets[it.targets.length - 1]).index;
          const lo = Math.min(a, b), hi = Math.max(a, b);
          const span = gaps.slice(lo, hi).reduce((s, g) => s + g, 0);
          const overflow = Math.max(0, (nw - span) / 2);
          if (lo === 0) leftPad = Math.max(leftPad, overflow + 24);
          if (hi === participants.length - 1) rightPad = Math.max(rightPad, overflow + 24);
          if (lo > 0 && gaps[lo - 1] < overflow + 24) gaps[lo - 1] = overflow + 24;
          if (hi < gaps.length && gaps[hi] < overflow + 24) gaps[hi] = overflow + 24;
        }
      }
    }

    if (blocks.length) {
      leftPad = Math.max(leftPad, participants[0].w / 2 + 34 + blocks.length * 6);
      rightPad = Math.max(rightPad, participants[participants.length - 1].w / 2 + 34 + blocks.length * 6);
    }

    let cx = leftPad;
    for (let i = 0; i < participants.length; i++) {
      participants[i].cx = cx;
      if (i < gaps.length) cx += gaps[i];
    }

    // Precompute block boxes so long alt/opt/loop labels expand right canvas edge cleanly
    let maxRight = participants[participants.length - 1].cx + rightPad;
    const blockBoxes = [];
    for (const blk of blocks) {
      let minIdx = participants.length - 1, maxIdx = 0;
      if (blk.involved.size) {
        for (const id of blk.involved) {
          const idx = pMap.get(id).index;
          if (idx < minIdx) minIdx = idx;
          if (idx > maxIdx) maxIdx = idx;
        }
      } else {
        minIdx = 0;
        maxIdx = participants.length - 1;
      }
      const pad = 26 + Math.max(0, 2 - blk.depth) * 6;
      const bx = participants[minIdx].cx - participants[minIdx].w / 2 - pad * 0.4;
      const br = participants[maxIdx].cx + participants[maxIdx].w / 2 + pad * 0.4;
      const badgeW = measureTextWidth(blk.type, 11.5) + 18;
      let headerNeed = badgeW + (blk.label ? measureTextWidth("[" + blk.label + "]", 11.5) + 24 : 16);
      for (const el of blk.elbows) {
        if (el.label) headerNeed = Math.max(headerNeed, measureTextWidth("[" + el.label + "]", 11.5) + 28);
      }
      const bw = Math.max(120, br - bx, headerNeed);
      if (bx + bw + 24 > maxRight) maxRight = bx + bw + 24;
      blockBoxes.push({ blk, bx, bw, badgeW });
    }
    const W = Math.ceil(maxRight);

    const topBoxH = Math.max(...participants.map(p => p.h));
    let y = 24 + topBoxH + 18;
    for (const it of items) {
      if (it.kind === "blockStart") {
        it.blk.topY = y;
        y += 28;
      } else if (it.kind === "blockElse") {
        it.y = y;
        y += 26;
      } else if (it.kind === "blockEnd") {
        y += 6;
        it.blk.bottomY = y;
        y += 14;
      } else if (it.kind === "msg") {
        const lns = splitLines(it.text);
        const textH = lns.length * 16.5;
        if (it.from === it.to) {
          it.y = y + Math.max(18, textH * 0.6);
          y = it.y + Math.max(38, textH + 14);
        } else {
          it.y = y + textH + 8;
          y = it.y + 18;
        }
      } else if (it.kind === "note") {
        const lns = splitLines(it.text);
        it.h = Math.max(32, lns.length * 16.5 + 14);
        it.y = y;
        y += it.h + 14;
      }
    }
    for (const blk of blocks) {
      if (blk.bottomY == null) blk.bottomY = y;
    }

    const lifelineBottom = y + 10;
    const bottomY = lifelineBottom + 4;
    const H = Math.ceil(bottomY + topBoxH + 24);

    const parts = [];
    parts.push(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" style="background:transparent;max-width:100%;height:auto">`
    );
    parts.push(`<title>${esc("Sequence diagram")}</title>`);
    parts.push(
      `<defs>` +
      `<marker id="${uid}-seq-fill" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">` +
      `<path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--ad-text-secondary, #686764)"/></marker>` +
      `<marker id="${uid}-seq-open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">` +
      `<path d="M 1 1.5 L 9 5 L 1 8.5" fill="none" stroke="var(--ad-text-secondary, #686764)" stroke-width="1.5" stroke-linejoin="round"/></marker>` +
      `<marker id="${uid}-seq-cross" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto">` +
      `<path d="M 2 2 L 8 8 M 8 2 L 2 8" fill="none" stroke="var(--ad-text-secondary, #686764)" stroke-width="1.6" stroke-linecap="round"/></marker>` +
      `</defs>`
    );

    // 1. Control blocks
    for (const { blk, bx, bw, badgeW } of blockBoxes) {
      const bh = Math.max(36, blk.bottomY - blk.topY);
      parts.push(
        `<rect x="${bx.toFixed(1)}" y="${blk.topY.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="6" ` +
        `fill="var(--ad-surface-hover, #f0efec)" fill-opacity="0.28" stroke="var(--ad-border, #d0d7de)" stroke-width="1.2"/>`
      );
      parts.push(
        `<path d="M ${bx.toFixed(1)} ${blk.topY.toFixed(1)} h ${badgeW.toFixed(1)} v 16 l -6 6 h ${(6 - badgeW).toFixed(1)} z" ` +
        `fill="var(--ad-surface-hover, #f0efec)" stroke="var(--ad-border, #d0d7de)" stroke-width="1"/>` +
        svgText(bx + badgeW / 2, blk.topY + 11, blk.type, 11.5, { weight: "600", fill: "var(--ad-accent, #6840df)" })
      );
      if (blk.label) {
        parts.push(svgText(bx + badgeW + 10, blk.topY + 11, "[" + blk.label + "]", 11.5, { anchor: "start", fill: "var(--ad-text-secondary, #686764)" }));
      }
      for (const el of blk.elbows) {
        parts.push(`<line x1="${bx.toFixed(1)}" y1="${el.y.toFixed(1)}" x2="${(bx + bw).toFixed(1)}" y2="${el.y.toFixed(1)}" stroke="var(--ad-border, #d0d7de)" stroke-width="1.1" stroke-dasharray="5,4"/>`);
        if (el.label) {
          parts.push(svgText(bx + 12, el.y + 13, "[" + el.label + "]", 11.5, { anchor: "start", fill: "var(--ad-text-secondary, #686764)" }));
        }
      }
    }

    // 2. Lifelines
    const lineTop = 24 + topBoxH;
    for (const p of participants) {
      parts.push(`<line x1="${p.cx.toFixed(1)}" y1="${lineTop.toFixed(1)}" x2="${p.cx.toFixed(1)}" y2="${lifelineBottom.toFixed(1)}" stroke="var(--ad-border, #d0d7de)" stroke-width="1.2" stroke-dasharray="5,4"/>`);
    }

    // 3. Messages and notes
    for (const it of items) {
      if (it.kind === "msg") {
        const x1 = pMap.get(it.from).cx;
        const x2 = pMap.get(it.to).cx;
        const dashed = it.arrow.startsWith("--") ? ' stroke-dasharray="6,4"' : "";
        const markerId = it.arrow.endsWith("x") ? "seq-cross" : (it.arrow.endsWith(">>") || it.arrow.endsWith(">") ? "seq-fill" : "seq-open");
        const mEnd = ` marker-end="url(#${uid}-${markerId})"`;
        if (x1 === x2) {
          const loopW = 34, loopH = 22;
          const d = `M ${x1.toFixed(1)} ${it.y.toFixed(1)} h ${loopW} v ${loopH} h ${-loopW}`;
          parts.push(`<path d="${d}" fill="none" stroke="var(--ad-text-secondary, #686764)" stroke-width="1.5"${dashed}${mEnd}/>`);
          if (it.text) {
            parts.push(svgText(x1 + loopW + 8, it.y + loopH / 2, it.text, 12.5, { anchor: "start" }));
          }
        } else {
          parts.push(`<line x1="${x1.toFixed(1)}" y1="${it.y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${it.y.toFixed(1)}" stroke="var(--ad-text-secondary, #686764)" stroke-width="1.5"${dashed}${mEnd}/>`);
          if (it.text) {
            const mx = (x1 + x2) / 2;
            const lns = splitLines(it.text);
            const ty = it.y - 8 - (lns.length - 1) * 8;
            parts.push(svgText(mx, ty, it.text, 12.5));
          }
        }
      } else if (it.kind === "note") {
        const nw = Math.max(84, measureTextWidth(it.text, 12) + 24);
        let nx;
        const p0 = pMap.get(it.targets[0]);
        if (it.pos === "right of") {
          nx = p0.cx + 14;
        } else if (it.pos === "left of") {
          nx = p0.cx - 14 - nw;
        } else if (it.targets.length >= 2) {
          const p1 = pMap.get(it.targets[it.targets.length - 1]);
          const lo = Math.min(p0.cx, p1.cx);
          const hi = Math.max(p0.cx, p1.cx);
          const spanW = Math.max(nw, hi - lo + 40);
          nx = (lo + hi) / 2 - spanW / 2;
          parts.push(
            `<rect x="${nx.toFixed(1)}" y="${it.y.toFixed(1)}" width="${spanW.toFixed(1)}" height="${it.h.toFixed(1)}" rx="6" ` +
            `fill="var(--ad-surface-hover, #f0efec)" stroke="var(--ad-border, #d0d7de)" stroke-width="1.2"/>` +
            svgText(nx + spanW / 2, it.y + it.h / 2, it.text, 12)
          );
          continue;
        } else {
          nx = p0.cx - nw / 2;
        }
        parts.push(
          `<rect x="${nx.toFixed(1)}" y="${it.y.toFixed(1)}" width="${nw.toFixed(1)}" height="${it.h.toFixed(1)}" rx="6" ` +
          `fill="var(--ad-surface-hover, #f0efec)" stroke="var(--ad-border, #d0d7de)" stroke-width="1.2"/>` +
          svgText(nx + nw / 2, it.y + it.h / 2, it.text, 12)
        );
      }
    }

    // 4. Participant boxes (top & bottom)
    function drawParticipant(p, topY) {
      if (p.kind === "actor") {
        const cx = p.cx;
        const headY = topY + 10;
        parts.push(
          `<g class="mermaid-actor">` +
          `<circle cx="${cx.toFixed(1)}" cy="${headY.toFixed(1)}" r="7" fill="var(--ad-surface, #ffffff)" stroke="var(--ad-accent, #6840df)" stroke-width="1.6"/>` +
          `<path d="M ${cx.toFixed(1)} ${(headY + 7).toFixed(1)} v 14 M ${(cx - 10).toFixed(1)} ${(headY + 13).toFixed(1)} h 20 M ${cx.toFixed(1)} ${(headY + 21).toFixed(1)} l -8 10 M ${cx.toFixed(1)} ${(headY + 21).toFixed(1)} l 8 10" ` +
          `fill="none" stroke="var(--ad-accent, #6840df)" stroke-width="1.6" stroke-linecap="round"/>` +
          svgText(cx, topY + 49, p.label, 13, { weight: "600" }) +
          `</g>`
        );
      } else {
        parts.push(
          `<g class="mermaid-participant">` +
          `<rect x="${(p.cx - p.w / 2).toFixed(1)}" y="${topY.toFixed(1)}" width="${p.w.toFixed(1)}" height="40" rx="7" ` +
          `fill="var(--ad-surface, #ffffff)" stroke="var(--ad-border, #d0d7de)" stroke-width="1.5"/>` +
          svgText(p.cx, topY + 20, p.label, 13, { weight: "600" }) +
          `</g>`
        );
      }
    }

    for (const p of participants) {
      drawParticipant(p, 24);
      drawParticipant(p, bottomY);
    }

    parts.push("</svg>");
    return parts.join("");
  }
}

export function hasMermaidHtml(raw) {
  return typeof raw === "string" && /\bclass\s*=\s*(?:"[^"]*\bmermaid\b[^"]*"|'[^']*\bmermaid\b[^']*'|mermaid\b)/i.test(raw);
}

const mermaidStyle = `<style>.mermaid-diagram{margin:1.25em 0;text-align:center;overflow-x:auto}`
  + `.mermaid-diagram svg{display:block;max-width:100%;height:auto;margin:0 auto}`
  + `@media print{.mermaid-diagram{break-inside:avoid}}</style>`;

function mountMermaidBlocks(render) {
  function run() {
    const nodes = document.querySelectorAll("pre.mermaid, div.mermaid");
    for (const el of nodes) {
      if (el.dataset.mermaidDone) continue;
      el.dataset.mermaidDone = "1";
      const svg = render(el.textContent || "");
      if (!svg) continue;
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
      if (doc.querySelector("parsererror")) continue;
      const svgEl = doc.documentElement;
      if (!svgEl || svgEl.nodeName.toLowerCase() !== "svg") continue;
      const fig = document.createElement("figure");
      fig.className = "mermaid-diagram";
      fig.setAttribute("role", "img");
      const title = svgEl.querySelector("title")?.textContent;
      if (title) fig.setAttribute("aria-label", title);
      fig.append(document.importNode(svgEl, true));
      el.replaceWith(fig);
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run, { once: true });
  } else {
    run();
  }
}

export function injectMermaidHtml(page, raw) {
  if (!hasMermaidHtml(raw) || page.includes("data-agent-mermaid")) return page;
  const renderer = String(renderMermaidSvg).replace(/<\/script/gi, "<\\/script");
  const script = `<script data-agent-mermaid>(${mountMermaidBlocks})(${renderer})</script>`;
  return injectHead(page, mermaidStyle + script);
}
