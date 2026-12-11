# Agent Docs — Copy-Paste AI Auto-Setup Prompt

Copy either the **Chinese** or **English** prompt below, fill in your deployment URL and `AI_TOKEN` (or leave them blank so the AI asks you), and send it to Claude Code, Cursor, Codex, Antigravity, or any other AI agent.

---

## 中文提示词（复制发给 AI）

````markdown
请你帮我自动配置并接入我的 **Agent Docs** 在线 HTML 文档服务，以后每当我让你输出方案设计、架构图、交互原型或报告时，你都可以自动发布成在线可浏览的 HTML 页面并支持多版本迭代。

### 我的服务配置
- `AGENT_DOCS_URL`：`<你的部署地址>`（例如 `https://your-app.vercel.app`）
- `AGENT_DOCS_TOKEN`：`<你的 AI_TOKEN>`

### 第一阶段：立即执行一次性自动配置
1. 如果上面两个字段还是占位符，请先向我询问真实的部署地址与 `AI_TOKEN`。
2. 帮我把 `AGENT_DOCS_URL` 和 `AGENT_DOCS_TOKEN` 安全写入我的本地用户环境变量（如 Windows 用户环境变量、`~/.zshrc`、`~/.bashrc` 或被 `.gitignore` 忽略的本地 `.env`）。**安全红线：绝对禁止把真实 Token 写入任何 Git 仓库追踪的代码、配置或文档中。**
3. 把下面“第二阶段：长期读写规范”自动写入你当前工具的持久化规则/指令文件中（例如 `CLAUDE.md`、`AGENTS.md`、`.cursor/rules/` 或我的全局用户规则/Skill），规则文件中只引用 `$AGENT_DOCS_URL` 和 `$AGENT_DOCS_TOKEN`，不要硬编码真实密钥。
4. 立即执行一次只读连通性自检：带着请求头 `Authorization: Bearer $AGENT_DOCS_TOKEN` 请求 `GET $AGENT_DOCS_URL/api/docs`，向我汇报是否鉴权成功以及当前已有几篇文档。

### 第二阶段：长期读写规范（写入持久化规则）
今后每当我让你输出方案、设计文档、架构图表、报告或交互式 HTML 预览时，按以下流程执行：
1. **语义化 URL（slug）**：将需求总结为 **1–10 个小写英文单词的短横线格式**（正则 `^[a-z0-9]+(-[a-z0-9]+){0,9}$`，最长 80 字符，禁止使用 `index`），例如用户登录方案用 `user-account` 或 `oauth-login-flow`。
2. **生成单文件 HTML**：产出结构清晰、响应式、自包含的单个 HTML 文件（≤ 2 MB，样式/脚本内联或引用可靠 CDN）。注意页面运行在 `<iframe sandbox="allow-scripts">` 隔离沙箱内，不可依赖父页面 Cookie 或同源存储。
3. **读写接口规范**（所有请求携带 `Authorization: Bearer $AGENT_DOCS_TOKEN` 与 `Content-Type: application/json`）：
   - **查看已有文档列表**：`GET $AGENT_DOCS_URL/api/docs`
   - **首次发布（创建 v1）**：`POST $AGENT_DOCS_URL/api/docs`，Body 为 `{ "slug": "<slug>", "title": "<标题>", "note": "<版本说明>", "visibility": "private", "content": "<完整 HTML>" }`
   - **修改/迭代已有文档**（保持 `/<slug>.html` 链接不变，自动追加 `v2`、`v3`...）：
     1) 如需基于旧版修改，先回读：`GET $AGENT_DOCS_URL/api/docs/<slug>`（可带 `?v=<版本号>`）
     2) 发布新版：`PUT $AGENT_DOCS_URL/api/docs/<slug>`，Body 为 `{ "content": "<新版 HTML>", "note": "<本次改动说明>" }`
   - **分享 / 重置 / 收回链接**（仅在我明确要求时执行）：
     `PATCH $AGENT_DOCS_URL/api/docs/<slug>`，传 `{ "visibility": "shared" }`、`{ "rotateShareKey": true }` 或 `{ "visibility": "private" }`。
   - *（若当前环境存在 `cli/agent-docs.mjs`，也可等效使用 `node cli/agent-docs.mjs push/pull/list/share`。）*
