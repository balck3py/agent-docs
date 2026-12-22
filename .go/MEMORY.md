# Workspace Memory

Durable folder-level knowledge (project aliases, agreed domain terms, workspace rules, environment gotchas).
Updated deliberately; distinct from DECISIONS.md (task evolution history).
Never store secrets, tokens, passwords, or sensitive credentials here.

## Project Aliases & Terms

<!-- Example: - `web`: `./frontend-app` (React + Vite) -->
<!-- Example: - `Prescription`: immutable domain aggregate in Billing context -->

## Workspace Rules

<!-- Example: - Always build Release config before running integration tests -->

## Environment & Gotchas

<!-- Example: - Local DB runs on port 5433 -->

## Deferred Optimizations (Backlog)

- 并行 Agent 性能剖析与优化（API 往返、缩略图并发加载、大文档滚动帧率）：当前不实施，触发条件为单库文档数 > 100 或 P95 API 延迟 > 500ms 时启动（参考 OpenAI Intelligent UI 并行 Codex profiling 实践）。
