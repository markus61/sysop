---
type: Documentation
title: Getting started
description: From a fresh `apt install` of the sysop package to the first documented machine and the daily workflow (prompt, answer, root hand-over, viewer). Read it first; Install and Packaging have the details.
tags: [documentation, getting-started, sysop, install, workflow]
status: draft
generated: { by: opencode/claude-sonnet-5-5, at: 2026-12-07T20:30:00Z }
---

# Overview

sysop lets an AI agent (OpenCode) document and maintain one machine. The agent
works without root: it reads the system, writes the documentation in `bundle/`
and writes **scripts**. You review each script and run it as root with
`sysop --sudo`. Every run has an undo and a ledger entry.

# 1. Install

```bash
sudo apt install ./sysop_<version>_all.deb
```

The package creates the `sysop` service account, the project directory
`/usr/local/share/sysop`, the state directory `/var/lib/sysop-state` and the
OpenCode server password, adds you to group `sysop` and installs and enables the
two services below. **Log in again** so the group applies.

| Service | Purpose | Starts when |
|---------|---------|-------------|
| `sysop-opencode.service` | The agent server on `127.0.0.1:4096` | `/usr/local/bin/opencode` exists |
| `sysop-okn-view.service` | Browser view of the bundle on `http://127.0.0.1:9999/bundle/` | `/usr/local/bin/okn` and the project's `bundle/` exist |

# 2. Install the two tools the package does not ship

As root, system-wide (details in [Install](/documentation/install.md) and [okn](/documentation/okn.md)):

- `okn`: `curl -fsSL https://openknowledge.sh/install | OPENKNOWLEDGE_INSTALL_DIR=/usr/local/bin bash`
- `opencode`: from <https://opencode.ai> into `/usr/local/bin`.

Then log the service account in to a model provider once:
`sudo -u sysop -H opencode auth login`.

# 3. Create the project

```bash
sysop-init                       # /usr/local/share/sysop, needs group sysop
cd /usr/local/share/sysop && make check
sudo systemctl restart sysop-opencode.service sysop-okn-view.service
```

`make check` must pass on the empty skeleton. Check the services with
`systemctl status sysop-opencode.service` and `curl -sI http://127.0.0.1:9999/bundle/`.

# 4. Document the machine

```bash
sysop "Follow INIT.md and document this machine"
```

The agent scans the machine read-only and writes the machine facts, your user
file, inventories and **findings** (things that are wrong or risky). Watch it in
the viewer. Re-run it later to refresh.

# 5. Daily workflow

| You want | You do |
|----------|--------|
| Ask or request something | `sysop "<prompt>"` (continues the last session; `sysop --new "<prompt>"` starts a fresh one) |
| Answer a question of the agent | the reply ends with `Needs answer: sysop --answer "<your choice>"`: run that |
| Let the agent change the machine | the agent writes a script and an undo into `scripts/` and ends with `Needs root: sysop --sudo`. Run it: you see the script and its undo, confirm, and root runs it. The result goes back to the agent, which verifies and documents it |
| Roll back | `sysop --sudo --undo` (repeat to walk back further) |
| See the scripts | `sysop --sudo --list` |
| Look things up | `kb findings open high`, `kb find "<query>"`, `kb resolutions "<query>"` |

The agent never runs `sudo`; it cannot get root. Read the script before you
confirm: that review is the safety mechanism.

# 6. Update

`sudo apt install ./sysop_<newer>_all.deb`, then, with a clean `git status`,
`sysop-init --update` refreshes the files that belong to the package in your
project (`git diff` shows the change). Your findings, resolutions, scripts and
machine facts are never touched; files listed in `.sysop-keep` are kept, and
replaced files are backed up in `.sysop-update/`.

# Troubleshooting

| Symptom | Fix |
|---------|-----|
| `sysop-opencode.service is not running` | `opencode` is missing, or: `systemctl status sysop-opencode.service`, `journalctl -u sysop-opencode.service` |
| `sysop-init: cannot write to ...` | not in group `sysop` yet: log in again, or `newgrp sysop` |
| Agent answers with an authentication error | model login missing: `sudo -u sysop -H opencode auth login` |
| `make check`: `okn: command not found` | install `okn` system-wide |
| Viewer not reachable | `sudo systemctl restart sysop-okn-view.service` (it needs `okn` and the project's `bundle/`) |

Further reading: [Install](/documentation/install.md), [sysop](/documentation/sysop.md), [kb](/documentation/kb.md), [Packaging](/documentation/packaging.md).
