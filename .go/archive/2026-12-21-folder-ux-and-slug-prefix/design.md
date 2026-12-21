# Design: 文件夹交互反馈与序号前缀 Slug 规则优化

- **Topic**: `folder-ux-and-slug-prefix` | **Size**: `M` | **Project**: `agent-docs`
- **Builds On / Supersedes**: `nested-library-folders`

## Goal & Background
优化 Library 中文件夹相关的 4 个高频体验问题：新建/保存文件夹缺少明显 loading 反馈、拖拽文档进文件夹预览不明显且目标文件夹缺少背景高亮、`Move to` 弹窗点击目标后无进行中状态、以及带排序序号前缀（如 `01.xxx`、`02。xxx`、`03-xxx`、`04：xxx`）的文件夹名会把前缀也编进 URL slug。

## Chosen Approach
**最小增量复用方案**（无新增依赖，仅扩展现有模块与主题变量）：
1. **统一 Busy/Loading 机制**：扩展 [`withBusy`](file:///home/antigravity/balck3py/agent-docs/public/_ui.js#L46-L56) 支持 `aria-busy="true"` 与可选文案，在 CSS 中用 `[aria-busy="true"]::before` 渲染轻量旋转 spinner（`prefers-reduced-motion` 下降级为静态指示），同时覆盖「新建/重命名文件夹确认按钮」与「`Move to` 目标按钮」。
2. **原生 Drag Ghost Mini 卡片 + 背景高亮**：继续使用原生 HTML5 Drag & Drop，在 `ondragstart` 动态挂载一次性 `.drag-ghost` 小卡片并调用 `dataTransfer.setDragImage(...)`；目标文件夹 `.drop-target` 复用现有 `--tint` 与 `--accent` 变量实现背景高亮。
3. **正则剥离首段数字序号前缀**：在 [`ensureSlugs`](file:///home/antigravity/balck3py/agent-docs/lib/folders.mjs#L9-L24) 计算新 slug 前调用轻量正则函数，仅截取首个中英文分隔符之后的内容做 `slugify`，保留原始 `folder.name` 用于展示和排序。

*备选方案对比*：引入自定义 pointer drag 引擎改动面大、易破坏键盘/滚动交互，不符合 Ponytail 原则；在前端做 slug 剥离无法保证唯一性与 API 一致性，必须在后端 `lib/folders.mjs` 处理。

## Reused Existing Modules
- `public/_ui.js` (`withBusy`) — 现有防连点工具，仅设置 `btn.disabled = true`，扩展为同步维护 `aria-busy` 与可选临时文案。
- `public/_folders.js` (`edit`, `move`, `wire`, `enableDrop`) — 直接复用现有文件夹弹窗、移动弹窗与拖拽事件绑定。
- `public/_app.css` (`--tint`, `--accent`, `--surface`, `--border`, `--shadow`) — 复用现有亮/暗色自适应主题变量。
- `public/_library.css` (`.drop-target`, `.folder-item`, `#destinations button`) — 复用现有布局与选择器，修正 `:disabled:after` 误匹配问题。
- `lib/folders.mjs` (`ensureSlugs`) — 复用全局唯一性去重、保留路由词与 `aliases` 机制，仅调整 `base` 的输入文本。

## Scope & Changes

### 1. 新建/重命名文件夹按钮 Loading
- `public/_ui.js`: `withBusy(btn, fn, busyText)` 在执行期间设置 `btn.setAttribute("aria-busy", "true")`，若传入 `busyText` 则暂存并替换文案；`finally` 中恢复原状态与文案。
- `public/_app.css`: 新增 `.btn:disabled` 禁用透明度/光标样式，以及 `[aria-busy="true"]::before` 轻量 spinner 动画（兼容 `prefers-reduced-motion: reduce`）。
- `public/_folders.js` (`edit`):
  - 调用 `withBusy(el("folder-save"), ..., folder ? "Saving…" : "Creating…")`。
  - 提交期间同步禁用 `#folder-cancel` 与 `#folder-name`（`finally` 恢复），避免请求未完成时误关弹窗或改名。

### 2. 拖拽 Mini 卡片与目标文件夹高亮
- `public/_folders.js` (`wire`):
  - 在 `link.ondragstart` 生成轻量 `.drag-ghost` 卡片（文件图标 + 单行截断标题；多选拖拽时追加数量角标，如 `3 documents` 或 `+2`）。
  - 挂载到 `document.body` 屏幕外位置，调用 `event.dataTransfer.setDragImage(ghost, 20, 20)`，随后在 `requestAnimationFrame`（及 `ondragend` 兜底）移除临时节点。
- `public/_library.css`:
  - `.folder-item.drop-target` 增加 `background: var(--tint); outline: 2px solid var(--accent); outline-offset: -1px;`。
  - `#folder-path a.drop-target` 增加 `background: var(--tint); border-radius: 6px; padding: 2px 6px;`（或等距内边距避免明显抖动）及细描边，确保面包屑拖放目标同样清晰。
  - 新增 `.drag-ghost` 样式（圆角卡片、自适应 `--surface` / `--border` / `--shadow`、固定最大宽度、单行省略）。

### 3. `Move to` 选择目标文件夹 Loading
- `public/_folders.js` (`move`):
  - `choose(id, clickedBtn)` 执行期间：
    - 给 `clickedBtn` 设置 `aria-busy="true"` 并保留目标文件夹名可见（不清空文案，右侧/行尾提示 `Moving…` 或 spinner），同时禁用弹窗内所有目标按钮、`#move-search`、`#move-new`、`#move-cancel`。
    - 请求失败时在 `finally` 恢复全部按钮可交互状态，仅保留原 `id === currentId` 为禁用。
  - `#move-new` 创建文件夹后自动调用 `choose(created.id, newlyRenderedBtn)`，复用同一套 loading 反馈。
- `public/_library.css`:
  - **关键修复**：将 `#destinations button:disabled:after { content: "  ✓" }`（第 195 行）改为 `#destinations button[aria-current="true"]:after`，防止 move 请求期间被禁用的其他按钮全部误显示 `✓`。
  - 新增 `#destinations button[aria-busy="true"]` 的布局与 spinner 样式。

### 4. 文件夹名序号前缀剥离后再 Slug 化
- `lib/folders.mjs`:
  - 新增轻量正则与辅助函数 `slugSource(name)`：
    ```js
    const LEADING_ORDER_RE = /^\s*\d+\s*[.。．\-－:：]\s*(.+)$/;
    function slugSource(name) {
      const m = name.match(LEADING_ORDER_RE);
      return m?.[1]?.trim() ? m[1] : name;
    }
    ```
  - 在 `ensureSlugs` 中先对 `slugSource(folder.name)` 做 `slugify(...)`；若剥离后 `slugify` 结果为空（例如 `"01. ---"`），再回退到对完整 `folder.name` 做 `slugify`，最后回退到 `"folder"`。
  - 保留 `folder.name` 原样不变（不影响 UI 展示、`localeCompare({ numeric: true })` 排序、以及重名校验）。
  - 已有 `slug` 的旧文件夹不自动重算，避免破坏现有书签；新建或重命名（旧 slug 写入 `aliases`）时生效。

### 5. 测试覆盖
- `tests/core.test.mjs`: 在 `readable folder paths` 测试套件中补充序号前缀用例：
  - `01.xxx xxx` → `xxx-xxx`
  - `02。xxx` → `xxx`
  - `03-xxx` → `xxx`
  - `04：架构设计` / `05: API Docs` → `架构设计` / `api-docs`
  - 多符号 `06.a.b-c` 仅剥离首个符号前序号 → `a-b-c`（以 `slugify-multilang` 实际输出为准断言）
  - 边界：`01.`、`01.   `、`01.---`、`2026 Q1`、`01.API` 与 `02.API` 碰撞去重（`api-2`、`api-3`）、重命名保留旧 `aliases`。

## Explicitly Out of Scope (Ponytail Guardrail)
- 不做拖拽排序文件夹或文档（仍仅支持拖入文件夹）。
- 不做全站所有历史弹窗的文案国际化改造（沿用现有英文 UI 文案风格）。
- 不批量迁移/改写线上 `docs/_folders.json` 中已存在的旧文件夹 `slug`。
- 不修改在线文档或引入任何新的 npm 依赖。

## Key Decisions & Assumptions
- **假定数字序号不限位数（`\d+`）**：严格按需求匹配“数字序号 + 首个中英文符号（`.` `。` `．` `-` `－` `:` `：`）”。*请 Review 确认*：若未来可能创建 `2026-01-report` 这类以年份开头的文件夹，`\d+` 会把 `2026-` 剥离成 `01-report`；如需避免误伤年份，可将正则改为 `\d{1,3}`。
- **保留中英文符号覆盖**：包含英文 `.` `-` `:` 与中文/全角 `。` `．` `－` `：`，且仅锚定开头第一个分隔符。
- **UI 文案与现有界面保持一致**：按钮 loading 文案使用英文 `Creating…` / `Saving…` / `Moving…`，与现有 `Create` / `Save` / `Move to` 一致。
- **旧 `slug` 兼容**：遵循 `nested-library-folders` 决策，仅新建或重命名时重新生成 slug，旧链接继续有效。

## Verification Strategy
- 运行 `npm test`（`node --test tests/*.test.mjs`），确认新增前缀 slug 单测与原有全部测试通过。
- 启动本地 `scripts/dev-server.mjs`（或模拟慢接口延迟 1.5s），人工/无头浏览器核对：
  1. 新建/重命名文件夹点击确认后按钮出现 spinner 与 `Creating…`/`Saving…` 且不可重复点击。
  2. 列表视图与网格视图拖拽单篇/多篇文档均显示 mini 卡片预览；悬停文件夹卡片与面包屑时背景高亮清晰，移出/放下后清除。
  3. `Move to` 弹窗选中目标后仅被点击项出现 spinner，其他项禁用但不出现 `✓`；失败后可重试。
  4. 新建 `01.Test One`、`02。测试`、`03-Alpha-Beta` 验证 URL slug 符合预期且显示名保留完整前缀。
