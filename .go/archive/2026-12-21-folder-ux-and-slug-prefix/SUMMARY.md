# Archive Summary: 文件夹交互反馈与序号前缀 Slug 规则优化

- **Topic**: `folder-ux-and-slug-prefix` | **Date**: `2026-12-21` | **Review**: `passed`
- **Supersedes / Builds On**: `nested-library-folders`

## Background
在 `nested-library-folders` 基础上，Library 中仍存在 4 个高频体验问题：新建/重命名文件夹提交时缺乏明显 loading 反馈；拖拽文档进文件夹缺少 mini 卡片预览且目标文件夹高亮不明显；`Move to` 选择目标后无进行中状态（且禁用样式会让所有按钮误显 `✓`）；以及以 `01.xxx`、`02。xxx`、`03-xxx`、`04：xxx` 等排序序号前缀命名的文件夹会把前缀一并编入 URL slug。

## Approach
采用最小增量方案，无新增依赖，复用现有模块与主题变量：
- 扩展 `public/_ui.js` 的 `withBusy(btn, fn, busyText)`，统一通过 `aria-busy="true"` 与可选临时文案提供 loading 反馈；在 `public/_app.css` 增加 `.btn:disabled`、`.btn[aria-busy="true"]::before` 旋转 spinner 与 `@keyframes spin`（支持 `prefers-reduced-motion`），并收窄 `.btn:not(:disabled):hover`。
- 继续使用原生 HTML5 Drag & Drop，在 `public/_folders.js` `ondragstart` 生成一次性 `.drag-ghost` 小卡片（图标 + 截断标题 + 多选数量）调用 `setDragImage`，在 `ondragend`/`ondragstart`/`reset()` 清理；在 `public/_library.css` 将 `.drop-target` 升级为 `--tint` 背景高亮 + `--accent` 描边，并将面包屑 `/` 分隔符拆为独立 `aria-hidden` `<span>`。
- 在 `Move to` 弹窗中为点击项（含 `#move-new` 创建后自动移动链路）设置 `aria-busy` spinner 并锁定控件与 `Escape`，将 `#destinations button:disabled:after` 改为 `[aria-current="true"]:after`，并在 `finally` 中仅当 `moveDialog.open` 时调用 `draw()`。
- 在 `lib/folders.mjs` `ensureSlugs` 引入 `LEADING_ORDER_RE = /^\s*\d+\s*[.。．\-－:：]\s*(.+)$/` 与 `slugSource()`，仅对首个分隔符后的文本做 `slugify`（为空则回退完整原名，再回退 `"folder"`）；完整显示名、既有 `slug` 与重命名 `aliases` 均保持不变。

## Conclusion
- 已修改 `lib/folders.mjs`、`public/_ui.js`、`public/_app.css`、`public/_library.css`、`public/_folders.js`、`tests/core.test.mjs`。
- 独立 `/go-review` 结论：`APPROVED`（0 Critical、0 Important、4 Minor，4 项 Minor 已全部修复）。
- 自动化验证：`node --check public/_folders.js && npm test` **47/47 通过（8/8 suites，0 失败）**。
- 待办/说明：尚未在真机浏览器（含 Safari/Firefox）做 1.5s 慢接口视觉验收；`shortcut: \d+ 匹配任意位数排序前缀（如需避开 2026-01-report 年份前缀，后续可收紧为 \d{1,3}）`。
