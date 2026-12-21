# Plan: 文件夹交互反馈与序号前缀 Slug 规则优化

## Resume Snapshot
- **Current Phase**: pending_archive
- **Next Task**: 必做归档 `/go-archive`（如需要可先按需处理下方 Minor 项或做浏览器视觉验收）
- **Files Modified**:
  - `lib/folders.mjs`
  - `tests/core.test.mjs`
  - `public/_ui.js`
  - `public/_app.css`
  - `public/_library.css`
  - `public/_folders.js`
- **Key Facts & Pointers**:
  - `lib/folders.mjs:7-26` — `LEADING_ORDER_RE = /^\s*\d+\s*[.。．\-－:：]\s*(.+)$/` + `slugSource()` + empty fallback to full name then `"folder"`
  - `public/_ui.js:46-61` — `withBusy(btn, fn, busyText)` sets `aria-busy="true"` + optional temporary label and restores in `finally`
  - `public/_app.css:172-192,525-528` — `.btn:disabled`, `.btn[aria-busy="true"]::before`, `@keyframes spin` + `prefers-reduced-motion`
  - `public/_library.css:141,167-168,197-206,226-241` — `.folder-item.drop-target` & `#folder-path a.drop-target` `--tint` background highlight, fixed `#destinations button[aria-current="true"]:after`, `#destinations button[aria-busy="true"]:after` spinner, `.drag-ghost` mini card
  - `public/_folders.js:13-21,77,179-196,240-306,357-379` — `folder-save` `Creating…`/`Saving…` + locked fields/cancel, `moveDialog` `setBusy` + `aria-busy` + `move-new` button handoff, `ondragstart` `.drag-ghost` mini card with `setDragImage`
  - Verification: `node --check public/_folders.js && npm test` → **47/47 pass, 8/8 suites, 0 fail**; independent `/go-review` → **APPROVED** (0 Critical, 0 Important, 4 Minor — all 4 fixed)
- **Rejected Options**:
  - 自定义 pointer drag 引擎 — 改动大且易破坏滚动/键盘交互，违背 Ponytail 原则
  - 前端剥离文件夹前缀 — 无法保证全局 slug 唯一性与 API 一致性
- **Dead Ends**:
  - 首次运行 `node --test` 缺少 `node_modules`（`slugify-multilang`）→ 已通过 `npm ci` 安装解决（未修改 lockfile）
- **Rulings & Open Loops**:
  - 正则数字位数按设计保持 `\d+`（用户已确认"可以，改造吧"）
  - 4 个 Review Minor 项均已修复：1) 面包屑 `/` 改为独立 `aria-hidden` `<span>` 并统一 `<a>` 内边距（`_folders.js` + `_library.css`）；2) `setBusy(false)` 改为 `if (moveDialog.open) draw();`（`_folders.js`）；3) 移除 `requestAnimationFrame(clearDragGhost)` 避免跨浏览器位图捕获竞态，保留 `ondragend`/`ondragstart`/`reset()` 清理（`_folders.js`）；4) `.btn:hover` 收窄为 `.btn:not(:disabled):hover`（`_app.css`）
  - 尚未进行真实浏览器（慢接口延迟 1.5s）手工/跨浏览器视觉验收；下一步执行 `/go-archive` 归档

## Tasks
- [x] **T1** (`parallel-group: A`): 后端文件夹名序号前缀剥离与单测
  - **Files**: `lib/folders.mjs`, `tests/core.test.mjs`
  - **Scope**: 在 `ensureSlugs` 引入 `LEADING_ORDER_RE` 剥离首个数字序号+中英文分隔符前缀（失败/空结果回退原名），补充正常、多符号、边界与碰撞去重单测。
  - **Verify**: `node --test tests/core.test.mjs`（25/25 pass）
- [x] **T2** (`parallel-group: A`): 统一按钮/列表项 Loading 样式与 `withBusy` 扩展
  - **Files**: `public/_ui.js`, `public/_app.css`, `public/_library.css`
  - **Scope**: 扩展 `withBusy` 支持 `aria-busy` 与可选临时文案；添加 spinner 样式（含 `prefers-reduced-motion`）与 `.btn:disabled` 样式；修复 `#destinations button:disabled:after` 为 `[aria-current="true"]:after`；更新 `.drop-target` 背景高亮与 `.drag-ghost` mini 卡片样式。
  - **Verify**: `node --check public/_ui.js`（exit 0）
- [x] **T3** (`depends: T2`): 文件夹新建/重命名、`Move to` Loading 及拖拽 Mini 卡片接入
  - **Files**: `public/_folders.js`
  - **Scope**: `edit()` 传入 `Creating…`/`Saving…` 并锁定输入框与取消按钮；`move()` 的 `choose(id, btn)` 增加目标按钮 `aria-busy` 与全弹窗禁用态（含 `#move-new` 自动选择链路）；`wire()` 在 `ondragstart` 生成并挂载 `.drag-ghost` 调用 `setDragImage`，在 `requestAnimationFrame`/`ondragend` 清理。
  - **Verify**: `node --check public/_folders.js`（exit 0）
- [x] **T4** (`depends: T1, T3`): 全量测试与端到端交互核验
  - **Files**: none
  - **Scope**: 运行 `npm test` 验证所有后端与 e2e 测试通过（47/47 pass）。
  - **Verify**: `npm test`（47/47 pass, 8/8 suites, 0 fail）
