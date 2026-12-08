---
type: Documentation
title: Interactive agents
description: "How interactive and non-interactive agent sessions work in a sysop project, and how to answer questions in each mode."
tags: [documentation, agents, interactive, sysop, opencode]
status: draft
generated: { by: opencode/claude-opus-5-5, at: 2026-12-08T00:00:00Z }
---

# Overview

Agents follow `AGENTS.md` plus an agent-specific file selected by `AI_AGENT` (`kb context` prints it). The main difference is whether the user can answer while the agent is running.

# Interactive sessions (OpenCode)

When `AI_AGENT=opencode` (the default for OpenCode UI/TUI sessions), the user is present and can answer questions through the `question` tool. Use it only when a decision is needed and no safe default exists.

# Non-interactive sessions (sysop)

When `AI_AGENT=sysop` (started by the `sysop` wrapper), nobody can answer during the run. Do not call the `question` tool. Ask in plain text, number options, mark the recommendation, end with `Needs answer: sysop --answer "<choice>"`, then stop. The user replies with `sysop --answer`.

See [sysop](sysop.md).

# Root handling

Both modes use the same root model: no direct `sudo`; hand over reviewed scripts with `sysop --sudo`. See `AGENTS.md`, "Root privileges".
