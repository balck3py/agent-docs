# Agent Docs — AI Auto-Setup Prompts

Choose **Prompt 1 (Full Autopilot)** if you haven't deployed yet — your AI will use `gh` CLI + `vercel` CLI to set up the repo, configure Vercel env vars, deploy, and configure itself. Choose **Prompt 2** if you already have a live URL.

---

## 中文提示词 1：全自动一条龙（建库 + Vercel 部署 + 配置读写）

````markdown
请你帮我一条龙部署并配置 **Agent Docs**（https://github.com/balck3py/agent-docs），让我以后向你提需求时，你可以自动把方案、架构图、报告或原型发布成我专属的在线 HTML 页面。

### 第一步：准备仓库与密钥（能自动化的全部由你执行）
1. 先检查我本地的 `gh`（GitHub CLI）和 `vercel`（Vercel CLI 或 `npx vercel`）是否已安装并登录；如果没登录，引导我完成登录。
2. 只向我确认 2 个问题：
   - 我想给自己设什么网页登录密码作为 `OWNER_TOKEN`？（向我说明：这就是我以后在浏览器打开网页看私密文档时输入的密码，随便起一个好记的即可。）
   - 是否新建一个独立的**私有仓库**（如 `agent-docs-data`，推荐存放企业/私密文档）专门存文档数据？
3. 自动处理仓库：
   - Fork `balck3py/agent-docs` 并克隆到本地（如果本地还没有）。
   - 如果我选择独立私有文档仓库，用 `gh repo create agent-docs-data --private --add-readme` 自动建好私有仓库。
4. 发给我直达链接 **https://github.com/settings/personal-access-tokens/new**，明确告诉我只需选 2 项（Repository access 选 `Only select repositories` 并勾选对应文档仓库；Repository permissions 只把 `Contents` 设为 `Read and write`），等我把生成的 `GITHUB_TOKEN` 发给你。（说明：GitHub 禁止程序自动生成 PAT，这是唯一需要手动点一下的地方。）
5. 用本地 Node 命令自动生成一个强随机 `AI_TOKEN`（`crypto.randomBytes(24).toString('base64url')`），不需要我手敲。

### 第二步：用 Vercel CLI 自动部署上线
1. 在克隆好的 `agent-docs` 目录下，非交互式完成关联与环境变量写入：
   - `vercel link --yes`
   - `vercel env add GITHUB_TOKEN production --value "<GITHUB_TOKEN>" --sensitive --yes`
   - `vercel env add OWNER_TOKEN production --value "<OWNER_TOKEN>" --sensitive --yes`
   - `vercel env add AI_TOKEN production --value "<AI_TOKEN>" --sensitive --yes`
   - 如果使用了独立私有文档仓库，再补加 `GITHUB_REPO`（`<我的用户名>/agent-docs-data`）和 `GITHUB_DATA_BRANCH`（`main`）。
2. 执行 `vercel --prod --yes` 完成线上部署，拿到线上域名 `AGENT_DOCS_URL`。

### 第三步：持久化本地配置、写入 AI 读写规则并自检
1. 把 `AGENT_DOCS_URL` 和 `AGENT_DOCS_TOKEN`（即 `AI_TOKEN`）安全写入我的本地用户环境变量（**绝对禁止把任何密钥提交到 Git**）。
2. 把下面“长期读写规则”写入你当前工具的持久化规则文件中（`CLAUDE.md` / `AGENTS.md` / `.cursor/rules/` / 我的全局用户规则），规则中只引用 `$AGENT_DOCS_URL` 与 `$AGENT_DOCS_TOKEN`，不硬编码密钥。
3. 立即调用 `GET $AGENT_DOCS_URL/api/docs`（带 `Authorization: Bearer $AGENT_DOCS_TOKEN`）完成连通性自检，然后把线上访问地址发给我，并提醒我打开网页时输入我刚才设的 `OWNER_TOKEN` 密码即可查看。

