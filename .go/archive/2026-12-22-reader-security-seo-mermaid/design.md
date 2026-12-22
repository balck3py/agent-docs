# Design: Reader CSP, Authoring Checks, Mermaid & Landing SEO

- **Topic**: `reader-security-seo-mermaid` | **Size**: `M`（轻量优化流程，跨两仓） | **Project**: `agent-docs`, `agent-docs-landing`
- **Builds On / Supersedes**: none（基于 2026-12-21 对 OpenAI Intelligent UI 的对比分析与设计自审修正）

## Goal & Background
在不引入重型框架或外部 CDN 的前提下，补齐 `agent-docs` 与官网 `agent-docs-landing` 的四个实用短板：
1. 正式阅读器与 PDF 打印沙箱的 `srcdoc` 预览缺少防外泄 CSP（目前仅缩略图 `_covers.js` 有）。
2. `lib/authoring.mjs` 静态检查缺少离线违禁资源/网络调用、宽表滚动、长文打印样式等提醒与修复片段。
3. `SKILL.md` 目前仅推荐 Canvas 2D，简单流程图/时序图写作成本偏高；需要支持 Mermaid 语法并离线渲染。
4. 官网 `agent-docs-landing` 的 SEO（5 语言 `title`/`description`/`keywords`、`SoftwareApplication` + `FAQPage` JSON-LD）尚未充分覆盖竞品与高意图检索词。
5. 记录「并行 Agent 性能剖析与优化」为带触发条件的待办项（当前不实施）。

## Chosen Approach
坚持 Ponytail 最小增量原则，全部复用现有模块、零新增运行时依赖，不改动存储结构、API 契约与权限模型：

### 1. Live Preview & Print 防外泄 CSP + 红队回归测试（`agent-docs`）
- 抽出公共函数 `applyPreviewPolicy(page)`（放于 `public/_palette.js` 复用 `injectHead`），在**所有带 `allow-scripts` 的临时 `srcdoc` 入口**强制于所有 `<script>` 之前注入防外泄 `<meta http-equiv="Content-Security-Policy">`：
  - `public/_scroll.js`（阅读器主预览，覆盖 `adaptive` 与 `original` 全部文档，绝不仅挂在 `themedPage()` 上）
  - `public/_download.js`（临时 PDF 打印沙箱 `sandbox="allow-scripts allow-modals"`）
- 策略内容：
  `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; object-src 'none'; media-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'`
- 不改动 GitHub 仓库原始快照，也不注入到离线下载 HTML。
- 在 `tests/` 新增安全/红队回归测试：验证 `adaptive`/`original`/print 三条路径均注入 CSP 且置于脚本之前、阻止外泄指令完整、伪造 `postMessage` 来源被宿主主题/滚动桥接拒绝。

### 2. 增强 `lib/authoring.mjs` 建议性检查（`agent-docs`）
- 保持“仅发 advisory `warnings`、不阻断发布、不改写原文”，确保现有 `public/templates/*` 全部保持 `0` 警告、现有单测断言不被误伤。
- 新增 4 条低误报规则（每条附简短修复建议）：
  1. **外部运行时资源**：仅扫描非注释/非 `<script>` HTML 中的 `<script[^>]+src="https?:...">`、`<link ... rel="stylesheet|preload|icon" href="https?:...">`、`<img[^>]+src="https?:...">` 及 `<style>` 内的 `@import`/`url(https?:...)`；不误报 `<a href="https://...">`。
  2. **出站网络调用**：仅提取原始 HTML 中真正的 `<script>...</script>` 脚本体（剥离 JS 注释后）检查 `\b(?:fetch|sendBeacon)\s*\(|\bnew\s+XMLHttpRequest\b`，绝不误报 `<pre>/<code>` 文档示例。
  3. **宽表横向滚动**：仅当存在 `<table\b` 且文档样式中完全未出现 `overflow(?:-x)?\s*:\s*auto` 时告警。
  4. **长文打印样式**：仅当存在 ≥ 3 个 `<section\b`（或 `<nav\b`）且缺少 `@media\s+print` 时告警，不误伤小工具模板与短单测片段。

