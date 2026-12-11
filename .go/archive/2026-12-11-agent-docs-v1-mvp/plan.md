# 执行计划：Agent Docs（v1 MVP）

## Resume Snapshot
- **Current Phase**: pending_archive
- **Next Task**: Run `/go-archive` (mandatory final step)
- **Files Modified**: `package.json`, `vercel.json`, `.gitignore`, `.env.example`, `README.md`, `README.zh-CN.md`, `lib/auth.mjs`, `lib/http.mjs`, `lib/github-store.mjs`, `lib/doc-service.mjs`, `lib/runtime.mjs`, `api/auth.mjs`, `api/docs.mjs`, `api/docs/[id].mjs`, `api/docs/[id]/v/[num].mjs`, `scripts/dev-server.mjs`, `public/index.html`, `public/_viewer.html`, `public/_app.js`, `public/_app.css`, `cli/agent-docs.mjs`, `cli/AGENT_PROMPT.md`, `tests/core.test.mjs`, `tests/e2e.test.mjs`
- **Key Facts & Pointers**:
  - Approved design: `C:\github\agent-docs\.go\active\agent-docs-v1-mvp\design.md`
  - Repo layout: single private GitHub repo (`main` app code + `data` orphan branch for `docs/<slug>/meta.json` & `vN.html`)
  - URL contract: `/<slug>.html` (1–10 lowercase English kebab-case words, reserved `index`), `?v=N` version view, `?s=<shareKey>` revocable share
  - Verification: `cd C:\github\agent-docs; npm test` → 11/11 passing (0 failures, 5 suites), frontend 7.4 KB gzip
  - Code review: Independent reviewer caught 3 Critical (Vercel `data` branch build trigger, GitHub `422` on existing path without `sha`, Vercel pre-rewrite CSP matching) + 8 Important issues; all fixed and re-verified
- **Rejected Options**:
  - Public GitHub Pages repo — rejected because enterprise internal content cannot live in a public repo
  - Vercel full static rebuild per doc write — rejected due to 15–40s build lag and lack of per-doc auth
  - Random opaque doc IDs in URL — replaced by AI-summarized semantic slug (`/<slug>.html`) while preserving server-side auth + 128-bit `?s=<shareKey>`
- **Dead Ends**: none yet
- **Rulings & Open Loops**:
  - Ruling: Include a tiny zero-dep local `scripts/dev-server.mjs` (using Node `node:http` + optional local store) so local preview and automated E2E tests run without installing `vercel` CLI or hitting a live GitHub repo.

## Tasks
- [x] **T1** (`parallel-group: A`): 初始化项目骨架与 Vercel 路由配置
  - **Files**: `package.json`, `vercel.json`, `.gitignore`, `.env.example`, `README.md`
  - **Scope**: 配置零生产依赖 ESM `package.json`（`test` / `dev` 脚本）；配置 `vercel.json`（`/:slug.html` 重写至 `/_viewer.html`、全局安全与 `X-Robots-Tag: noindex, nofollow` 响应头、仅 `main` 分支触发构建）；创建 `.gitignore`、占位环境变量模板 `.env.example` 与简明 `README.md`（含 `data` 孤立分支初始化与 Vercel 配置步骤）。
  - **Verify**: `node -e "import('node:fs').then(fs => { JSON.parse(fs.readFileSync('package.json','utf8')); JSON.parse(fs.readFileSync('vercel.json','utf8')); })"`

- [x] **T2** (`parallel-group: A`): 实现鉴权、HTTP 工具与 GitHub 存储适配器
  - **Files**: `lib/auth.mjs`, `lib/http.mjs`, `lib/github-store.mjs`
  - **Scope**: `lib/auth.mjs` 实现 `timingSafeEqual` Token/shareKey 校验、HMAC-SHA256 `HttpOnly; Secure; SameSite=Lax` Cookie 签发/验签与 128-bit `shareKey` 生成；`lib/http.mjs` 实现统一 JSON/HTML 响应、安全响应头与 2 MB 请求体上限守卫；`lib/github-store.mjs` 基于原生 `fetch` 实现私有仓库 `data` 分支读写（带 SHA 乐观锁、原始文本读取、删除与 `409` 冲突重试最多 2 次）。
  - **Verify**: `node --check lib/auth.mjs lib/http.mjs lib/github-store.mjs`

