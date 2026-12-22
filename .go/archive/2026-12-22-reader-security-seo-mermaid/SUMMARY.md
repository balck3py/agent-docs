# Archive Summary: Reader CSP, Authoring Checks, Mermaid & Landing SEO

- **Topic**: `reader-security-seo-mermaid` | **Date**: `2026-12-22` | **Review**: `passed`
- **Supersedes / Builds On**: none

## Background
对照 OpenAI Intelligent UI 架构与 2026 年同类 AI 文档/Artifact 托管产品后，补齐 `agent-docs` 与官网 `agent-docs-landing` 的四项短板：正式阅读器与 PDF 打印沙箱缺少防外泄 CSP；`lib/authoring.mjs` 静态提示缺少离线违禁资源、脚本网络调用、宽表滚动与打印规则检测；简单流程图与时序图被迫手写 Canvas 2D、尚不支持 Mermaid；官网 5 语言 SEO 元数据与 JSON-LD 尚未覆盖高意图检索词与 `SoftwareApplication`/`FAQPage`。

## Approach
坚持零新增运行时依赖与最小增量原则，复用现有模块：
- `[Irreversible]` 抽出 `public/_palette.js` 的 `previewPolicy` / `applyPreviewPolicy`（并修补 `injectHead` 前置 BOM 处理），在 `public/_scroll.js`（所有 `adaptive`/`original` 主预览）与 `public/_download.js`（PDF 打印沙箱）统一注入严格防外泄 `<meta http-equiv="Content-Security-Policy">`，不改动仓库原始快照与离线下载文件。
- 扩展 `lib/authoring.mjs` 新增 4 条低误报 advisory 规则（外部运行时资源、真实 JS `<script>` 出站调用、裸 `<table>`、多 `<section>`/`<nav>` 缺 `@media print`），确保所有内置模板与现代自适应文档 0 误报。
- `[Irreversible]` 新建零依赖 `public/_mermaid.js` 实现双通道渲染：Markdown ```` ```mermaid ```` 在 `public/_formats.js` 宿主纯字符串直出 `<svg>`（缩略图/预览/打印/下载全生效）；HTML `<pre class="mermaid">`/`<div class="mermaid">` 通过 `public/_app.js` 按需向沙箱注入自包含内联脚本（严守不在宿主解析不可信 HTML 红线，并加 `data-agent-mermaid` 幂等保护）。支持 `flowchart`/`graph` 与 `sequenceDiagram` 子集、Unicode 裸 ID、CJK 宽算、严格 XML 转义、边界自适应防裁剪与不支持语法降级；同步更新 `public/agent-docs/SKILL.md`。
- 在 `agent-docs-landing` 更新 5 语言（`en`/`zh-CN`/`zh-TW`/`ja`/`ko`）的 `locales/*.json`、`content/*.json`、`seo.mjs` 与 `check.mjs`，补强 `title`/`description`/`keywords`、`SoftwareApplication` 与复用已有 `questions` 的 `FAQPage` JSON-LD，并重建全部 40 个规范页面。
- 在 `.go/MEMORY.md` 登记带触发阈值（单库文档 > 100 或 P95 API > 500ms）的并行 Agent 性能剖析待办项。

## Conclusion
- 已修改/新增：`agent-docs` 的 `public/_palette.js`、`public/_scroll.js`、`public/_download.js`、`public/_mermaid.js`、`public/_formats.js`、`public/_app.js`、`lib/authoring.mjs`、`public/agent-docs/SKILL.md`、`tests/security.test.mjs`、`tests/authoring.test.mjs`、`tests/mermaid.test.mjs`、`.go/MEMORY.md`；`agent-docs-landing` 的 `seo.mjs`、`check.mjs`、`locales/*.json`、`content/*.json` 与 `public/**`（40 页）。
- 独立 `/go-review` 发现并修复 `public/_mermaid.js` 中 3 项 Important（Unicode 裸 ID、流程图回边/自环/长标签 `viewBox` 裁剪、时序图宽 `Note over` 与长控制块标签溢出）及 1 项 Minor（HTML 重复注入幂等性），并全部补齐回归断言。
- 验证结果：`agent-docs` `npm test` **62/62 通过（8/8 suites，0 失败）**；`agent-docs-landing` `node build.mjs && node check.mjs` **40 个规范页面全部通过**（零 `noindex`）。
- 已知限制：`shortcut: meta CSP 阻止 fetch/XHR/sendBeacon/img/font/form/media/iframe/worker 静默后台外泄，但浏览器 meta CSP 无法阻止 sandbox="allow-scripts" 内的 window.location/meta refresh 自身导航外泄`；`shortcut: Mermaid 仅内置 flowchart/graph 与 sequenceDiagram 常用子集，其余图表类型安全降级保留原文代码块`。
