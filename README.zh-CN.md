<div align="center">

# Agent Docs

面向 AI Agent 的在线 HTML 文档托管与多版本预览服务，基于 GitHub 与 Vercel 构建。

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/运行时依赖-0-0f172a)](#)
[![Frontend](https://img.shields.io/badge/前端体积-7.4_KB_gzip-2563eb)](#)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)

[English](./README.md) · [简体中文](./README.zh-CN.md) · [AI 提示词汇总](./cli/AGENT_PROMPT.md)

</div>

---

## 1. 功能概述

Agent Docs 用于将 AI 生成的 HTML 交付物（架构方案、流程图、调研报告、交互原型）托管为可在线浏览的网页，并提供访问权限控制与历史版本切换。

- **语义化固定地址**：文档路径格式为 `/<slug>.html`（1–10 个小写英文词短横线连接，如 `/user-account.html`），后续迭代版本保持 URL 不变。
- **无构建等待**：文档通过 GitHub Contents API 直接写入数据仓库/分支，不触发 Vercel 重新构建，刷新页面即可读取最新版本。
- **多版本快照切换**：每次更新生成独立不可变文件（`v1.html`、`v2.html`...）并启用 `immutable` 缓存，页面左上角胶囊可切换任意历史版本。
- **权限与分享控制**：文档默认 `private`（需验证管理员 `HttpOnly` Cookie，未授权请求统一返回 `404`）；开启分享后生成 `/<slug>.html?s=<shareKey>`，支持随时重置或撤销。
- **零依赖与沙箱隔离**：无第三方运行时依赖；页面在无 `allow-same-origin` 的 `<iframe sandbox="allow-scripts">` 中隔离渲染，无法访问主站 Cookie 与接口。

```mermaid
sequenceDiagram
    participant AI as AI Agent
    participant V as Vercel Serverless API
    participant GH as GitHub 私有数据仓库
    participant B as 浏览器

    AI->>V: POST / PUT /api/docs (Bearer AI_TOKEN)
    V->>GH: 写入 vN.html + meta.json (服务端 GITHUB_TOKEN)
    V-->>AI: 返回 https://<host>/<slug>.html

    B->>V: GET /<slug>.html
    V->>V: 校验管理员 Cookie 或 ?s=shareKey（未通过返回 404）
    V->>GH: 读取 meta.json (no-store) + vN.html (immutable)
    V-->>B: 在 sandbox="allow-scripts" iframe 中渲染
```

**授权原理**：`GITHUB_TOKEN` 仅保存在 Vercel 服务端环境变量中，不下发至浏览器。访问私有文档时，先由 Vercel 服务端校验登录态或分享密钥，校验通过后由服务端代为向 GitHub 私有仓库读取内容并返回。

---

## 2. 部署方式

> [!NOTE]
> GitHub 公开仓库在 Fork 后仍为公开仓库。如需存放私有或企业文档，建议新建一个独立的 **Private（私有）** 仓库（如 `<owner>/agent-docs-data`）存放数据，并将 `GITHUB_REPO` 指向该私有仓库、`GITHUB_DATA_BRANCH` 设为 `main`。

### 2.1 AI 自动部署

将以下提示词发送给本地 AI 工具（Claude Code、Cursor、Codex、Antigravity 等），由 AI 调用 `gh` 与 `vercel` CLI 完成仓库准备与上线部署，缺失信息由 AI 在过程中询问：

```text
使用 `gh` 和 `vercel` CLI 帮我将 https://github.com/balck3py/agent-docs 部署到 Vercel：
1. Fork/克隆代码仓库，并新建一个独立的私有 GitHub 仓库 `agent-docs-data`（`main` 分支）用于存储文档数据。
2. 向我询问网页登录密码（`OWNER_TOKEN`），并提供链接 https://github.com/settings/personal-access-tokens/new 引导我创建仅授权 `agent-docs-data` 仓库 `Contents: Read and write` 权限的 Fine-Grained PAT（`GITHUB_TOKEN`）。
3. 自动生成随机 `AI_TOKEN`，通过 Vercel CLI 配置生产环境变量 `GITHUB_TOKEN`、`OWNER_TOKEN`、`AI_TOKEN`、`GITHUB_REPO`、`GITHUB_DATA_BRANCH=main`，执行生产部署并返回线上地址与 `AI_TOKEN`。
```

*（注：GitHub 官方禁止通过 API / CLI / MCP 程序化创建 Personal Access Token，`GITHUB_TOKEN` 需在网页端手动生成一次。）*

### 2.2 手动部署

1. **导入代码**：点击 [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fbalck3py%2Fagent-docs&env=GITHUB_TOKEN,OWNER_TOKEN,AI_TOKEN)，或 [Fork 本仓库](https://github.com/balck3py/agent-docs/fork) 后在 [vercel.com/new](https://vercel.com/new) 导入。
2. **创建私有数据仓库** *（推荐）*：在 [github.com/new](https://github.com/new) 新建一个 **Private** 仓库（如 `agent-docs-data`，勾选初始化 README 以生成 `main` 分支）。
3. **生成 GitHub Token**：打开 [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new)，**Repository access** 选择 **Only select repositories** 并勾选数据仓库，**Repository permissions → Contents** 设为 **Read and write**，生成并复制 Token。
4. **配置 Vercel 环境变量**并点击 **Deploy**：

| 变量名 | 必填 | 默认值 | 说明 |
| :--- | :---: | :--- | :--- |
| `GITHUB_TOKEN` | 是 | — | 仅授权目标数据仓库 `Contents: Read & Write` 的 Fine-Grained PAT。 |
| `OWNER_TOKEN` | 是 | — | 自定义网页登录密码，用于在浏览器解锁管理台与私有文档。 |
| `AI_TOKEN` | 是 | — | 供 AI 调用 `/api/docs` 读写接口的 Bearer Token。 |
| `GITHUB_REPO` | 否 | 当前 Vercel 绑定的仓库 | 文档存储仓库 `owner/repo`；代码为公开 Fork 时填独立私有数据仓库。 |
| `GITHUB_DATA_BRANCH` | 否 | `data` | 文档存储分支；使用独立私有数据仓库时设为 `main`。 |
| `SESSION_SECRET` | 否 | 自动 HMAC 派生 | 登录 Cookie 签名密钥，留空时由服务端自动派生。 |

<details>
<summary>单私有仓库双分支模式（代码在 <code>main</code>、数据在孤立 <code>data</code> 分支）</summary>

```bash
git checkout --orphan data && git rm -rf .
mkdir -p docs
printf '{"docs":[]}\n' > docs/_index.json
printf '{"git":{"deploymentEnabled":false}}\n' > vercel.json
git add docs/_index.json vercel.json && git commit -m "chore: initialize data branch"
git push -u origin data && git checkout main
```

可选在 Vercel **Ignored Build Step** 填入：`if [ "$VERCEL_GIT_COMMIT_REF" = "main" ]; then exit 1; else exit 0; fi`

</details>

---

## 3. 部署后使用

### 3.1 配置 AI 日常维护文档

服务上线后，将以下提示词发送给 AI 工具，用于完成日常读写的持久化配置：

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

### 3.2 网页端使用

- **管理台（`/`）**：输入 `OWNER_TOKEN` 登录，支持文档检索、切换私密/分享、复制或重置分享链接、删除文档。
- **浏览页（`/<slug>.html`）**：刷新页面加载最新版本；通过左上角悬浮胶囊切换历史版本（`?v=N`）或管理分享链接（`?s=<shareKey>`）。

### 3.3 CLI、REST API 与本地开发

```bash
# 本地开发与测试
npm test
OWNER_TOKEN=dev-pass AI_TOKEN=dev-ai npm run dev

# 零依赖 CLI（读取环境变量 AGENT_DOCS_URL 与 AGENT_DOCS_TOKEN）
node cli/agent-docs.mjs push ./doc.html --slug user-account --title "用户登录方案" --note "v1"
node cli/agent-docs.mjs push ./doc.html --slug user-account --update --note "v2"
node cli/agent-docs.mjs pull user-account --raw
node cli/agent-docs.mjs share user-account            # 支持 --rotate | --revoke
node cli/agent-docs.mjs list
node cli/agent-docs.mjs delete user-account
```

| 接口 | 鉴权 | 说明 |
| :--- | :--- | :--- |
| `POST /api/docs` | `Bearer AI_TOKEN` | 创建 `v1`（`{ slug, title, content, note?, visibility? }`） |
| `PUT /api/docs/:slug` | `Bearer AI_TOKEN` | 追加 `v(N+1)` 版本快照 |
| `GET /api/docs` | `Bearer AI_TOKEN` 或 Cookie | 获取文档列表 |
| `GET /api/docs/:slug[?v=N]` | 登录态 / Token / `?s=<shareKey>` | 读取元数据与 HTML（`?meta=1` 仅返回元数据） |
| `PATCH /api/docs/:slug` | `Bearer AI_TOKEN` 或 Cookie | 更新 `visibility`、`rotateShareKey` 或 `title` |
| `DELETE /api/docs/:slug` | `Bearer AI_TOKEN` 或 Cookie | 从活跃索引移除文档 |
