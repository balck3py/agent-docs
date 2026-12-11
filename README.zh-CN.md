# Agent Docs

[English](./README.md) | [中文](./README.zh-CN.md)

**面向任意 AI Agent 的轻量级、企业安全在线 HTML 文档托管平台** —— 基于单个 **GitHub 私有仓库** + **Vercel** 极简 Serverless 代理，零第三方运行时依赖。

## 项目目的

在使用 Claude 等工具时，让 AI 设计一个架构方案、流程图或交互原型，它可以直接生成一个在线 HTML 页面供浏览，并支持“仅自己看”或“生成链接分享给别人”；但绝大多数其他 AI 工具只能输出本地文件，缺少统一、安全、可迭代的在线预览能力。

Agent Docs 就是为了给**任意 AI 工具**（Claude Code、Codex、Cursor、Antigravity、Windsurf 或自研 Agent）补齐这一能力，同时兼顾企业内部安全与极致性能：

- **企业级私有安全（零公开仓库）**：所有文档均存档在你的 **GitHub 私有仓库** 独立 `data` 分支中；GitHub PAT 仅存放在 Vercel 服务端环境变量里，绝不下发至浏览器。
- **改完即看、URL 永不变**：AI 将需求总结为 **1–10 个英文词的语义化地址**（如 `/user-account.html`）。AI 更新文档只写 `data` 分支、**不触发 Vercel 重建**，刷新同一页面 **< 1 秒**即见最新版。
- **左上角多版本瞬切**：每次更新保存独立不可变快照（`v1.html`、`v2.html`...）并附带 `immutable` 缓存头；点击页面左上角悬浮胶囊可随时瞬切查看任意历史版本及变更摘要。
- **默认全私密 + 可随时撤销分享**：未授权访问私密文档统一返回 `404`（不暴露文档是否存在）；开启分享后生成 `/<slug>.html?s=<shareKey>`，随时可一键收回或重置链接，旧链接立即失效。
- **极简高性能与沙箱隔离**：零第三方运行时依赖，纯原生前端总计仅 **~7.4 KB gzip**；所有 HTML 严格在无 `allow-same-origin` 的 `<iframe sandbox="allow-scripts">` 中运行，杜绝页面脚本窃取管理登录态。
- **预留 Markdown 扩展**：数据结构已内置 `format` 字段（v1 固定 `"html"`），后续扩展自动渲染 `.md` 无需迁移任何历史数据。

## 架构一览

```text
AI Agent (携带 AI_TOKEN) ──▶ Vercel 极简 API (/api/docs) ──▶ GitHub 私有仓库 (`data` 分支)
                                                              └── docs/<slug>/
浏览器访问 (/<slug>.html) ──▶ Vercel 服务端鉴权 & 代理             ├── meta.json
                              └── 沙箱 iframe + 左上角版本胶囊     ├── v1.html
                                                                  └── v2.html (不可变快照)
```

---

## 最便捷部署方式（3 分钟上线）

### 第 1 步：推送为 GitHub 私有仓库，并初始化 `data` 孤立分支

在 GitHub 新建一个 **Private（私有）** 仓库，推送 `main` 分支后，执行以下一次性命令创建专门存放文档数据的 `data` 孤立分支（内含禁止 Vercel 构建的 `vercel.json`）：

```bash
git checkout --orphan data
git rm -rf .
mkdir -p docs
printf '{"docs":[]}\n' > docs/_index.json
printf '{"git":{"deploymentEnabled":false}}\n' > vercel.json
git add docs/_index.json vercel.json
git commit -m "chore: initialize data branch"
git push -u origin data
git checkout main
```

### 第 2 步：准备 Token 与密钥

1. **创建最小权限 GitHub Fine-Grained PAT（`GITHUB_TOKEN`）**：
   - 打开 GitHub：**Settings → Developer settings → Personal access tokens → Fine-grained tokens**。
   - **Repository access** 选择 **Only select repositories**，仅勾选这一个私有 `agent-docs` 仓库。
   - **Repository permissions** 仅开启 **Contents: Read and write**，其他权限全部保持关闭。
2. **一条命令随机生成 3 个服务密钥**：

```bash
node -e "const c=require('crypto'); console.log('AI_TOKEN=' + c.randomBytes(24).toString('base64url')); console.log('OWNER_TOKEN=' + c.randomBytes(18).toString('base64url')); console.log('SESSION_SECRET=' + c.randomBytes(32).toString('hex'));"
```

### 第 3 步：在 Vercel 一键导入部署

1. 打开 Vercel，点击 **Add New → Project**，导入刚才的私有 `agent-docs` 仓库（Production Branch 保持 `main`）。
2. 在 **Environment Variables** 中填入以下 **6 个服务端环境变量**：

| 变量名 | 说明 / 示例 |
| :--- | :--- |
| `GITHUB_TOKEN` | 仅授权该单个私有仓库 `Contents: Read & Write` 的 Fine-Grained PAT |
| `GITHUB_REPO` | 仓库名，格式 `你的用户名或组织名/agent-docs` |
| `GITHUB_DATA_BRANCH` | `data` |
| `AI_TOKEN` | 供 AI 读写文档使用的 Bearer Token |
| `OWNER_TOKEN` | 你在浏览器解锁控制台与私密文档用的管理口令 |
| `SESSION_SECRET` | 32 字节随机十六进制密钥，用于签发 `HttpOnly` 登录 Cookie |