4. **安全与回复要求**：
   - 默认始终设为 `visibility: "private"`，除非我明确要求生成分享链接。
   - 若新建时返回 `409 Conflict`，不要盲目覆盖，应先确认是改用 `PUT` 追加新版本还是换一个更具体的 `slug`。
   - 每次发布或更新完成后，在回复中直接给出固定访问链接 `https://<host>/<slug>.html`、当前版本号（`vN`）；如已开启分享，一并附上 `shareUrl`。
````

---

## English Prompt (Copy & Send to Your AI)

````markdown
You are going to configure and use my **Agent Docs** service so that whenever I ask you to design a proposal, architecture, report, interactive diagram, or prototype, you can publish it as a live online HTML page with version history.

### My Service Config
- `AGENT_DOCS_URL`: `<YOUR_AGENT_DOCS_URL>` (e.g. `https://your-app.vercel.app`)
- `AGENT_DOCS_TOKEN`: `<YOUR_AI_TOKEN>`

### Part 1: One-Time Auto-Setup (Run Now)
1. If either value above is still a placeholder, ask me for the real URL and `AI_TOKEN` first.
2. Persist `AGENT_DOCS_URL` and `AGENT_DOCS_TOKEN` into my local user/shell environment (e.g. `~/.bashrc`, `~/.zshrc`, Windows User Env, or a gitignored local `.env`). **Security rule: NEVER commit tokens to any Git repository, source code, or public markdown file.**
3. Save the **Part 2 Operating Rules** below into my AI agent's persistent instructions/rules/skill for this tool (e.g. `CLAUDE.md`, `AGENTS.md`, `.cursor/rules/`, or my global user rules) — **without** embedding the raw token value in any Git-tracked rule file (reference `$AGENT_DOCS_URL` and `$AGENT_DOCS_TOKEN` instead).
4. Run a read-only connectivity check right now:
   `GET $AGENT_DOCS_URL/api/docs` with header `Authorization: Bearer $AGENT_DOCS_TOKEN`.
   Report whether authentication succeeded and how many existing documents are stored.

### Part 2: Permanent Read/Write Rules (Persist for Future Sessions)
Whenever I ask you to output a design, proposal, report, diagram, or interactive HTML deliverable:
1. **Semantic Slug**: Summarize the requirement into a lowercase English kebab-case `slug` of **1–10 words** (`^[a-z0-9]+(-[a-z0-9]+){0,9}$`, max 80 chars, never `index`), e.g. `user-account`, `oauth-login-flow`.
2. **Self-Contained HTML**: Produce a clean, responsive, single-file HTML document (`<= 2 MB`, inline CSS/JS or safe CDN assets). Remember it renders inside `<iframe sandbox="allow-scripts">` (no parent cookies/storage access).
3. **API Operations** (always send `Authorization: Bearer $AGENT_DOCS_TOKEN` and `Content-Type: application/json`):
   - **List existing docs**: `GET $AGENT_DOCS_URL/api/docs`
   - **Create v1**: `POST $AGENT_DOCS_URL/api/docs` with `{ "slug": "<slug>", "title": "<Title>", "note": "<Short summary>", "visibility": "private", "content": "<full HTML>" }`
   - **Iterate / Update existing doc** (keeps `/<slug>.html` unchanged and appends `v(N+1)`):
     1) Read current HTML first if needed: `GET $AGENT_DOCS_URL/api/docs/<slug>` (optional `?v=<num>`)
     2) Publish new version: `PUT $AGENT_DOCS_URL/api/docs/<slug>` with `{ "content": "<updated HTML>", "note": "<What changed>" }`
   - **Share / Rotate / Revoke** (ONLY when I explicitly ask):
     `PATCH $AGENT_DOCS_URL/api/docs/<slug>` with `{ "visibility": "shared" }`, `{ "rotateShareKey": true }`, or `{ "visibility": "private" }`.
   - *(If `cli/agent-docs.mjs` is available locally, you may equivalently use `node cli/agent-docs.mjs push/pull/list/share`.)*
4. **Safety & Output**:
   - Always default to `visibility: "private"` unless I explicitly ask to share.
   - If `POST` returns `409 Conflict`, do not overwrite blindly — check whether to append a new version via `PUT` or pick a more specific slug.
   - After publishing, reply with the fixed `url` (`https://<host>/<slug>.html`), version number (`vN`), and `shareUrl` (only if shared).
````
