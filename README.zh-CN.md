<div align="center">

# Agent Docs

**给任意 AI Agent 补齐类 Claude Artifacts 的在线 HTML 文档工作台 —— 默认私密、一键分享、改完秒看。**

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/运行时依赖-0-0f172a)](#)
[![Frontend](https://img.shields.io/badge/前端体积-~7.4_KB_gzip-2563eb)](#)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)

[English](./README.md) · [简体中文](./README.zh-CN.md) · [AI 一键配置提示词](./cli/AGENT_PROMPT.md)

<br />

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fbalck3py%2Fagent-docs&env=GITHUB_TOKEN,OWNER_TOKEN,AI_TOKEN&envDescription=Only%203%20required%20variables%20to%20launch%20Agent%20Docs&envLink=https%3A%2F%2Fgithub.com%2Fbalck3py%2Fagent-docs%2Fblob%2Fmain%2FREADME.zh-CN.md%23%E7%8E%AF%E5%A2%83%E5%8F%98%E9%87%8F%E8%AF%B4%E6%98%8E)

</div>

---

## 为什么做 Agent Docs？

用 Claude 设计架构方案、流程图或交互原型时，你可以直接在线打开漂亮的 HTML 页面，并自由选择“仅自己看”或“发链接给同事看”；但换成 Codex、Cursor、Antigravity、Windsurf 或其他 AI 时，往往只剩一堆本地文件，既不方便预览也难管版本。

**Agent Docs** 把这套体验带给**所有 AI Agent**，同时面向企业与个人日常使用做到极简、安全、零等待：

| 核心能力 | 实际体验 |
| :--- | :--- |
| **语义化固定网址** | AI 自动把需求总结成 1–10 个英文词（如 `/user-account.html`），URL 永不改变，刷新即见最新版。 |
| **改完秒看（< 1 秒）** | 文档直接写入 GitHub 数据分支，**不触发 Vercel 重建**，无需干等 30 秒部署。 |
| **左上角多版本瞬切** | 每次迭代保留独立不可变快照（`v1.html`、`v2.html`...），左上角轻胶囊 0ms 瞬切任意历史版本。 |
| **默认私密 + 可撤销分享** | 未授权访问私密文档统一返回 `404`；开启分享生成 `/<slug>.html?s=<shareKey>`，随时一键收回或重置。 |
| **零依赖 + 沙箱隔离** | 零第三方运行时依赖，纯原生前端仅 **~7.4 KB gzip**；所有 HTML 在无同源权限的 `<iframe sandbox="allow-scripts">` 中隔离运行。 |
| **预留 Markdown 扩展** | 数据结构已内置 `format` 字段（v1 为 `"html"`），后续扩展 `.md` 自动渲染无需迁移历史数据。 |

---

## 工作原理与授权安全说明

很多人第一次配置会担心：**“为什么 Vercel 要我的 GitHub Token？私有仓库里的内容怎么能被网页读出来，安全吗？”**

下面这张图讲清完整链路：

```mermaid
sequenceDiagram
    participant AI as AI 助手（本地）
    participant V as Vercel 服务端代理
    participant GH as 你的 GitHub 私有仓库
    participant B as 你的浏览器

    AI->>V: POST /api/docs（携带 AI_TOKEN + HTML）
    V->>GH: 用服务端 GITHUB_TOKEN 写入 v1.html + meta.json
    V-->>AI: 返回固定链接 https://你的域名/user-account.html

    B->>V: 浏览器访问 /user-account.html
    V->>V: 服务端校验管理员登录 Cookie 或 ?s=shareKey
    alt 未授权
        V-->>B: 直接返回 404（连文档是否存在都不暴露）
    else 已授权
        V->>GH: 服务端代为拉取 meta.json（实时）+ vN.html（永久缓存）
        V-->>B: 下发内容 -> 在 sandbox="allow-scripts" iframe 中渲染
    end
```

### 用大白话看懂 3 个密钥的作用与安全边界
- **`GITHUB_TOKEN`（为什么必须给、为什么安全）**：浏览器**无法也不应该**直接访问你的私有 GitHub 仓库。Vercel 在这里充当**服务端守门人**——只有通过了权限校验的请求，Vercel 才会在服务端用 `GITHUB_TOKEN` 替你把文档从私有仓库取出来。该 Token 永远留在 Vercel 加密环境变量里、**绝不下发给任何浏览器**，且你只授权**单个仓库的 Contents 读写权限**，碰不到你的其他仓库和账号设置。
- **`OWNER_TOKEN`（你自己定的网页登录密码）**：它**不是**什么复杂的系统密钥，就是**你打开网页看私有文档时要输入的登录密码**！你可以直接设成自己记得住的密码（例如 `MyDocs2026!`），不需要用命令行生成乱码，更不用担心关掉窗口找不到。
- **`AI_TOKEN`（给 AI 读写用的钥匙）**：专门发给 AI 助手的 Bearer Token。外人就算拿到你的网页 URL，没有这个 Token 也绝对无法写入或篡改任何文档。
- **防脚本偷密码（XSS 隔离）**：AI 生成的 HTML 全部运行在 `<iframe sandbox="allow-scripts">`（**不带** `allow-same-origin`）中，且快照接口以 `text/plain` + `CSP: sandbox` 返回，页面里的任何脚本都绝对拿不到你的登录 Cookie。

---

## 快速上手

推荐 **方式一（交给 AI 全自动部署 + 配好读写）**，几乎不用在网页间来回复制；如果你更喜欢自己点点点，看 **方式二（2 分钟网页部署）**。

> [!IMPORTANT]
> **重要提醒：公开仓库 Fork 与私有企业文档怎么隔离？**
> 本项目（`balck3py/agent-docs`）是**公开仓库**，而 GitHub 规定公开仓库的 Fork 也必须是公开的。
> - **存放企业/私密文档（强烈推荐）**：直接 Fork 本仓库部署代码，同时新建 **1 个空的私有仓库**（如 `你的用户名/agent-docs-data`）专门存文档，在 Vercel 填一下 `GITHUB_REPO=你的用户名/agent-docs-data` 和 `GITHUB_DATA_BRANCH=main` 即可——**代码公开享受一键更新，文档 100% 私有存档！**
> - **仅做个人非敏感体验**：直接 Fork 部署，`GITHUB_REPO` 留空不填，Vercel 会自动识别你当前部署的仓库。

### 方式一：AI 一键全自动部署与配置（最省心，强烈推荐）

> [!NOTE]
> **关于自动化边界的坦诚说明**：借助 `gh`（GitHub CLI）和 `vercel`（Vercel CLI），AI 可以自动帮你 Fork/建私有文档仓库、生成 `AI_TOKEN`、配置全部 Vercel 环境变量、完成线上部署并自动写好 AI 读写规则；**唯一需要你手动点一下鼠标的**是去 GitHub 网页生成 Fine-Grained Token（出于安全限制，GitHub 官方禁止任何 API / CLI / MCP 自动创建 PAT）。

1. 复制下方 [AI 一键配置提示词（完整全自动版）](#ai-一键配置提示词) 直接发给你的 **Claude Code / Cursor / Codex / Antigravity**。
2. 对话过程中只需配合 AI 做 **2 件小事**：
   - 告诉 AI 你想给自己设的网页登录密码（`OWNER_TOKEN`，比如 `MyDocs2026!`）；
   - 点击 AI 给你的直达链接 [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new) 生成只限单个仓库的 Token 发给它。
3. 剩下的建库、配环境变量、Vercel 部署、本地环境与规则写入、连通性测试，**全部由 AI 自动一步到位完成**！

### 方式二：2 分钟手动网页部署

1. **一键导入（无需手动 clone）**：
   - 直接点顶部的 **[Deploy with Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fbalck3py%2Fagent-docs&env=GITHUB_TOKEN,OWNER_TOKEN,AI_TOKEN)**（Vercel 会自动帮你 Fork 并导入），或者先点 [Fork 本仓库](https://github.com/balck3py/agent-docs/fork) 再去 [vercel.com/new](https://vercel.com/new) 导入。
2. *（存私有/企业文档推荐）* 打开 [github.com/new](https://github.com/new) 新建 1 个 **Private（私有）** 仓库（例如 `agent-docs-data`，勾选 **Add a README file** 让 `main` 分支初始化好）。
3. **直达链接生成最小权限 GitHub Token**：打开 [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new)
   - **Repository access**：选 **Only select repositories** → 选中你的私有文档仓库（或 Fork 的 `agent-docs` 仓库）。
   - **Repository permissions**：展开后只把 **Contents** 设为 **Read and write**。
   - 点击底部的 **Generate token** 并复制。
4. **在 Vercel 填入 3 个必填环境变量**：
   - `GITHUB_TOKEN`：粘贴第 3 步生成的 Token。
   - `OWNER_TOKEN`：**自己随便填一个好记的登录密码**（如 `MyDocs2026!`）——以后打开网页看私有文档时输入它。
   - `AI_TOKEN`：给 AI 用的读写密钥（可自定义强密码，或用 `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"` 生成）。
   - *（如果做了第 2 步独立私有文档仓库）* 顺手补填 `GITHUB_REPO=你的用户名/agent-docs-data` 和 `GITHUB_DATA_BRANCH=main`。
5. 点击 **Deploy**，几十秒后打开网址，输入你的 `OWNER_TOKEN` 即可使用！

<details>
<summary><strong>进阶：如果你是自己建的单私有仓库双分支模式（代码在 <code>main</code>、文档在 <code>data</code> 分支）</strong></summary>

1. 一次性初始化孤立 `data` 分支（内置禁用 Vercel 构建的 `vercel.json`）：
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
2. *（推荐双保险）* 在 Vercel **Project Settings → Git → Ignored Build Step** 中填入：
   ```bash
   if [ "$VERCEL_GIT_COMMIT_REF" = "main" ]; then exit 1; else exit 0; fi
   ```
   *（Vercel 约定：`exit 1` 执行构建、`exit 0` 跳过构建，确保写 `data` 分支完全不触发部署。）*

</details>

---

## 环境变量说明

**只需填 3 个必填项**，其余 3 项均有自动默认值，不必手动操心：

| 变量名 | 是否必填 | 默认值 / 自动行为 | 大白话说明 |
| :--- | :---: | :--- | :--- |
| `GITHUB_TOKEN` | **必填** | 无 | 仅限单个文档仓库 `Contents: Read & Write` 的 GitHub Token，留在服务端代你读写文档。 |
| `OWNER_TOKEN` | **必填** | 无 | **你自己定的网页登录密码**（如 `MyDocs2026!`），打开网站或私密页面时输入它解锁。 |
| `AI_TOKEN` | **必填** | 无 | 给 AI 助手读写文档的密钥，防止别人拿到链接乱改或读取私有文档。 |
| `GITHUB_REPO` | 可选 | **自动读取 Vercel 当前部署的仓库**（`VERCEL_GIT_REPO_OWNER/SLUG`） | 文档存放在哪个 `用户名/仓库名`。**如果代码仓库是公开 Fork，请务必把它设为你的私有文档仓库**（如 `你的用户名/agent-docs-data`）。 |
| `GITHUB_DATA_BRANCH` | 可选 | `data` | 存放文档快照的分支名。若 `GITHUB_REPO` 指向新建的独立私有文档仓库，可填 `main`。 |
| `SESSION_SECRET` | 可选 | 自动基于 `GITHUB_TOKEN` + `OWNER_TOKEN` 派生 | 签发登录 Cookie 的内部密钥，普通用户无需填写。 |

> [!TIP]
> **企业合规提示**：Vercel 免费 Hobby 版条款仅限个人非商业使用；企业正式生产环境建议使用 Vercel Pro，或直接把同一套零依赖 Node 服务部署到公司内网（参见 `scripts/dev-server.mjs`）。

---

## 使用方式

### 网页端
- **管理控制台（`/`）**：输入你的 `OWNER_TOKEN` 解锁 → 浏览/搜索文档、一键切换 `Private / Shared`、复制或重置分享链接、删除文档。
- **文档浏览页（`/<slug>.html`）**：刷新即见最新版；点击**左上角悬浮版本胶囊**即可查看所有历史版本的时间与变更说明并 0ms 瞬切。

### 本地零配置试跑与测试

```bash
npm test
OWNER_TOKEN=MyDocs2026! AI_TOKEN=dev-ai npm run dev
```

<details>
<summary><strong>CLI 命令与 REST API 速查</strong></summary>

配置 `AGENT_DOCS_URL` 与 `AGENT_DOCS_TOKEN` 后：

```bash
# 零依赖 CLI（cli/agent-docs.mjs）
node cli/agent-docs.mjs push ./proposal.html --slug user-account --title "用户登录方案" --note "初稿"
node cli/agent-docs.mjs push ./proposal-v2.html --slug user-account --update --note "补充 OAuth 时序图"
node cli/agent-docs.mjs pull user-account --raw
node cli/agent-docs.mjs share user-account            # 支持 --rotate | --revoke
node cli/agent-docs.mjs list
node cli/agent-docs.mjs delete user-account
```

| 方法与路径 | 鉴权方式 | 作用 |
| :--- | :--- | :--- |
| `POST /api/docs` | `Bearer AI_TOKEN` | 新建 `v1`（`{ slug, title, content, note?, visibility? }`） |
| `PUT /api/docs/:slug` | `Bearer AI_TOKEN` | 追加 `v(N+1)`（保持 `/<slug>.html` 不变） |
| `GET /api/docs` | `Bearer AI_TOKEN` 或 Cookie | 获取文档列表 |
| `GET /api/docs/:slug[?v=N]` | 登录态 / Token / `?s=<shareKey>` | 读取元数据 + HTML（加 `?meta=1` 仅拉元数据） |
| `PATCH /api/docs/:slug` | `Bearer AI_TOKEN` 或 Cookie | 切换 `visibility`、`{ rotateShareKey: true }` 或改标题 |
| `DELETE /api/docs/:slug` | `Bearer AI_TOKEN` 或 Cookie | 移除活跃索引（私有 Git 提交历史仍保留审计轨迹） |

</details>

---

## AI 一键配置提示词

还没部署？复制 **提示词 1**，让 AI 通过 GitHub CLI + Vercel CLI 一条龙帮你部署并接好读写；已经部署好了？展开复制 **提示词 2** 即可。

*（两套中英提示词也完整保存在 [cli/AGENT_PROMPT.md](./cli/AGENT_PROMPT.md)。）*

### 提示词 1：全自动一条龙（AI 帮你建库、Vercel 部署并配好读写）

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

<details>
<summary><strong>提示词 2：已经手动部署好 —— 仅让 AI 接入读写</strong></summary>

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

</details>
