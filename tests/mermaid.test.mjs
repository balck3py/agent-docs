import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { runInNewContext } from "node:vm";
import { renderMermaidSvg, hasMermaidHtml, injectMermaidHtml } from "../public/_mermaid.js";
import { markdown, preview } from "../public/_formats.js";
import { applyPreviewPolicy, previewPolicy } from "../public/_palette.js";
import { authoringGuide } from "../cli/client.mjs";

it("renders flowchart TD and LR with shapes, edge labels, chained edges, subgraphs, CJK, and cycles", () => {
  const td = renderMermaidSvg(`
    flowchart TD
      %% leading comment
      subgraph core [Core Pipeline]
        A([Start]) --> B["Step (1)<br/>输入"]
        B -->|Yes| C{Decision?}
        C -. Retry .-> B
        C == Done ==> D((End))
      end
      D --> E[Log] --> F(Finish)
      E --> B
      E --> E
  `);
  assert.ok(td, "Expected SVG output for flowchart TD");
  assert.match(td, /^<svg\b[^>]*viewBox="0 0 \d+ \d+"[^>]*role="img"/);
  assert.match(td, /<title>Flowchart diagram<\/title>/);
  assert.match(td, /var\(--ad-surface/);
  assert.match(td, /var\(--ad-text/);
  assert.match(td, /var\(--ad-border/);
  assert.match(td, /var\(--ad-accent/);
  assert.match(td, /Core Pipeline/);
  assert.match(td, /输入/);
  assert.match(td, /Yes/);
  assert.match(td, /Retry/);
  assert.match(td, /Done/);
  assert.match(td, /<polygon\b/); // diamond
  assert.match(td, /<circle\b/); // circle

  const lr = renderMermaidSvg(`
    graph LR
      A[客户端请求] -->|鉴权通过| B[业务网关] --> C[(存储)]
  `);
  assert.ok(lr, "Expected SVG output for graph LR");
  assert.match(lr, /客户端请求/);
  assert.match(lr, /鉴权通过/);

  // Cycle-only graph must terminate and render cleanly
  const cycle = renderMermaidSvg(`
    flowchart TD
      X --> Y
      Y --> Z
      Z --> X
  `);
  assert.ok(cycle);
  assert.match(cycle, /<svg\b/);

  // CJK label gets wider box than same-char-count narrow ASCII
  const cjk = renderMermaidSvg(`flowchart TD\nA[中文节点名称]`);
  const narrow = renderMermaidSvg(`flowchart TD\nA[iiiiii]`);
  const cjkW = Number(cjk.match(/viewBox="0 0 (\d+)/)[1]);
  const narrowW = Number(narrow.match(/viewBox="0 0 (\d+)/)[1]);
  assert.ok(cjkW > narrowW, `Expected CJK width ${cjkW} > narrow ASCII width ${narrowW}`);
});

it("renders sequenceDiagram with participants, actors, arrows, self-calls, notes, and control blocks", () => {
  const svg = renderMermaidSvg(`
    sequenceDiagram
      autonumber
      actor U as 用户
      participant A as API Gateway
      participant DB as "Database"
      U->>A: 发起请求
      A->>A: 本地校验
      Note right of A: Token check
      alt Valid
        A->>+DB: Query
        DB-->>-A: Rows
      else Invalid
        A--xU: 401 Unauthorized
      end
      loop Retry
        U-)A: Ping
      end
      Note over U,A: Done<br/>完成
  `);
  assert.ok(svg, "Expected SVG output for sequenceDiagram");
  assert.match(svg, /<title>Sequence diagram<\/title>/);
  assert.match(svg, /用户/);
  assert.match(svg, /API Gateway/);
  assert.match(svg, /1\. 发起请求/);
  assert.match(svg, /Token check/);
  assert.match(svg, />alt</);
  assert.match(svg, /\[Valid\]/);
  assert.match(svg, /\[Invalid\]/);
  assert.match(svg, />loop</);
  assert.match(svg, /完成/);
});

it("escapes XSS payloads and enforces size and complexity bounds", () => {
  const maliciousFlow = renderMermaidSvg(`
    flowchart TD
      subgraph sg["<script>alert(1)</script>"]
        A["<img src=x onerror=alert(1)>"] -->|"<svg onload=alert(2)>"| B[javascript:alert(3)]
      end
  `);
  assert.ok(maliciousFlow);
  assert.doesNotMatch(maliciousFlow, /<script/i);
  assert.doesNotMatch(maliciousFlow, /<img\b/i);
  assert.doesNotMatch(maliciousFlow, /<foreignObject/i);
  assert.match(maliciousFlow, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(maliciousFlow, /&lt;img src=x onerror=alert\(1\)&gt;/);

  const maliciousSeq = renderMermaidSvg(`
    sequenceDiagram
      participant A as "><script>alert(1)</script>
      A->>B: "><img onerror=alert(1)>
  `);
  assert.ok(maliciousSeq);
  assert.doesNotMatch(maliciousSeq, /<script/i);
  assert.doesNotMatch(maliciousSeq, /<img\b/i);
  assert.match(maliciousSeq, /&quot;&gt;&lt;script&gt;/);

  // Oversized input (> 64 KiB) -> null
  assert.equal(renderMermaidSvg("flowchart TD\nA[" + "x".repeat(66000) + "]"), null);

  // Excessive nodes (> 120) -> null
  const manyNodes = Array.from({ length: 125 }, (_, i) => `N${i} --> N${i + 1}`).join("\n");
  assert.equal(renderMermaidSvg("flowchart TD\n" + manyNodes), null);
});

it("returns null for unsupported diagram types or invalid syntax and falls back in Markdown", () => {
  for (const bad of [
    "",
    "   \n%% comment only",
    "gantt\n  title Schedule\n  Task :a1, 2026-01-01, 3d",
    "erDiagram\n  USER ||--o{ ORDER : places",
    "pie\n  \"A\" : 40",
    "flowchart TD\n  A[unclosed",
    "not a diagram",
  ]) {
    assert.equal(renderMermaidSvg(bad), null, `Expected null for: ${bad}`);
  }

  const md = "# Title\n\n```mermaid\ngantt\n  title X <script>\n```\n\n```MERMAID  \nflowchart LR\n  A --> B\n```\n";
  const html = markdown(md);
  assert.match(html, /<pre><code>gantt\n  title X &lt;script&gt;<\/code><\/pre>/);
  assert.match(html, /<figure class="mermaid-diagram"><svg\b/);

  const page = preview(md, "md");
  assert.match(page, /\.mermaid-diagram\{/);
  assert.match(page, /break-inside:avoid/);
  assert.match(page, /<figure class="mermaid-diagram"><svg\b/);
});

it("detects and injects self-contained Mermaid rendering into HTML only when opted in", () => {
  const plain = "<!doctype html><html><head><title>Plain</title></head><body><pre>flowchart TD\nA-->B</pre></body></html>";
  assert.equal(hasMermaidHtml(plain), false);
  assert.equal(injectMermaidHtml(plain, plain), plain);

  const raw = '<!doctype html><html><head><title>Flow</title></head><body><pre class="mermaid">flowchart TD\nA[In] --> B[Out]</pre><div class="note mermaid">sequenceDiagram\nA->>B: Hi</div><pre class="mermaid">gantt\n  title Skip</pre></body></html>';
  assert.equal(hasMermaidHtml(raw), true);

  const injected = injectMermaidHtml(raw, raw);
  assert.equal(injectMermaidHtml(injected, raw), injected, "injectMermaidHtml must be idempotent");
  assert.ok(injected.startsWith("<!doctype html>"));
  assert.match(injected, /\.mermaid-diagram\{/);
  const policyWrapped = applyPreviewPolicy(injected);
  assert.ok(policyWrapped.startsWith(`<!doctype html><meta http-equiv="Content-Security-Policy" content="${previewPolicy}">`));

  // Execute injected inline script inside vm with lightweight DOM mock
  const scriptMatch = injected.match(/<script\b[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, "Expected injected Mermaid script");

  const makeEl = (tag, className, text) => {
    const el = {
      nodeName: tag.toUpperCase(),
      className,
      textContent: text,
      dataset: {},
      attrs: new Map(),
      children: [],
      replacedBy: null,
      setAttribute(k, v) { this.attrs.set(k, String(v)); },
      getAttribute(k) { return this.attrs.get(k); },
      append(...nodes) { this.children.push(...nodes); },
      replaceWith(node) { this.replacedBy = node; },
      querySelector(sel) {
        if (sel === "title") {
          const m = /<title>([^<]*)<\/title>/.exec(text);
          return m ? { textContent: m[1] } : null;
        }
        return null;
      },
    };
    return el;
  };

  const preValid = makeEl("pre", "mermaid", "flowchart TD\nA[In] --> B[Out]");
  const divValid = makeEl("div", "note mermaid", "sequenceDiagram\nA->>B: Hi");
  const preUnsupported = makeEl("pre", "mermaid", "gantt\n  title Skip");

  class MockDOMParser {
    parseFromString(str) {
      const ok = str.startsWith("<svg ") && str.endsWith("</svg>");
      const svgEl = ok ? makeEl("svg", "", str) : null;
      return {
        documentElement: svgEl,
        querySelector(sel) { return sel === "parsererror" && !ok ? {} : null; },
      };
    }
  }

  const documentMock = {
    readyState: "complete",
    querySelectorAll() { return [preValid, divValid, preUnsupported]; },
    createElement(tag) { return makeEl(tag, "", ""); },
    importNode(node) { return node; },
  };

  runInNewContext(scriptMatch[1], {
    document: documentMock,
    DOMParser: MockDOMParser,
  });

  assert.equal(preValid.replacedBy?.nodeName, "FIGURE");
  assert.equal(preValid.replacedBy?.className, "mermaid-diagram");
  assert.equal(preValid.replacedBy?.getAttribute("role"), "img");
  assert.equal(preValid.replacedBy?.getAttribute("aria-label"), "Flowchart diagram");
  assert.equal(preValid.replacedBy?.children[0]?.nodeName, "svg".toUpperCase());

  assert.equal(divValid.replacedBy?.nodeName, "FIGURE");
  assert.equal(divValid.replacedBy?.getAttribute("aria-label"), "Sequence diagram");

  // Unsupported diagram remains untouched
  assert.equal(preUnsupported.replacedBy, null);

  // _app.js wires injectMermaidHtml in both showVersion and exportPage
  const appSrc = readFileSync(new URL("../public/_app.js", import.meta.url), "utf8");
  assert.match(appSrc, /showVersion[\s\S]*?injectMermaidHtml\(page,\s*html\)/);
  assert.match(appSrc, /exportPage[\s\S]*?injectMermaidHtml\(page,\s*html\)/);
});

it("supports Unicode bare IDs and keeps all rects inside viewBox bounds", () => {
  const cases = [
    "flowchart TD\n开始 --> 处理 --> 结束",
    "flowchart TD\nA[Start] --> B[Work]\nB -. \"Retry after backoff timeout\" .-> A",
    "flowchart LR\nA[Start] --> B[End]\nB -->|retry| B",
    "sequenceDiagram\n用户->>服务端: 登录请求\n服务端-->>用户: 返回Token",
    "sequenceDiagram\nparticipant A\nalt Token expired or invalid signature check\nA->>A: refresh\nend",
    "sequenceDiagram\nA->>B: hi\nNote over A,B: 这是一段非常非常非常长的跨参与者说明文字用于测试边界裁剪",
  ];
  for (const src of cases) {
    const svg = renderMermaidSvg(src);
    assert.ok(svg, `Expected SVG for: ${src}`);
    const [, W, H] = svg.match(/viewBox="0 0 (\d+) (\d+)"/).map(Number);
    for (const m of svg.matchAll(/<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)) {
      const [x, y, w, h] = m.slice(1).map(Number);
      assert.ok(x >= 0 && y >= 0 && x + w <= W && y + h <= H, `Rect [${x},${y},${w},${h}] clipped outside ${W}x${H} for:\n${src}`);
    }
  }
});

it("documents offline Mermaid usage in SKILL.md without disturbing the HTML example", () => {
  const guide = authoringGuide();
  assert.match(guide, /flowchart/);
  assert.match(guide, /sequenceDiagram/);
  assert.match(guide, /<pre class="mermaid">/);
});
