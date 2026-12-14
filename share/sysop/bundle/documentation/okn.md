---
type: Documentation
title: okn (OpenKnowledge CLI)
description: What okn is, which commands sysop uses, and how to make it available on your PATH. Required reading for anyone who installs or changes the sysop package.
tags: [documentation, okn, openknowledge, tools, install]
status: draft
generated: { by: "pi/gpt-6.2-sol", at: "2026-12-14T16:32:00Z" }
sources:
  - id: tooling
    resource: /documentation/install.md
    title: sysop installation requirements
---

# Overview

`okn` (`openknowledge`) provides reading, search and registry lookup for the
OKF 0.3 bundle. It is not the conformance validator: `make check`, the commit
hook and `kb validate` use the Python validator from the `okf-generate`
skill.[^tooling]

`okn` is not a Debian package and the sysop package does not ship it. It is a
**requirement** ([Install](/documentation/install.md)), and so is this page: a
project without a current `okn` page is incomplete.

# Where it lives

| Item | Value |
|------|-------|
| Binary | `/usr/local/bin/openknowledge` (root-owned, 755) and the symlink `/usr/local/bin/okn`, installed system-wide (as root, `curl ... OPENKNOWLEDGE_INSTALL_DIR=/usr/local/bin`) |
| Version | 0.13.0 (`okn version`) |
| Registry | per user, `~/.config/openknowledge/registry.json`. The bundle is registered as `localhost`. |
| Needed by | `kb` for reading, search and bundle lookup (including `kb check`), and the optional `okn view` service |

It must be on the calling user's `PATH`, or `kb` and the commit hook will fail
with `okn: command not found`. A user-local installation is sufficient for that
user; a system-wide installation makes it available to other users too. The
wrapper does not require a separate `sysop` service account.[^tooling]

[^tooling]: [Installation requirements](install.md), including the separate OKF validator.

# Commands the sysop tooling uses

| Command | Used by | Purpose |
|---------|---------|---------|
| `okn get <bundle> [path]` | `kb context`, `index`, `read` | Read exact files |
| `okn search <bundle> <query> --budget N --format markdown\|json` | `kb find`, `explore`, `sources`, `resolutions`, `json`, `text` | Budgeted, source-grounded retrieval |
| `okn list --json <bundle>` | `kb` (bundle root, findings, check) | Bundle structure |
| `okn view --no-browser <bundle>` | the `okn view` service (optional) | Local Markdown viewer, `http://127.0.0.1:9999/bundle/` |
| `okn connect <bundle> --as localhost` | `sysop-init`, INIT | Registers the bundle |

`okn --help` and `okn <command> --help` are the reference. `kb` accepts a path or
a registry key in `OKF_BUNDLE`, so a registration is optional where
`OKF_BUNDLE` is set ([sysop](/documentation/sysop.md)).

# Verify

```bash
command -v okn; okn version
ls -l /usr/local/bin/openknowledge /usr/local/bin/okn
okn list --json "$PWD/bundle"
```

# Documented in

[Install](/documentation/install.md), [kb](/documentation/kb.md)