### 3. 离线零依赖 Mermaid 支持与 `SKILL.md` 更新（`agent-docs`）
- 实测排除 `beautiful-mermaid`（强依赖 `elkjs@^0.11.0`，体积过大且破坏轻量依赖定位）。
- 新建纯 JS 零依赖模块 `public/_mermaid.js`，采用**双通道渲染**以严格遵守 `// Never parse document HTML on the host origin.` 安全红线：
  - **Markdown（`.md`）**：`public/_formats.js` 解析 ```` ```mermaid ```` 围栏块时，在宿主直接调用纯字符串无 DOM 的 `renderMermaidSvg(code)` 输出转义安全的内联 `<svg>`（颜色绑定 `--ad-*`）——预览、缩略图 `_covers.js`、打印、离线下载四处天然零脚本可用。
  - **HTML（`.html`）**：仅当源码包含 `class="mermaid"` / `class='mermaid'` 标记时，复用 `bridge` / `standaloneTheme` 模式，在预览（`_scroll.js`）、打印与离线下载（`_app.js` `exportPage`）向**沙箱内**按需注入极简内联渲染脚本（绝不在宿主解析 untrusted HTML，也不改写仓库原始快照）。
- **明确支持的 Mermaid 子集**：
  - `flowchart` / `graph`（`TD`/`TB`/`LR`/`RL`/`BT`、节点 `[rect]`/`(round)`/`{diamond}`/`([stadium])`/`((circle))`、箭头 `-->`/`---`/`-.->`/`==>` 与标签、`subgraph ... end`、有环图防死循环、中英文/全角字符宽度估算防溢出）。
  - `sequenceDiagram`（`participant`/`actor` 含 `as` 别名、实/虚线箭头、自调用、`Note over/left of/right of`、`alt`/`else`/`opt`/`loop`）。
  - 所有文本严格 XML/HTML 转义；遇到未支持图表类型或语法错误时安全降级保留原文代码块（不白屏、不抛未捕获异常）。
- 同步更新 `public/agent-docs/SKILL.md`：说明简单流程图与时序图可使用 Mermaid（列出支持的语法子集），复杂架构图或需要缩放/交互/导出 PNG 的核心图继续推荐 Canvas 2D。

### 4. 官网 SEO 优化（`agent-docs-landing`）
- 基于 2026 年竞品（Claude Artifacts、Display.dev、hosti、host-html、BinHTML、Peony、AgentGrid、PreviewShip）补强高意图词（`self-hosted AI document hosting`、`Claude Artifacts alternative`、`publish AI-generated HTML`、`private GitHub repository`、`version history`、`revocable share links`、`MCP`、`Cursor / Claude Code / Codex`）。
- 改动范围（`en`/`zh-CN`/`zh-TW`/`ja`/`ko` 5 语言全量 schema 对齐，确保 40 页 `title`/`description` 全局唯一）：
  - 优化 `locales/*.json` 与 `content/*.json` 的 `description`、`keywords` 及关键页面 `title`。
  - 在 `seo.mjs` 输出 `<meta name="keywords">`（兼顾 Bing/百度），并在首页 JSON-LD `@graph` 补充 **`SoftwareApplication`**（`applicationCategory: "DeveloperApplication"`、`operatingSystem: "Web"`、`offers: { price: "0" }`、`keywords`、`alternateName`）与 **`FAQPage`**（直接复用 `locales/*.json` 已有 `faq` 问答数据，提升 Google 富摘要）。
  - 严格遵守 `agent-docs-landing/AGENTS.md`：零 `noindex`，保留现有 `canonical` / `hreflang` / 示例 `Link` 响应头。

### 5. 待办记录（暂不实施）
- 在 `agent-docs/.go/MEMORY.md` 增加一条带明确触发条件的精简记录：「并行 Agent 性能剖析与优化（API 往返、缩略图并发、大文档滚动）——触发条件：单库文档 > 100 或 P95 API 延迟 > 500ms」。

## Reused Existing Modules
- `agent-docs/public/_palette.js` — `injectHead`、`paletteCSS`、`themedPage`、`bridge`
- `agent-docs/public/_scroll.js` — 主预览 `srcdoc` 封装
- `agent-docs/public/_download.js` — PDF 打印临时 `srcdoc` 封装与离线 HTML 下载
- `agent-docs/public/_formats.js` — Markdown 围栏块解析与预览包装
- `agent-docs/public/_app.js` — `showVersion` / `exportPage` 渲染与导出管线
- `agent-docs/lib/authoring.mjs` — CLI `check` 与服务端 API 共用的静态提示检查
- `agent-docs/public/agent-docs/SKILL.md` — 跨 Agent 书写规范
- `agent-docs-landing/seo.mjs`、`locales/*.json`、`content/*.json`、`build.mjs`、`check.mjs`

## Explicitly Out of Scope (Ponytail Guardrail)
- **可复用 UI 原语 / 声明式组件块（L1/L2/L3）**：留待后续独立讨论，本轮不实现。
- **移动端手势、Find-in-Page 与跨版本交互状态保留**：按用户指示忽略。
- **并行 Agent 性能剖析与优化**：仅登记触发阈值，本轮不实施。
- **全量 `mermaid.js`、`beautiful-mermaid`（依赖 `elkjs`）或任意外部 CDN**。
- **阻断式发布校验**：`authoring.mjs` 继续只返回 advisory `warnings`。

## Key Decisions & Assumptions
- `[Irreversible]` 防外泄 CSP 仅注入临时预览与临时打印沙箱，不改写仓库原始快照与下载文件；`shortcut: meta CSP 无法阻止 sandbox="allow-scripts" 内的 window.location / meta refresh 自身导航外泄（主流浏览器未支持 navigate-to），本轮防守目标是静默后台外泄（fetch/XHR/sendBeacon/img/font/form/media/iframe）`。
- `[Irreversible]` 坚守“绝不在宿主解析 untrusted HTML”红线：Markdown Mermaid 宿主纯字符串直出 `<svg>`；HTML Mermaid 按需注入沙箱内联脚本（缩略图禁用脚本，因此 HTML 内 Mermaid 缩略图保持源码/占位，与 Canvas 2D 一致）。
- 官网 `<meta name="keywords">` 对 Google 权重近乎为零，Google 收益主要来自更新后的 `title`/`description` + `SoftwareApplication` + `FAQPage` JSON-LD。

## Verification Strategy
- `agent-docs`: `npm test`（含 `node scripts/template-csp.mjs --check`，覆盖新增 CSP/红队测试、`authoring.mjs` 规则与误报测试、Mermaid flowchart/sequenceDiagram/CJK/转义/降级测试）
- `agent-docs-landing`: `node build.mjs && node check.mjs`（确认 5 语言 schema 一致、40 页唯一 title/description、JSON-LD 合法、零 `noindex`、示例 `Link` canonical 头正确）

## Tasks
- [ ] **T1** (`agent-docs`): 抽出 `applyPreviewPolicy`，为 `_scroll.js` 主预览与 `_download.js` 打印沙箱统一注入防外泄 CSP，并补充安全/红队回归测试
- [ ] **T2** (`agent-docs`): 扩展 `lib/authoring.mjs`（外链资源、脚本网络调用、宽表滚动、长文打印样式 + 修复片段）并更新 `tests/authoring.test.mjs`
- [ ] **T3** (`agent-docs`): 实现零依赖 `public/_mermaid.js`（`flowchart`/`sequenceDiagram` + CJK 宽算 + 转义 + 降级），接入 Markdown 静态直出与 HTML 沙箱按需注入，更新 `SKILL.md` 与单测
- [ ] **T4** (`agent-docs-landing`): 更新 5 语言 `locales/*.json`、`content/*.json` 与 `seo.mjs`（`description`/`keywords`/`SoftwareApplication`/`FAQPage`），执行 `node build.mjs && node check.mjs`
- [ ] **T5** (`agent-docs`): 在 `.go/MEMORY.md` 记录带触发阈值的「并行 Agent 性能剖析」待办优化项

## Resume Snapshot
- **Phase**: `awaiting_approval`（已完成设计自审并修正 3 项 Critical + 3 项 Important）
- **Last Completed**: 根据代码核查修订 `design.md`，更新 `state.json`
- **Next Step**: 用户确认后执行 `/go-run`（可直接按 T1 → T5 顺序推进，完成后进入 `/go-review` 与 `/go-archive`）
- **Dead Ends**: `beautiful-mermaid@1.1.3` 强依赖 `elkjs@^0.11.0`，非零依赖；不可把 CSP 只挂在 `themedPage()`（会漏掉 `original` HTML）；不可在宿主解析 untrusted HTML 替换 Mermaid