3. *（推荐双保险）* 在 Vercel **Project Settings → Git → Ignored Build Step** 中填入：
   ```bash
   if [ "$VERCEL_GIT_COMMIT_REF" = "main" ]; then exit 1; else exit 0; fi
   ```
   *（Vercel 约定 `exit 1` 执行构建、`exit 0` 跳过构建，确保仅 `main` 分支触发部署，写 `data` 分支完全不耗构建额度。）*
4. 点击 **Deploy**，等待几十秒即可上线！

> **企业合规提示**：Vercel 免费 Hobby 版条款仅限个人非商业使用；若用于企业正式生产环境，建议使用 Vercel Pro，或直接把同一套零依赖 Node 服务部署到公司内网（可参考 `scripts/dev-server.mjs`）。

---

## 使用方式

### 1. 网页端（人机交互）
- **管理控制台（`/`）**：输入一次 `OWNER_TOKEN` 即可解锁（签发 `HttpOnly` 会话 Cookie），支持按标题/Slug 即时筛选、一键切换 `Private / Shared`、复制或重置分享链接、删除文档。
- **文档浏览页（`/<slug>.html`）**：
  - 每次刷新 `/<slug>.html` 自动实时拉取最新版本（< 1 秒）。
  - 点击页面**左上角悬浮版本胶囊**，可查看全部历史版本的时间与变更摘要，并 0ms 瞬切回任意旧版。
  - 点击“Share”获得带密钥的分享链接 `/<slug>.html?s=<shareKey>`；后续 AI 继续迭代 `v2`/`v3` 时分享链接保持不变，点击“Make Private”或“Rotate Link”可立即让旧链接失效。

### 2. 本地零配置试跑与测试

```bash
# 运行完整单元测试 + 端到端测试（零外部依赖）
npm test

# 启动本地调试服务（数据存在 .local-data/，无需先配 GitHub）
OWNER_TOKEN=dev-owner AI_TOKEN=dev-ai SESSION_SECRET=dev-secret-change-me npm run dev
```

### 3. CLI 与 REST API（AI 读写）

配置环境变量：

```bash
export AGENT_DOCS_URL="https://你的域名.vercel.app"
export AGENT_DOCS_TOKEN="<你的 AI_TOKEN>"
```

**零依赖 CLI**（`cli/agent-docs.mjs`）：

```bash
# 新建 v1（语义化英文短横线 slug，1-10 个词）
node cli/agent-docs.mjs push ./proposal.html --slug user-account --title "用户登录方案" --note "初稿"

# 追加 v2（URL 仍为 /user-account.html，刷新即见最新版）
node cli/agent-docs.mjs push ./proposal-v2.html --slug user-account --update --note "补充 OAuth 时序图"

# 回读最新或指定历史版本源码
node cli/agent-docs.mjs pull user-account --raw
node cli/agent-docs.mjs pull user-account --v 1 --raw

# 列表、开启分享、重置分享链、收回分享、删除
node cli/agent-docs.mjs list
node cli/agent-docs.mjs share user-account
node cli/agent-docs.mjs share user-account --rotate
node cli/agent-docs.mjs share user-account --revoke
node cli/agent-docs.mjs delete user-account
```

**REST API 速查**（写操作与列表接口均需请求头 `Authorization: Bearer <AI_TOKEN>`）：

| 方法与路径 | 作用 |
| :--- | :--- |
| `POST /api/docs` | 新建 `v1`（`{ slug, title, content, note?, visibility? }`）→ 返回 `{ id, version, url, shareUrl }` |
| `PUT /api/docs/:slug` | 追加 `v(N+1)`（`{ content, title?, note? }`）→ 保持 `/<slug>.html` 不变 |
| `GET /api/docs` | 列出所有文档摘要 |
| `GET /api/docs/:slug[?v=N]` | 读取元数据 + 指定/最新版 HTML 正文（加 `?meta=1` 仅返回元数据） |
| `PATCH /api/docs/:slug` | 切换 `visibility`（`"private"`/`"shared"`）、`{ rotateShareKey: true }` 或修改 `title` |
| `DELETE /api/docs/:slug` | 从活跃索引移除（私有仓库 Git 提交历史仍保留审计记录） |

---

## 一键复制给 AI 的自动配置提示词

把下方提示词中的 `<你的部署地址>` 和 `<你的 AI_TOKEN>` 替换掉（或者直接留空，让 AI 主动向你询问），整段复制发送给 **Claude Code、Cursor、Codex、Antigravity** 或任意支持命令行/网络的 AI 助手，它会自动完成本地环境配置、持久规则写入以及读写连通性测试。

*（此提示词也独立保存在 [cli/AGENT_PROMPT.md](./cli/AGENT_PROMPT.md)。）*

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
