# Agent Docs — AI Prompts

Two separate prompts covering **(1) one-time deployment** and **(2) ongoing document maintenance**.

---

## 中文提示词

### 1. 部署提示词（一次性：由 AI 完成建库与 Vercel 上线）

```text
使用 `gh` 和 `vercel` CLI 帮我将 https://github.com/balck3py/agent-docs 部署到 Vercel：
1. Fork/克隆代码仓库，并新建一个独立的私有 GitHub 仓库 `agent-docs-data`（`main` 分支）用于存储文档数据。
2. 向我询问网页登录密码（`OWNER_TOKEN`），并提供链接 https://github.com/settings/personal-access-tokens/new 引导我创建仅授权 `agent-docs-data` 仓库 `Contents: Read and write` 权限的 Fine-Grained PAT（`GITHUB_TOKEN`）。
3. 自动生成随机 `AI_TOKEN`，通过 Vercel CLI 配置生产环境变量 `GITHUB_TOKEN`、`OWNER_TOKEN`、`AI_TOKEN`、`GITHUB_REPO`、`GITHUB_DATA_BRANCH=main`，执行生产部署并返回线上地址与 `AI_TOKEN`。
```

### 2. 日常使用提示词（长期：由 AI 负责发布与更新文档）

```text
接入我的 Agent Docs 文档服务，将配置写入本地环境变量与你的持久化规则（禁止将任何密钥提交到 Git）：
- AGENT_DOCS_URL: <你的线上地址>
- AGENT_DOCS_TOKEN: <你的 AI_TOKEN>

先请求 `GET $AGENT_DOCS_URL/api/docs`（`Authorization: Bearer $AGENT_DOCS_TOKEN`）验证连通性。
后续输出 HTML 方案、图表或原型时遵循以下规范：
1. 将主题归纳为 1-10 个小写英文词短横线 `slug`（不可为 `index`）。
2. 新建文档调用 `POST /api/docs`，传入 `{ slug, title, note, visibility: "private", content }`（单文件自包含 HTML <= 2 MB，适配 `<iframe sandbox="allow-scripts">`）。
3. 更新已有文档先 `GET /api/docs/<slug>` 回读，再 `PUT /api/docs/<slug>`（`{ content, note }`）追加版本，保持 `/<slug>.html` 不变。
4. 仅在明确要求分享/收回时调用 `PATCH /api/docs/<slug>`（`{ visibility: "shared" | "private" }` 或 `{ rotateShareKey: true }`）。每次发布后返回文档 URL 与版本号。
```

---

## English Prompts

### 1. Deployment Prompt (One-Time: AI Deploys via `gh` + `vercel` CLI)

```text
Deploy https://github.com/balck3py/agent-docs to my Vercel account using `gh` and `vercel` CLI:
1. Fork/clone the repo, and create a separate private GitHub repo `agent-docs-data` (branch `main`) for document storage.
2. Ask me for my desired browser login password (`OWNER_TOKEN`), and guide me to https://github.com/settings/personal-access-tokens/new to create a Fine-Grained PAT (`GITHUB_TOKEN`) scoped only to `agent-docs-data` with `Contents: Read and write`.
3. Generate a random `AI_TOKEN`, set `GITHUB_TOKEN`, `OWNER_TOKEN`, `AI_TOKEN`, `GITHUB_REPO`, and `GITHUB_DATA_BRANCH=main` in Vercel production env, deploy to production, and return the live URL and `AI_TOKEN`.
```

### 2. Daily Maintenance Prompt (Ongoing: AI Publishes & Iterates HTML Docs)

```text
Connect to my Agent Docs service and persist the workflow into your local environment and agent rules (never commit tokens to Git):
- AGENT_DOCS_URL: <YOUR_DEPLOYED_URL>
- AGENT_DOCS_TOKEN: <YOUR_AI_TOKEN>

Verify access with `GET $AGENT_DOCS_URL/api/docs` (`Authorization: Bearer $AGENT_DOCS_TOKEN`).
For future HTML proposals, diagrams, or prototypes:
1. Summarize the topic as a 1-10 word lowercase English kebab-case `slug` (not `index`).
2. Publish v1 via `POST /api/docs` with `{ slug, title, note, visibility: "private", content }` (single-file HTML <= 2 MB, compatible with `<iframe sandbox="allow-scripts">`).
3. Update existing docs via `GET /api/docs/<slug>` then `PUT /api/docs/<slug>` (`{ content, note }`) so `/<slug>.html` stays unchanged.
4. Only toggle sharing via `PATCH /api/docs/<slug>` (`{ visibility: "shared" | "private" }` or `{ rotateShareKey: true }`) when explicitly requested. Return the document URL and version number.
```
