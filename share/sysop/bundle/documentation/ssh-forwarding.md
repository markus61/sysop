---
type: Documentation
title: SSH forwarding
description: "Use SSH local port forwarding to reach loopback-only sysop services (OpenCode server and okn viewer) from another machine."
tags: [documentation, ssh, forwarding, remote, opencode, okn]
status: draft
generated: { by: opencode/claude-opus-5-5, at: 2026-12-08T00:00:00Z }
---

# Overview

Some services listen only on loopback. To use them from another machine, forward the ports over SSH instead of exposing the services on a network interface.

# Services

| Service | Local address on the host | Purpose | Notes |
|---------|---------------------------|---------|-------|
| `sysop-opencode.service` | `127.0.0.1:4096` | OpenCode server used by `sysop` | `/` serves the web UI; `/api` requires the server password (see [Sysop remote](sysop-remote.md)). |
| `sysop-okn-view.service` | `127.0.0.1:9999` | OpenKnowledge bundle viewer (`okn view`) | Loopback only, no token; browse the bundle at `/bundle/`. |

# Forward with SSH

Run on your local machine (replace `<user>@<host>` with the SSH target):

```bash
ssh -N \
  -L 4096:127.0.0.1:4096 \
  -L 9999:127.0.0.1:9999 \
  <user>@<host>
```

Then open locally:

- OpenCode: `http://127.0.0.1:4096/` (API calls still need the server password)
- okn viewer: `http://127.0.0.1:9999/bundle/`

Use different local ports if they are already in use, e.g. `-L 14096:127.0.0.1:4096`.

# Notes

- Keep the SSH session running while you use the forwarded ports.
- Do not bind these services to non-loopback addresses just for remote access; the services are configured for loopback.
- Do not copy the OpenCode server password into the repository or logs.
