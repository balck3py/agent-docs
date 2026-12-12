# Agent Docs — AI Prompts

## 中文

### 1. 部署提示词

```text
请阅读 https://github.com/balck3py/agent-docs 仓库代码与文档配置，引导我将该项目部署到 Vercel（文档数据存放在独立的 GitHub 私有仓库中）。过程中需要我提供的登录密码或 GitHub Token 请逐步向我询问，部署完成后返回线上访问地址与 AI_TOKEN。
```

### 2. 使用配置提示词

```text
请接入我的 Agent Docs 服务（向我询问线上地址 AGENT_DOCS_URL 与密钥 AGENT_DOCS_TOKEN），将其保存到本地环境与你的持久化规则中（禁止将密钥提交到 Git），并请求 GET /api/docs（Authorization: Bearer <TOKEN>）验证连通性。
后续交付 HTML 方案、图表或原型时：
- 用 1-10 个小写英文词短横线作为 slug（禁 index），单文件 HTML <= 2 MB；
- 新建：POST /api/docs（{ slug, title, note, visibility: "private", content }）；
- 更新：GET /api/docs/<slug> 回读后 PUT /api/docs/<slug>（{ content, note }），保持 /<slug>.html 不变；
- 仅在我要求时用 PATCH /api/docs/<slug>（{ visibility: "shared"|"private" } 或 { rotateShareKey: true }）管理分享，每次发布后返回链接与版本号。
```

---

## English

### 1. Deployment Prompt

```text
Read https://github.com/balck3py/agent-docs (including its configuration and docs) and guide me to deploy it to Vercel with a private GitHub repository for document storage. Ask me step-by-step for any required password or token, complete the deployment, and return the deployed URL and AI_TOKEN.
```

### 2. Usage Setup Prompt

```text
Connect to my deployed Agent Docs service (ask me for AGENT_DOCS_URL and AGENT_DOCS_TOKEN), save them to my local environment and your persistent rules (never commit secrets to Git), and verify access via GET /api/docs (Authorization: Bearer <TOKEN>).
When delivering HTML proposals, diagrams, or prototypes:
- Use a 1-10 word lowercase English kebab-case slug (not index), single-file HTML <= 2 MB;
- Create v1: POST /api/docs ({ slug, title, note, visibility: "private", content });
- Update: GET /api/docs/<slug> then PUT /api/docs/<slug> ({ content, note }), keeping /<slug>.html unchanged;
- Share/revoke only when asked: PATCH /api/docs/<slug> ({ visibility: "shared"|"private" } or { rotateShareKey: true }), and return the URL and version.
```
