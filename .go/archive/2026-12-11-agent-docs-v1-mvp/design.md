# 设计文档：Agent Docs（v1 MVP）

- **Topic**: `agent-docs-v1-mvp` | **Size**: `L` | **Project**: `agent-docs`
- **Builds On / Supersedes**: 无

## 目标与背景

打造一个类似 Claude Artifacts 的在线 HTML 文档展示与托管平台，面向任意 AI Agent 与企业内部安全场景：
- AI 可通过内置 Token 便捷读写、迭代 HTML 方案（架构设计、交互图表、原型、报告等）；
- 内容全部托管在私有仓库，支持按文档粒度控制“仅自己看”与“生成可随时撤销的分享链接”；
- 文档 URL 永久固定，AI 更新后无需等待构建，刷新页面 < 1 秒即见最新版；
- 页面左上角提供轻量版本切换器，可随时切换浏览该文档的任意历史快照，并预留后续扩展自动渲染 Markdown（`.md`）的能力。

## 选定方案

**单 GitHub 私有仓库（双分支）+ Vercel 轻量服务端代理与零框架静态前端**：

- **`main` 分支（应用代码）**：极简、零第三方运行时依赖的 Node/Web API Serverless 接口 + 纯原生 HTML/CSS/JS 前端（< 15 KB gzip）。绑定 Vercel，仅在程序代码变更时自动部署。
- **`data` 分支（文档存储）**：独立的孤立分支（orphan branch），按文档目录存放不可变多版本快照（`docs/<id>/v1.html`、`v2.html`...）与元数据索引 `meta.json`。写入 `data` 分支**不触发 Vercel 重建**，实现 **< 1 秒**从 AI 发布到刷新可见。
- **企业级安全**：全程零公开仓库；GitHub Fine-Grained PAT（`GITHUB_TOKEN`）仅保存在 Vercel 服务端环境变量中，绝不下发至浏览器；权限校验在服务端完成，HTML 在无同源权限的 `<iframe sandbox="allow-scripts">` 中隔离渲染。

为何优于备选方案：
- 优于 **GitHub Pages 公开仓库**：企业内部内容不能放公开仓库，且纯静态托管无法做文档级服务端鉴权。
- 优于 **每次推送触发 Vercel 全量静态重建**：消除 15–40 秒构建延迟，且支持实时切换私密/分享状态并立即撤销旧链接。

## 复用的既有模块与平台能力

全新绿地项目（`C:\github\agent-docs`），优先复用原生平台能力、不引入重框架：
- Node.js 原生 `fetch` 与 `node:crypto`（HMAC 会话 Cookie、常量时间 `timingSafeEqual` Token 校验、安全随机分享密钥 `shareKey`）。
- GitHub REST Contents API 负责私有仓库 `data` 分支的版本化持久化。
- 浏览器原生 `<iframe sandbox="allow-scripts" srcdoc>`、`fetch` 与 `Cache-Control: immutable` 缓存机制。

## 范围与设计细节

### 1. 仓库与目录结构
```text
main 分支（绑定 Vercel 自动部署）
├── api/
│   ├── auth.mjs                  # POST /api/auth（管理员登录签发 HttpOnly Cookie）、DELETE /api/auth（登出）
│   ├── docs.mjs                  # GET /api/docs（文档列表）、POST /api/docs（创建 v1）
│   └── docs/[id].mjs             # GET/PUT/PATCH/DELETE /api/docs/:id（读取、追加新版、改可见性、删除）
│   └── docs/[id]/v/[num].mjs     # GET /api/docs/:id/v/:num（返回不可变历史版本 HTML）
├── lib/
│   ├── auth.mjs                  # Bearer Token 校验（timingSafeEqual）+ HMAC Cookie 签发/验签
│   ├── github-store.mjs          # 极薄 GitHub Contents API 存储适配器（读写 data 分支、409 冲突重试）
│   ├── doc-service.mjs           # 参数校验、版本递增、权限判定、索引同步核心逻辑
│   └── http.mjs                  # JSON 响应封装、安全响应头、请求体大小上限校验（2 MB）
├── public/
│   ├── index.html                # 管理员控制台（Token 登录 + 文档列表 + 一键分享/收回/删除）
│   ├── _viewer.html              # 文档浏览壳 + 左上角悬浮版本切换器 + 沙箱 iframe（`_` 前缀避免与文档 slug 冲突）
│   └── _app.js / _app.css        # 零框架纯原生 JS/CSS（总计 < 15 KB）
├── cli/
│   └── agent-docs.mjs            # 零依赖 Node CLI，供任意 AI Agent 调用（push / pull / list / share）
├── vercel.json                   # URL 重写（/:slug.html -> /_viewer.html）+ 安全响应头 + 仅构建 main 分支配置
├── package.json                  # 极简配置（"type": "module"，零生产依赖，内置测试脚本）
└── tests/
    └── core.test.mjs             # 使用 Node 原生 `node:test` 的核心单元测试

data 分支（孤立分支，不触发 Vercel 构建）
└── docs/
    ├── _index.json               # 轻量全局摘要索引（控制台列表 1 次请求加载）
    └── <slug>/
        ├── meta.json             # 标题、格式、可见性、分享密钥、最新版本号、历史版本列表
        ├── v1.html               # 不可变快照 v1
        └── v2.html               # 不可变快照 v2
```