### 长期读写规则（写入持久化配置）
今后每当我让你输出方案、设计、报告、图表或交互原型 HTML 时：
- 将需求总结为 1–10 个小写英文单词的短横线 `slug`（如 `user-account`，禁止使用 `index`）。
- 生成自包含单文件 HTML（≤ 2 MB），兼容 `<iframe sandbox="allow-scripts">` 隔离环境。
- 统一携带 `Authorization: Bearer $AGENT_DOCS_TOKEN` 调用 `$AGENT_DOCS_URL/api/docs`：
  - 新建 v1：`POST /api/docs`（`{ slug, title, note, visibility: "private", content }`）
  - 迭代新版（保持 `/<slug>.html` 不变）：需要时先 `GET /api/docs/<slug>` 回读，再 `PUT /api/docs/<slug>`（`{ content, note }`）
  - 分享 / 重置 / 收回（仅在我明确要求时）：`PATCH /api/docs/<slug>`（`{ visibility: "shared" | "private" }` 或 `{ rotateShareKey: true }`）
- 默认始终设为 `private`。发布后回复固定链接 `https://<host>/<slug>.html`、版本号 `vN`（若开启分享则一并给 `shareUrl`）。
````

## 中文提示词 2：已部署好，仅接入 AI 读写

````markdown
请帮我接入已部署好的 **Agent Docs** 在线 HTML 文档服务：
- `AGENT_DOCS_URL`：`<你的线上地址>`
- `AGENT_DOCS_TOKEN`：`<你的 AI_TOKEN>`

1. 如果上面还是占位符，请先问我拿到真实地址和 `AI_TOKEN`。
2. 将 `AGENT_DOCS_URL` 与 `AGENT_DOCS_TOKEN` 写入我的本地用户环境变量（严禁提交到任何 Git 仓库）。
3. 将以下长期读写规则写入你当前工具的持久化规则文件中（只引用 `$AGENT_DOCS_URL` 和 `$AGENT_DOCS_TOKEN`）：
   - 需求总结为 1–10 个小写英文词 kebab-case `slug`（如 `user-account`，禁用 `index`）。
   - 生成自包含 HTML（≤ 2 MB，兼容 `<iframe sandbox="allow-scripts">`）。
   - 携带 `Authorization: Bearer $AGENT_DOCS_TOKEN`：新建 v1 用 `POST /api/docs`（默认 `private`），迭代先 `GET /api/docs/<slug>` 回读再 `PUT /api/docs/<slug>` 追加 `v(N+1)`（保持 `/<slug>.html` 不变），仅在我要求时用 `PATCH /api/docs/<slug>` 分享/重置/收回。
   - 发布后返回固定链接、版本号 `vN` 与分享链（如有）。
4. 立刻请求 `GET $AGENT_DOCS_URL/api/docs` 验证连通性并汇报结果。
````

---

## English Prompt 1: Full Autopilot (Deploy + Configure Read/Write End-to-End)

