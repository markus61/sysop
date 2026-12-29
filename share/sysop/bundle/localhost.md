---
type: Machine
title: localhost machine facts
description: Cache of machine-specific facts (purpose, hardware, OS, network interfaces, privilege model, tracked config). Still the empty stub from sysop-init, to be filled by running INIT.md.
tags: [machine, cache]
status: draft
generated: { by: sysop-init/@VERSION@, at: @STAMP@ }
---

# Overview

Not documented yet. This file is the stub that `sysop-init` writes. An agent
that finds it must follow `INIT.md` (sysop agent package) before any other work: it
scans this machine read-only and replaces this file with the machine facts.

# Verify

```bash
hostnamectl --static
```