### 2. 数据结构（`data` 分支）
`docs/<slug>/meta.json` 示例：
```json
{
  "id": "user-account",
  "title": "用户登录与账号方案",
  "format": "html",
  "visibility": "private",
  "shareKey": null,
  "latest": 2,
  "createdAt": "2026-12-11T11:00:00.000Z",
  "updatedAt": "2026-12-11T11:15:00.000Z",
  "versions": [
    { "v": 1, "file": "v1.html", "format": "html", "at": "...", "note": "初稿", "size": 12400 },
    { "v": 2, "file": "v2.html", "format": "html", "at": "...", "note": "补充时序图", "size": 14920 }
  ]
}
```
- **语义化 Slug 规则**：由 AI 根据需求总结生成小写英文短横线格式（kebab-case），**1–10 个词**（正则 `^[a-z0-9]+(-[a-z0-9]+){0,9}$`，总长 ≤ 80 字符，禁用保留名 `index`），例如 `user-account`、`oauth-login-flow`。若未传 `slug`，仅当英文 `title` 可规范化为合法 slug 时自动派生，否则返回明确 `400` 提示让 AI 传入语义化 `slug`；新建时若 `slug` 已存在返回 `409 Conflict`（提示改用 `PUT` 追加新版本或换名，防止误覆盖）。
- **写入顺序（防断链）**：先写 `v<N>.html`，成功后再带旧 SHA 乐观锁更新 `meta.json`，最后更新 `_index.json`（遇 `409` 自动重试最多 2 次），确保 `meta.json` 绝不指向不存在的快照文件。
- **未来 Markdown 扩展位**：文档与每个版本条目均预留 `format` 字段（v1 固定 `"html"`）且文件名带后缀（`vN.html`）；v2 扩展 `.md`（`format: "md"`、`vN.md`，URL 可支持 `/<slug>.md`）时无需迁移任何历史数据。

### 3. URL 规则、版本切换与缓存策略
- **固定语义化文档 URL**：`/<slug>.html`（例如 `/user-account.html`），每次打开/刷新都会实时拉取 `meta.json`（`Cache-Control: no-store`）并渲染 `latest` 版本，AI 改完立刻刷新即可看到最新内容。
- **左上角版本切换器**：页面左上角放置轻量可折叠悬浮胶囊，展示全部历史版本（`vN (最新)` 至 `v1`，含时间与变更摘要）。切换版本时同步更新 `?v=<num>`（如 `/user-account.html?v=1`）并请求 `/api/docs/<slug>/v/<num>`；由于历史快照永不修改，服务端返回 `Cache-Control: private, max-age=31536000, immutable`，重复切换任意版本 **0ms 瞬开**。
- **可撤销分享 URL**：开启分享后生成 `/<slug>.html?s=<shareKey>`。后续 AI 持续发布 `v2`、`v3` 时分享链接**保持不变**且自动展示最新版（也可在左上角查看历史版本）；管理员点击“取消分享”或“重置链接”后，旧链接立即返回 `404` 失效。

### 4. AI 友好接口与 CLI
所有 AI 接口统一使用 `Authorization: Bearer <AI_TOKEN>` 鉴权：
- `POST /api/docs`：`{ slug, title, content, format?: "html", note?, visibility?: "private"|"shared" }` → 返回 `{ id, version, url, shareUrl, visibility }`（如 `url: "https://.../user-account.html"`）
- `PUT /api/docs/:id`：`{ content, title?, note?, format? }` → 追加 `v(N+1)` → 返回 `{ id, version, url, shareUrl }`
- `GET /api/docs`：列出所有文档摘要（`id`、`title`、`format`、`visibility`、`latest`、`updatedAt`、`url`）
- `GET /api/docs/:id[?v=N]`：读取元数据及指定/最新版本原始 HTML，方便 AI 回读继续修改
- `PATCH /api/docs/:id`：切换 `visibility`（`private`/`shared`）、重置 `shareKey` 或修改标题
- `DELETE /api/docs/:id`：从活跃索引移除文档（私有仓库 Git 历史仍保留完整审计轨迹）
- `cli/agent-docs.mjs`：零依赖 Node CLI（通过环境变量 `AGENT_DOCS_URL` 与 `AGENT_DOCS_TOKEN` 配置），封装 `push` / `pull` / `list` / `share`，便于直接集成到各类 AI Agent Skill 或命令行调用。

