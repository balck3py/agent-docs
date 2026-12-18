<div align="center">

<a href="https://www.agdoc.dev/cn"><img src="./docs/logo.svg" width="88" height="88" alt="Agent Docs"></a>

# Agent Docs

自托管的 AI 文档发布工具。将 AI 生成的 HTML、Markdown 和 SVG 保存在私有 GitHub 仓库中，追踪每次更新，并用可撤销的链接分享指定版本。

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/运行时依赖-1-0f172a)](#)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)

[官方网站](https://www.agdoc.dev/cn) · [English](./README.md) · [简体中文](./README.zh-CN.md)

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

将下面的提示词发给你的 Agent 完成一次性接入。[文档书写规范](public/agent-docs/SKILL.md)随服务部署。MCP 在初始化时发送全文，CLI 可用 `node cli/agent-docs.mjs guide` 离线读取。

```text
请帮我接入 Agent Docs。使用本地环境变量 AGENT_DOCS_URL 和 AGENT_DOCS_TOKEN，缺少时指导我在本地配置，聊天和持久化规则中不要出现密钥。
读取并遵守 Agent Docs 的 SKILL.md（MCP 初始化说明、仓库 public/agent-docs/SKILL.md 或服务的 /agent-docs/SKILL.md）。在当前工具支持的 Skill 或项目规则中保存入口，当我要求使用 Agent Docs 或输出、更新“在线文档”“共享文档”时加载它，即使没有提到产品名。若我指定了其他平台或本地文件，请按指定的方式交付。无法持久化时请说明。
通过 list_documents 或带 Bearer 认证的 GET /api/docs 验证读取权限，报告只读限制，不创建测试文档。
使用 Agent Docs 时，按 Fill 编写，主体宽度 100%，外层背景透明，使用自然页面滚动。新 HTML 在 head 中声明 <meta name="agent-docs-theme" content="adaptive"> 并使用 --ad-* 颜色变量。固定配色的作品用 original，更新旧文档时保留原设计。发布前检查窄屏、宽屏和深浅两种主题。新建默认私有，更新先读最新版，保留原链接并提交 baseVersion 和简短变更说明。每次新建、更新或恢复成功后，都在回复中列出每份文档的完整在线 URL、版本、变更摘要及排版警告，即使网址没变也要列出。仅在我明确要求时分享，默认只分享选定版本七天，另列分享链接。
```

在仓库内运行 `node cli/agent-docs.mjs check report.html` 可在上传前检查常见排版问题，无需凭据。发布响应中的 `warnings` 仅作提醒，原文会按提交内容保存。

浏览器打开线上地址（或 `/<slug>.html`），输入部署时设置的密码（`OWNER_TOKEN`）即可查看私有页面、在左上角切换历史版本，或复制/收回分享链接。

## 4. 作品工作台

登录后以卡片或列表浏览文档。按 `/` 搜索标题或路径名，按分享状态和格式筛选。卡片菜单中的「复制链接」保留原访问权限，需要授权他人时请使用分享功能。预览图不运行文档脚本，打开文档可查看完整交互。

**文件夹**由所有者管理。在首页或任意子目录选择 **New → New folder**。通过 **Move to**、拖拽或 **Select** 批量移动文档。首页保留全部文档，**Unfiled** 只显示未分类文档，搜索覆盖整个文档库。移动后旧链接仍然有效，权限、版本和更新时间保持不变。删除文件夹时，直属文档回到未分类，子文件夹提升一级。同一级有重名时，请先改名。详见[文件夹 API 与 CLI 示例](docs/ARCHITECTURE.md#library-folders)。

**文件夹路径**与文档名在阅读器工具栏左上角并排显示。点击文件夹即可返回对应列表，空间不足时点击 **…** 查看上级目录。点击文档名，选择 **Your library** 返回文档库首页。例如「研发 → 后端设计」中的文档地址为 `/后端设计/design.html`。通过分享功能生成的链接不包含文件夹名称。

通过 MCP、CLI 或 REST API 让 Agent 上传和更新文档。首次打开默认隐藏工具栏，桌面使用 **Wide**，手机使用 **Fill**。浏览器会记住工具栏状态、各设备宽度偏好以及每个版本的阅读进度。新版本发布后，点击提示才会切换。点右上角面板图标展开或收起工具栏，左上角标题菜单可切换版本、恢复旧版或创建私密副本。中间的 Narrow、Default、Wide、Fill 可在不刷新页面的情况下切换宽度。

**外观**默认跟随系统。在登录页或文档库右上角、阅读器左上角的标题菜单中选择 System、Light 或 Dark。同一浏览器的标签页同步偏好，切换时保留阅读位置和交互状态。Markdown 自动适配，HTML 通过 `adaptive` 声明适配，SVG 可用深色媒体查询。未声明的旧 HTML、`original` 作品和固定配色的 SVG 继续使用白色底板，保留原设计。

**下载**针对当前版本。自适应页面下载为 HTML 后跟随本机系统，PDF 使用浅色。选择 HTML 直接保存网页，选择 PDF 后在浏览器打印窗口里选择“另存为 PDF”。Markdown 和 SVG 会包装成可浏览的 HTML。需要原始文件时使用 CLI 的 `pull --raw`。

**分享前请检查范围。** 工作台默认分享选定快照，有效期七天。可以为每位接收者分别创建、轮换和撤销链接。整份文档链接包含历史及未来更新。升级前创建的链接保留原有范围。

给团队或特定 Agent 使用时，通过 `DOC_ACCESS_JSON` 按文档或项目前缀分配只读与编辑权限。原有 `AI_TOKEN` 拥有管理权限。配置见 [.env.example](.env.example)。

支持 MCP 的 Agent 可将 Node.js 的 `cli/mcp.mjs` 注册为本地 stdio 服务。详见[工作台设计、权限矩阵与 MCP 配置](docs/ARTIFACT-WORKBENCH.md)。请先升级服务端再使用单版本分享。

本地体验先运行 `npm ci` 安装服务端路径生成依赖，再运行 `OWNER_TOKEN=dev-pass AI_TOKEN=dev-ai npm run dev`，仅限开发环境。另开终端配置 AGENT_DOCS_URL 和 AGENT_DOCS_TOKEN 后，按照 [CLI 示例](docs/ARCHITECTURE.md)发布 HTML。
