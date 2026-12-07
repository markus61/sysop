---
type: Documentation
title: okn (OpenKnowledge CLI)
description: What okn is, which of its commands the sysop tooling uses (validate, search, list, view, connect), why it must be installed system-wide and how to check it. Required reading for anyone who installs or changes the sysop package.
tags: [documentation, okn, openknowledge, tools, install]
status: draft
generated: { by: opencode/claude-sonnet-5-5, at: 2026-12-07T17:30:00Z }
---

# Overview

`okn` (`openknowledge`) is the command-line tool for OKF bundles (Open Knowledge
Format, here 0.2). The bundle in `bundle/` is read and validated only through it.
Nothing in the sysop tooling parses the bundle itself: [kb](/documentation/kb.md)
is a thin wrapper around `okn search`, `okn list` and `okn validate`.

`okn` is not a Debian package and the sysop package does not ship it. It is a
**requirement** ([Install](/documentation/install.md)), and so is this page: a
project without a current `okn` page is incomplete.

# Where it lives

| Item | Value |
|------|-------|
| Binary | `/usr/local/bin/openknowledge` (root-owned, 755) and the symlink `/usr/local/bin/okn`, installed system-wide (as root, `curl ... OPENKNOWLEDGE_INSTALL_DIR=/usr/local/bin`) |
| Version | 0.13.0 (`okn version`) |
| Registry | per user, `~/.config/openknowledge/registry.json`. The bundle is registered as `localhost`. |
| Needed by | `kb`, `make check`, the pre-commit hook, the `okn view` service (optional), for every account that works in a project: the human user and the `sysop` service account |

It must not live only in one user's `~/.local/bin` (the installer's default): the
`sysop` service account and other accounts would not find it, and `kb` and the
commit hook would fail with `okn: command not found`.

# Commands the sysop tooling uses

| Command | Used by | Purpose |
|---------|---------|---------|
| `okn validate <bundle>` | `make check`, hook | OKF validation of the bundle |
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
okn validate /usr/local/share/sysop/bundle
```

# Documented in

[Install](/documentation/install.md), [kb](/documentation/kb.md)
