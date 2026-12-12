# Agent Docs — AI Prompts

## 中文

### 1. 部署提示词

```text
请阅读 https://github.com/balck3py/agent-docs 仓库代码与文档配置，引导我将该项目部署到 Vercel（文档数据存放在独立的 GitHub 私有仓库中）。请指导我在本地或部署平台安全设置密码和密钥，不要在聊天中索取或输出密钥。完成后返回线上地址。
```

### 2. 使用配置提示词

```text
请接入我的 Agent Docs 服务（指导我在本地配置 AGENT_DOCS_URL 与 AGENT_DOCS_TOKEN），持久化规则只引用变量名（禁止将密钥提交到 Git），并请求 GET /api/docs（Authorization: Bearer <TOKEN>）验证连通性。
后续交付 HTML 方案、图表或原型时：
- 用 1-10 个小写英文词短横线作为 slug（禁 index），单文件 HTML <= 2 MB；
- 新建：POST /api/docs（{ slug, title, note, visibility: "private", content }）；
- 更新：GET /api/docs/<slug> 回读后 PUT /api/docs/<slug>（{ content, note, baseVersion: latest }），保持 /<slug>.html 不变；
- 仅在我要求时用 PATCH /api/docs/<slug>（指定版本用 { visibility: "shared", shareVersion: N }，撤销用 { visibility: "private" }）管理分享，每次发布后返回链接与版本号。
```

---

## English

### 1. Deployment Prompt

```text
Read https://github.com/balck3py/agent-docs (including its configuration and docs) and guide me to deploy it to Vercel with a private GitHub repository for document storage. Guide me through setting credentials locally or on the deployment platform. Never request or print secrets in chat. Return the deployment URL.
```

### 2. Usage Setup Prompt

```text
Connect to my deployed Agent Docs service (help me configure AGENT_DOCS_URL and AGENT_DOCS_TOKEN locally), reference only their variable names in persistent rules (never commit secrets to Git), and verify access via GET /api/docs (Authorization: Bearer <TOKEN>).
When delivering HTML proposals, diagrams, or prototypes:
- Use a 1-10 word lowercase English kebab-case slug (not index), single-file HTML <= 2 MB;
- Create v1: POST /api/docs ({ slug, title, note, visibility: "private", content });
- Update: GET /api/docs/<slug> then PUT /api/docs/<slug> ({ content, note, baseVersion: latest }), keeping /<slug>.html unchanged;
- Share/revoke only when asked: PATCH /api/docs/<slug> ({ visibility: "shared", shareVersion: N } to pin vN or { visibility: "private" } to revoke), and return the URL and version.
```
