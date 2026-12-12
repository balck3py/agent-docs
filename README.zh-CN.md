<div align="center">

# Agent Docs

面向 AI Agent 的在线 HTML 文档托管与多版本预览服务。

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/运行时依赖-0-0f172a)](#)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)

[English](./README.md) · [简体中文](./README.zh-CN.md)

</div>

---

## 1. 是什么

Agent Docs 基于 GitHub 与 Vercel，将任意 AI 工具生成的 HTML 方案、架构图、报告或交互原型托管为可直接在线访问的网页，并提供权限控制与版本管理。

- **语义化固定链接**：访问路径为 `/<slug>.html`（如 `/user-account.html`），反复迭代更新后链接保持不变。
- **改完刷新即见**：文档直写 GitHub 数据仓库，不触发整站重新构建，刷新页面即可看到最新版本。
- **左上角切换版本**：每次修改保留独立快照（`v1`、`v2`...），可在页面左上角随时切换查看任意历史版本。
- **私密与按需分享**：默认仅自己输入密码可见，支持随时生成或一键收回外部分享链接。

---

## 2. 怎么部署

1. [Fork 本仓库](https://github.com/balck3py/agent-docs/fork)（或直接交给 AI 代为 Fork）。
2. 将下方提示词发送给你的 AI 工具（Claude Code、Cursor、Codex、Antigravity 等），按 AI 引导提供密码与 Token 即可完成上线：

```text
请阅读 https://github.com/balck3py/agent-docs 仓库代码与文档配置，引导我将该项目部署到 Vercel（文档数据存放在独立的 GitHub 私有仓库中）。过程中需要我提供的登录密码或 GitHub Token 请逐步向我询问，部署完成后返回线上访问地址与 AI_TOKEN。
```

---

## 3. 怎么用

部署完成后，将下方提示词发给 AI 工具完成一次性接入。之后让 AI 设计方案、图表或原型时，AI 会自动发布或更新在线页面并返回链接：

```text
请接入我的 Agent Docs 服务（向我询问线上地址 AGENT_DOCS_URL 与密钥 AGENT_DOCS_TOKEN），将其保存到本地环境与你的持久化规则中（禁止将密钥提交到 Git），并请求 GET /api/docs（Authorization: Bearer <TOKEN>）验证连通性。
后续交付 HTML 方案、图表或原型时：
- 用 1-10 个小写英文词短横线作为 slug（禁 index），单文件 HTML <= 2 MB；
- 新建：POST /api/docs（{ slug, title, note, visibility: "private", content }）；
- 更新：GET /api/docs/<slug> 回读后 PUT /api/docs/<slug>（{ content, note }），保持 /<slug>.html 不变；
- 仅在我要求时用 PATCH /api/docs/<slug>（{ visibility: "shared"|"private" } 或 { rotateShareKey: true }）管理分享，每次发布后返回链接与版本号。
```

浏览器打开线上地址（或 `/<slug>.html`），输入部署时设置的密码（`OWNER_TOKEN`）即可查看私有页面、在左上角切换历史版本，或复制/收回分享链接。