````markdown
Help me deploy and configure **Agent Docs** (https://github.com/balck3py/agent-docs) end-to-end so you can publish interactive HTML proposals/diagrams to a private online workspace for me.

### Step 1: Prepare Repo & Secrets (Automate Everything Possible)
1. Check whether `gh` (GitHub CLI) and `vercel` (Vercel CLI, or `npx vercel`) are available and signed in; guide me to log in if either is not authenticated.
2. Ask me ONLY two questions:
   - What custom login password do I want for `OWNER_TOKEN`? (Explain this is simply the password I'll type in my browser to view my private docs — any memorable password works.)
   - Do I want a dedicated **Private** GitHub repo for my documents (recommended for private/enterprise content, e.g. `agent-docs-data`), or store on my fork?
3. Automate repo setup:
   - Fork `balck3py/agent-docs` (if not already cloned locally) and clone it.
   - If using a separate private data repo, run `gh repo create agent-docs-data --private --add-readme` (so `main` branch exists).
4. Give me the direct link **https://github.com/settings/personal-access-tokens/new** and tell me the exact 2 selections needed (Repository access: `Only select repositories` → the data repo name; Permissions → `Contents: Read and write`), then wait for me to paste `GITHUB_TOKEN`. *(GitHub blocks programmatic PAT creation, so this is the single manual click.)*
5. Auto-generate a strong random `AI_TOKEN` locally using Node (`crypto.randomBytes(24).toString('base64url')`).

### Step 2: Deploy to Vercel via CLI
1. Inside the cloned `agent-docs` folder, link and configure Vercel non-interactively:
   - `vercel link --yes`
   - `vercel env add GITHUB_TOKEN production --value "<GITHUB_TOKEN>" --sensitive --yes`
   - `vercel env add OWNER_TOKEN production --value "<OWNER_TOKEN>" --sensitive --yes`
   - `vercel env add AI_TOKEN production --value "<AI_TOKEN>" --sensitive --yes`
   - If using a separate private data repo, also add `GITHUB_REPO` (`<owner>/agent-docs-data`) and `GITHUB_DATA_BRANCH` (`main`).
2. Deploy with `vercel --prod --yes` and capture the live production URL (`AGENT_DOCS_URL`).

### Step 3: Persist Local Config, Agent Rules & Verify
1. Save `AGENT_DOCS_URL` and `AGENT_DOCS_TOKEN` (the `AI_TOKEN`) into my local user/shell environment (never commit any token to Git).
2. Save the **Permanent Read/Write Rules** below into my AI agent's persistent rules (`CLAUDE.md`, `AGENTS.md`, `.cursor/rules/`, or global user rules), referencing only `$AGENT_DOCS_URL` and `$AGENT_DOCS_TOKEN`.
3. Run a live smoke test: `GET $AGENT_DOCS_URL/api/docs` with `Authorization: Bearer $AGENT_DOCS_TOKEN`, and show me my live URL + remind me my browser login password is the `OWNER_TOKEN` I chose.

### Permanent Read/Write Rules (Persist for Future Sessions)
Whenever I ask for a design, proposal, report, diagram, or interactive HTML deliverable:
- Summarize the topic into a 1–10 word lowercase English kebab-case `slug` (e.g. `user-account`, never `index`).
- Produce a self-contained HTML file (`<= 2 MB`), compatible with `<iframe sandbox="allow-scripts">`.
- Call `$AGENT_DOCS_URL/api/docs` with `Authorization: Bearer $AGENT_DOCS_TOKEN`:
  - Create v1: `POST /api/docs` (`{ slug, title, note, visibility: "private", content }`)
  - Update existing doc (keeps `/<slug>.html` unchanged): read via `GET /api/docs/<slug>` if needed, then `PUT /api/docs/<slug>` (`{ content, note }`)
  - Share / rotate / revoke ONLY when I ask: `PATCH /api/docs/<slug>` (`{ visibility: "shared" | "private" }` or `{ rotateShareKey: true }`)
- Default strictly to `private`. Reply with the fixed URL (`https://<host>/<slug>.html`), version (`vN`), and `shareUrl` (only if shared).
````

## English Prompt 2: Already Deployed — Connect Your AI Only

````markdown
Configure my **Agent Docs** service so you can publish and iterate live HTML pages for me:
- `AGENT_DOCS_URL`: `<YOUR_DEPLOYED_URL>`
- `AGENT_DOCS_TOKEN`: `<YOUR_AI_TOKEN>`

1. If either field is still a placeholder, ask me for it first.
2. Save `AGENT_DOCS_URL` and `AGENT_DOCS_TOKEN` to my local user environment (never commit tokens to Git).
3. Persist these read/write rules into your agent rules (`CLAUDE.md` / `AGENTS.md` / Cursor rules / global rules) referencing `$AGENT_DOCS_URL` and `$AGENT_DOCS_TOKEN`:
   - Summarize requirements into a 1–10 word lowercase English kebab-case `slug` (e.g. `user-account`, never `index`).
   - Output self-contained HTML (`<= 2 MB`, works inside `<iframe sandbox="allow-scripts">`).
   - Use `Authorization: Bearer $AGENT_DOCS_TOKEN`: `POST /api/docs` for v1 (`visibility: "private"` by default), `GET /api/docs/<slug>` to read back, `PUT /api/docs/<slug>` to append `v(N+1)` keeping `/<slug>.html` stable, `PATCH /api/docs/<slug>` to share/rotate/revoke only when asked.
   - Return the fixed `url`, version `vN`, and `shareUrl` (if shared).
4. Test connectivity now with `GET $AGENT_DOCS_URL/api/docs` and report the result.
````
