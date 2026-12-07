---
type: Agent
title: Agent opencode
description: Rules for OpenCode sessions started from the UI or TUI (AI_AGENT=opencode), with a pointer to the root handling in AGENTS.md. Nothing else is specific yet. Printed by kb context when AI_AGENT=opencode.
tags: [agent, opencode]
status: stable
generated: { by: opencode/claude-sonnet-5-5, at: 2026-12-07T14:00:00Z }
---

# Overview

You run in an interactive OpenCode session (`AI_AGENT=opencode`, the default when
nobody sets it). The user is at the screen and can answer questions with the
`question` tool. These rules extend `AGENTS.md`; every instruction there still
applies. Root handling is defined only in `AGENTS.md`, "Root privileges".
