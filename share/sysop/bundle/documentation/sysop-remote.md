---
type: Documentation
title: Sysop remote
description: "How sysop uses the local OpenCode server (sysop-opencode.service) for agent runs and for returning root-run results."
tags: [documentation, sysop, opencode, server, remote]
status: draft
generated: { by: opencode/claude-opus-5-5, at: 2026-12-08T00:00:00Z }
---

# Overview

`sysop` does not talk to a random local OpenCode process. It talks only to the OpenCode server provided by `sysop-opencode.service`.

# Server

The service runs `opencode serve` on `127.0.0.1:4096` as the `sysop` service account, with working directory `$SYSOP_PATH` (default `/usr/local/share/sysop`). It is a systemd unit with `NoNewPrivileges=yes`, so agents running in that service cannot gain root.

- Web UI: `http://127.0.0.1:4096/` (loopback only).
- API: requires the password from the service account's `server.env` (outside `/etc`; never printed or committed).
- Model credentials are separate from the human user's OpenCode credentials; prompts fail until `opencode auth login` is run as the service account.

# How sysop uses it

Before agent runs and before posting `--sudo` results, `sysop` checks that the service is active and answers on its configured host/port. Agent runs use `opencode run --server <url>`. After a root script run, `sysop` posts the result back to the script's `SESSION_ID` session through the server API.

The server location is derived from the service unit (`SYSOP_SERVICE_UNIT`, default `sysop-opencode.service`); see [sysop](sysop.md).

# Access notes

The server listens on loopback only. Remote access, if needed, should be done with an explicit secure tunnel/proxy and must not expose the unauthenticated UI/API directly. For SSH port forwarding (OpenCode and okn viewer), see [SSH forwarding](ssh-forwarding.md). Do not copy the server password into the repository or logs.
