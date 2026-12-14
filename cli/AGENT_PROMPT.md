# Agent Docs — AI Prompts

## 中文

### 1. 部署提示词

```text
请阅读 https://github.com/balck3py/agent-docs 仓库代码与文档配置，引导我将该项目部署到 Vercel（文档数据存放在独立的 GitHub 私有仓库中）。请指导我在本地或部署平台安全设置密码和密钥，不要在聊天中索取或输出密钥。完成后返回线上地址。
```

### 2. 使用配置提示词

```text
请帮我接入 Agent Docs。使用本地环境变量 AGENT_DOCS_URL 和 AGENT_DOCS_TOKEN，缺少时指导我在本地配置，聊天和持久化规则中不要出现密钥。
读取并遵守 Agent Docs 的 SKILL.md（MCP 初始化说明、仓库 public/agent-docs/SKILL.md 或服务的 /agent-docs/SKILL.md）。在当前工具支持的 Skill 或项目规则中保存入口，让新会话在处理 Agent Docs 文档前加载它。无法持久化时请说明。
通过 list_documents 或带 Bearer 认证的 GET /api/docs 验证读取权限，报告只读限制，不创建测试文档。
当我要求交付到 Agent Docs 时，按 Fill 编写，主体宽度 100%，外层背景透明，使用自然页面滚动。新 HTML 在 head 中声明 <meta name="agent-docs-theme" content="adaptive"> 并使用 --ad-* 颜色变量。固定配色的作品用 original，更新旧文档时保留原设计。发布前检查窄屏、宽屏和深浅两种主题。新建默认私有，更新先读最新版，保留原链接并提交 baseVersion 和简短变更说明。返回链接、版本及排版警告。仅在我明确要求时分享，默认只分享选定版本七天。
```

---

## English

### 1. Deployment Prompt

```text
Read https://github.com/balck3py/agent-docs (including its configuration and docs) and guide me to deploy it to Vercel with a private GitHub repository for document storage. Guide me through setting credentials locally or on the deployment platform. Never request or print secrets in chat. Return the deployment URL.
```

### 2. Usage Setup Prompt

```text
Connect my Agent Docs service using AGENT_DOCS_URL and AGENT_DOCS_TOKEN from the local environment. Help me configure missing variables locally. Keep secrets out of chat and persistent rules.
Read and follow the Agent Docs SKILL.md from MCP initialization, public/agent-docs/SKILL.md in the repository or /agent-docs/SKILL.md on my deployment. Register it as a skill or save a project rule to load it before Agent Docs tasks in future sessions. Tell me if persistence is unavailable.
Verify read access with list_documents or GET /api/docs using bearer authentication. Report any read-only restrictions. Do not publish a test document.
When I request delivery through Agent Docs, author for Fill with 100% fluid width, transparent page background and natural scrolling. For new HTML include <meta name="agent-docs-theme" content="adaptive"> in the head and use --ad-* colors. Use original for fixed palettes and preserve existing designs on update. Check both themes at narrow and wide widths before publishing. Create private documents by default. Read the latest source before updates, preserve the URL and send baseVersion and a short change note. Return the URL, version and any layout warnings. Share only on request, defaulting to the selected revision for seven days.
```