### 5. 安全设计
- **环境变量仅驻留服务端**：`GITHUB_TOKEN`（仅授权该单个私有仓库 `Contents: Read & Write` 的 Fine-Grained PAT）、`GITHUB_REPO`、`GITHUB_DATA_BRANCH`（默认 `data`）、`AI_TOKEN`、`OWNER_TOKEN`、`SESSION_SECRET`。严禁任何密钥进入前端静态产物。
- **访问控制（语义化 URL 同样防枚举）**：
  - `private` 文档必须携带有效的管理员 HMAC Cookie（`HttpOnly; Secure; SameSite=Lax; Path=/`）或 `AI_TOKEN`；即使他人猜中 `/user-account.html`，未授权请求仍统一返回 `404`（不泄露文档是否存在）。
  - `shared` 文档必须携带 128-bit 随机 `?s=<shareKey>`（常量时间比对）或管理员 Cookie；仅知道 `/user-account.html` 无法访问。
- **XSS 沙箱隔离**：渲染 HTML 一律使用 `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer">` + `srcdoc`（**严禁**添加 `allow-same-origin` 与 `allow-top-navigation`），阻断文档内脚本读取主站 Cookie 或请求 `/api/*`。
- **防收录与边界校验**：全站响应头附带 `X-Robots-Tag: noindex, nofollow`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`；严格校验语义化 `slug` 正则（`^[a-z0-9]+(-[a-z0-9]+){0,9}$`、≤ 80 字符、禁用 `index`）与单文档 2 MB 体积上限。

## 明确不做（Ponytail 防膨胀红线）

- **Markdown（`.md`）自动渲染**：留待 v2 实现（本版已在 schema 预留 `format` 字段，v1 不引入 Markdown 解析依赖）。
- **多用户账号体系 / OAuth / SSO / RBAC**：v1 仅采用单管理员 Token + 单 AI Token（`shortcut: 单管理员 + 单 AI Token，团队多人协同编辑时再升级多账号`）。
- **Cloudflare Workers / Docker / GitLab 适配层**：v1 先专注 Vercel + GitHub 私有仓库，但保持 `lib/doc-service.mjs` 与平台解耦，后续可低成本新增适配器。
- **网页端在线富文本/代码编辑器与可视化 Diff**：v1 专注高速预览、版本切换与分享，内容生产与修改完全交由 AI/CLI。
- **全文正文搜索**：控制台基于 `_index.json` 在前端按标题和 ID 即时过滤。

## 关键决策与假设

- `[Irreversible]` **单 GitHub 私有仓库双分支（`main` 代码 + `data` 孤立数据分支）**：兼顾企业隐私、Git 版本存档与零构建延迟。
- `[Irreversible]` **多份不可变快照文件（`v1.html`、`v2.html`...）+ 带 `format` 字段的 `meta.json`**：保障浏览器永久缓存、0 等待更新、O(1) 拉取版本列表以及 v2 无痛扩展 Markdown。
- `[Irreversible]` **语义化 URL `/<slug>.html`（1–10 个英文词 kebab-case）+ 可撤销分享参数 `?s=<shareKey>`**：既满足可读性，又保证猜中路径无法越权访问，同时在文档持续迭代时保持链接不变并支持一键收回。
- `[Irreversible]` **无 `allow-same-origin` 的 `<iframe sandbox="allow-scripts">` 隔离渲染**：防止 AI 生成页面中的脚本窃取管理员登录态。
- **假设**：公司合规策略允许将相关内部方案托管在 GitHub Private 仓库并通过 Vercel 访问（注意：Vercel 免费 Hobby 版条款仅限个人非商业使用；企业正式投产需使用 Vercel Pro 或将同一套无框架 Node 代码部署至公司内网）。
- **假设**：AI 生成的交付物以单文件 HTML（≤ 2 MB，样式/脚本内联或引用外链 CDN）为主。

## 验证策略

1. **自动化单元测试与契约测试（`node --test tests/core.test.mjs`）**：
   - 鉴权：有效/无效 `AI_TOKEN`、HMAC Cookie 签发/验签/篡改/过期、`shareKey` 常量时间比对。
   - 核心服务：创建 v1、追加 v2/v3（验证先写 `vN.html` 再更新 `meta.json` 的写入顺序）、重名 `slug` 返回 `409`、未授权返回 `404`、开启与撤销分享、超 10 词/保留名/非法 `slug` 与超 2 MB 拦截、`_index.json` 409 冲突重试。
2. **本地端到端冒烟测试**：
   - 通过 `cli/agent-docs.mjs` 连续推送 `user-account` 的 v1 与 v2 → 刷新 `/user-account.html` 立即展示 v2 → 左上角下拉瞬切 v1/v2 → 验证沙箱内脚本无法访问 `document.cookie` 与父页面同源接口 → 开启分享并在无痕窗口验证 `/user-account.html?s=<shareKey>` 可读，撤销后立即返回 `404`。
3. **Vercel 部署验证**：
   - 验证向 `data` 分支提交文档**不会**触发 Vercel 重建，向 `main` 分支提交代码可正常自动部署。
