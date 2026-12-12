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
2. 将下方提示词发送给你的 AI 工具（Claude Code、Cursor、Codex、Antigravity 等），按提示在本地或部署平台配置密钥：

```text
请阅读 https://github.com/balck3py/agent-docs 仓库代码与文档配置，引导我将该项目部署到 Vercel（文档数据存放在独立的 GitHub 私有仓库中）。请指导我在本地或部署平台安全设置密码和密钥，不要在聊天中索取或输出密钥。完成后返回线上地址。
```

---

## 3. 怎么用

部署完成后，将下方提示词发给 AI 工具完成一次性接入。之后让 AI 设计方案、图表或原型时，AI 会自动发布或更新在线页面并返回链接：

```text
请接入我的 Agent Docs 服务（指导我在本地配置 AGENT_DOCS_URL 与 AGENT_DOCS_TOKEN），持久化规则只引用变量名（禁止将密钥提交到 Git），并请求 GET /api/docs（Authorization: Bearer <TOKEN>）验证连通性。
后续交付 HTML 方案、图表或原型时：
- 用 1-10 个小写英文词短横线作为 slug（禁 index），单文件 HTML <= 2 MB；
- 新建：POST /api/docs（{ slug, title, note, visibility: "private", content }）；
- 更新：GET /api/docs/<slug> 回读后 PUT /api/docs/<slug>（{ content, note, baseVersion: latest }），保持 /<slug>.html 不变；
- 仅在我要求时用 PATCH /api/docs/<slug>（指定版本用 { visibility: "shared", shareVersion: N }，撤销用 { visibility: "private" }）管理分享，每次发布后返回链接与版本号。
```

浏览器打开线上地址（或 `/<slug>.html`），输入部署时设置的密码（`OWNER_TOKEN`）即可查看私有页面、在左上角切换历史版本，或复制/收回分享链接。

## 4. 作品工作台

打开文档即可在预览、HTML 源码和版本对比之间切换。工具栏支持自适应、平板和手机宽度，可复制源码、下载当前版本或隐藏工具栏。点击左上角标题可以恢复旧版或创建一份私密副本。

**分享前请检查范围。** 工作台默认只分享选定快照。整份文档链接包含历史及未来更新。每份文档同时有一条有效链接，改范围会替换旧链接。升级前创建的链接保留原有整份分享权限。

支持 MCP 的 Agent 可将 Node.js 的 `cli/mcp.mjs` 注册为本地 stdio 服务。详见[工作台设计、权限矩阵与 MCP 配置](docs/ARTIFACT-WORKBENCH.md)。请先升级服务端再使用单版本分享。

本地体验可用 `OWNER_TOKEN=dev-pass AI_TOKEN=dev-ai npm run dev`，仅限开发环境。另开终端配置 AGENT_DOCS_URL 和 AGENT_DOCS_TOKEN 后，按照 [CLI 示例](docs/ARCHITECTURE.md)发布 HTML。