- [x] **T3** (`depends: T2`): 实现核心文档服务（语义化 Slug、多版本快照与权限控制）
  - **Files**: `lib/doc-service.mjs`
  - **Scope**: 实现可注入存储适配器的 `createDocService(store, config)`：校验 1–10 词语义化 `slug`（正则 `^[a-z0-9]+(-[a-z0-9]+){0,9}$`、≤ 80 字符、禁用 `index`、英文 `title` 自动派生兜底/纯中文缺 `slug` 返回 `400`）；实现创建 v1（重名返回 `409`）、追加 `v(N+1)`（严格按 `vN.html` → `meta.json` → `_index.json` 顺序写入）、读取列表/元数据/快照、切换 `private`/`shared` 与重置 `shareKey`、删除索引；未授权访问统一返回 `404`。
  - **Verify**: `node --check lib/doc-service.mjs`

- [x] **T4** (`depends: T1, T3`, `parallel-group: B`): 实现 Vercel Serverless API 路由与本地调试服务器
  - **Files**: `api/auth.mjs`, `api/docs.mjs`, `api/docs/[id].mjs`, `api/docs/[id]/v/[num].mjs`, `scripts/dev-server.mjs`
  - **Scope**: 暴露 `POST/DELETE /api/auth`、`GET/POST /api/docs`、`GET/PUT/PATCH/DELETE /api/docs/:id`、`GET /api/docs/:id/v/:num`（`meta` 返回 `Cache-Control: no-store`，不可变版本快照返回 `Cache-Control: private, max-age=31536000, immutable`）；实现零依赖本地服务器 `scripts/dev-server.mjs`（支持本地文件存储与真实 GitHub 存储切换，复用相同 API handler 与 `/:slug.html` 重写规则）。
  - **Verify**: `node --check api/auth.mjs api/docs.mjs api/docs/[id].mjs api/docs/[id]/v/[num].mjs scripts/dev-server.mjs`

- [x] **T5** (`depends: T1, T3`, `parallel-group: B`): 实现零框架前端控制台与沙箱文档浏览器
  - **Files**: `public/index.html`, `public/_viewer.html`, `public/_app.js`, `public/_app.css`
  - **Scope**: 纯原生 HTML/CSS/JS（< 15 KB gzip）：`index.html` 实现管理员 Token 登录、文档列表与前端即时筛选、复制固定/分享链接、切换私密/分享与重置链接、删除；`_viewer.html` 解析 `/<slug>.html` 与 `?v=`/`?s=`，通过 `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer">` + `srcdoc` 隔离渲染，并在左上角提供轻量化可折叠版本切换胶囊（版本号 + 时间 + 摘要，前端内存缓存实现历史版本瞬切）及管理员快捷操作。
  - **Verify**: `node --check public/_app.js`

- [x] **T6** (`depends: T4`, `parallel-group: C`): 实现零依赖 AI CLI 工具与 Agent 集成提示模板
  - **Files**: `cli/agent-docs.mjs`, `cli/AGENT_PROMPT.md`
  - **Scope**: 实现零依赖 Node CLI（读取 `AGENT_DOCS_URL` 与 `AGENT_DOCS_TOKEN`），支持 `push`（新建或 `--update` 追加版本）、`pull`（读取指定或最新版本）、`list`、`share`（开启/重置/撤销）、`delete`，统一输出 AI 易解析的紧凑 JSON 与固定 URL；编写简短 `cli/AGENT_PROMPT.md` 说明如何在任意 AI Agent 中调用。
  - **Verify**: `node --check cli/agent-docs.mjs && node cli/agent-docs.mjs --help`

- [x] **T7** (`depends: T4, T5, T6`): 编写自动化契约单测与本地端到端冒烟测试
  - **Files**: `tests/core.test.mjs`, `tests/e2e.test.mjs`
  - **Scope**: 使用 Node 原生 `node:test` 覆盖公共边界契约：鉴权与 Cookie 篡改/过期拦截、语义化 `slug` 校验与重名 `409`、写入顺序（先快照后 `meta.json`）、`_index.json` 409 重试、未授权与撤销分享返回 `404`、2 MB 体积限制；以及启动本地 `dev-server` + 调用 `cli/agent-docs.mjs` 完整验证 v1/v2 推送、刷新即见新版、版本回读、不可变缓存头与沙箱属性。
  - **Verify**: `node --test tests/*.test.mjs`
