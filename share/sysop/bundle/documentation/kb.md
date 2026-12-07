---
type: Documentation
title: kb (bundle reader and checker)
description: What kb is, how it differs from okn, its commands, where it is installed (system-wide, no longer bin/kb in each project) and what it checks. Required reading for anyone who installs or changes the sysop package.
tags: [documentation, kb, tools, install]
status: draft
generated: { by: opencode/claude-sonnet-5-5, at: 2026-12-07T17:30:00Z }
---

# Overview

`kb` is a bash helper around [okn](/documentation/okn.md). It gives agents a
token-efficient way to read the bundle (Markdown output, budgets, no JSON unless a script asks for it)
and implements the one check okn cannot do: the links between findings,
resolutions, scripts and ledger runs. `AGENTS.md` starts every
session with `kb context`.

It was `bin/kb` in each project, copied there by `sysop-init`. It is now **one
system-wide command**, `/usr/local/bin/kb`, the same on every account. Projects
no longer carry a copy, and `make check` and the commit hook call `kb`. `kb help`
is the reference; the summary:

| Command | Effect |
|---------|--------|
| `kb context [--full]` | Machine file, user file and agent file, without frontmatter and Verify sections |
| `kb index`, `kb read <path>` | Router, one exact file |
| `kb find`, `explore`, `sources`, `resolutions <query> [budget]` | Budgeted search (default 600 tokens); resolved findings hidden unless `--resolved` or `--only-resolved` |
| `kb findings [tag ...]` | Findings that carry all the tags (`open`, `high`, an area) |
| `kb json`, `kb text` | Scripts only: raw search JSON and back to Markdown |
| `kb validate` | `okn validate` on the bundle |
| `kb check` | Every resolved finding links its resolution and is listed in its `# Runs`; every Resolution has `# Runs` (root scripts: a row or "Not run yet"); every sysop ledger run has its stamp in the resolution |

# Where it lives

| Item | Value |
|------|-------|
| Path | `$PREFIX/bin/kb` (`/usr/local/bin/kb` or `/usr/bin/kb`), installed by the package |
| Needs | `bash`, `jq`, [okn](/documentation/okn.md) |
| Bundle | `OKF_BUNDLE` (path or registry key, default `localhost`). Set system-wide in `/etc/environment`, so `kb` works from any directory. |
| Ledger | `SYSOP_LEDGER`, else `applied.tsv` in `$SYSOP_STATE_DIR`, else `${XDG_STATE_HOME:-~/.local/state}/sysop` (the same place `sysop` uses) |
| Installed by | the package (`make install`, `.deb`): [Install](/documentation/install.md). Root-owned, mode 755 |

Because `kb` is outside the repository, it is no longer versioned with a
project. Its source of truth is the sysop package; the project only documents it
here. Changing `kb` changes every project on the machine at once.

# Requirement: documentation

`kb` and `okn` are tools every agent depends on, so their pages are part of every
project: `bundle/documentation/kb.md` and `bundle/documentation/okn.md`. The
package ships both with `install.md`, `packaging.md` and `sysop.md`, and `sysop-init --update`
replaces them. A change to the command set of either tool must change its page in
the same commit.

# Verify

```bash
command -v kb; stat -c '%U:%G %a %n' /usr/local/bin/kb
kb help | head -3
cd /tmp && kb check                    # works from any directory
bash -n /usr/local/bin/kb
```

# Documented in

[Install](/documentation/install.md), [okn](/documentation/okn.md)
