---
type: Documentation
title: OpenCode
description: OpenCode is deprecated for sysop; use the Pi-based workflow instead.
tags: [documentation, deprecations, opencode, tools]
status: deprecated
superseded_by: /documentation/sysop.md
generated: { by: "pi/gpt-6.1-sol", at: "2026-12-14T18:06:09Z" }
sources:
  - id: decision
    resource: "User instruction in the sysop maintenance conversation on 2026-12-14"
    title: OpenCode and okn are deprecated
  - id: install
    resource: /documentation/install.md
    title: Pi installation and migration guide
---

OpenCode is deprecated for sysop.[^decision] Use the Pi-based [sysop workflow](../sysop.md) instead.[^install]

# Migration

The package no longer ships OpenCode configuration, agent rules or service payloads. Installation removes the retired package payloads, not installed system services. Existing project copies of `opencode.jsonc` and `bundle/agents/opencode.md` are not automatically deleted because they may contain local changes; review them before removal. Deprecation does not establish whether OpenCode is still installed on a particular machine.[^install]

[^decision]: User instruction: “currently opencode and okn tools are deprecated.”
[^install]: [Installation and migration guide](../install.md).
