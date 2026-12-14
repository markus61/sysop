---
type: Documentation
title: kb (bundle reader and checker)
description: What kb is, how it differs from okn, its commands, where it is installed (system-wide, no longer bin/kb in each project) and what it checks. Required reading for anyone who installs or changes the sysop package.
tags: [documentation, kb, tools, install]
status: draft
generated: { by: "pi/gpt-6.2-sol", at: "2026-12-14T16:45:23Z" }
sources:
  - id: kb-help
    resource: "kb help output from the sysop package"
    title: kb command-line help
  - id: install
    resource: /documentation/install.md
    title: sysop installation requirements
---

# Overview

`kb` is a bash helper around [okn](/documentation/okn.md). It gives agents a
token-efficient way to read the bundle (Markdown output, budgets, no JSON unless a script asks for it)
and implements the one check okn cannot do: the links between findings,
resolutions and root script run counts. `AGENTS.md` starts every
session with `kb context`.

It was `bin/kb` in each project, copied there by `sysop-init`. It is now **one
system-wide command**, `/usr/local/bin/kb`, the same on every account. Projects
no longer carry a copy, and `make check` and the commit hook call `kb`. `kb help`
is the reference; the summary:

| Command | Effect |
|---------|--------|
| `kb context [--full]` | Machine file, user file and agent file, without frontmatter and Verify sections |
| `kb index`, `kb read <path>` | Router, one exact file |
| `kb find`, `explore`, `sources <query> [budget]` | Budgeted search (default 600 tokens; `sources` lists locations); resolved findings are hidden unless `--resolved` or `--only-resolved` is given.[^kb-help] |
| `kb resolutions <query> [budget]` | Budgeted search restricted to `type: Resolution`; does not accept resolved-state flags.[^kb-help] |
| `kb findings [tag ...]` | Findings that carry all the tags (`open`, `high`, an area) |
| `kb json`, `kb text` | Scripts only: raw search JSON and back to Markdown |
| `kb validate` | Run the `okf-generate` skill's Python validator on the bundle directory.[^install] |
| `kb check` | Every root script concept has a run count (`runs: N`, kept by `sysop --sudo`; older concepts: a `# Runs` row or "Not run yet"); every resolved finding links its resolution, which links the finding back |

[^kb-help]: `kb help` lists the search commands and which accept resolved-state flags.

# Where it lives

| Item | Value |
|------|-------|
| Path | `$PREFIX/bin/kb` (`/usr/local/bin/kb` or `/usr/bin/kb`), installed by the package |
| Needs | `bash`, `jq`, [okn](okn.md); for validation, Python 3.9+, PyYAML and the skill validator.[^install] |
| Bundle | `OKF_BUNDLE` (path or registry key, default `localhost`). Set system-wide in `/etc/environment`, so `kb` works from any directory. |
| Installed by | the package (`make install`, `.deb`): [Install](/documentation/install.md). Root-owned, mode 755 |

[^install]: [Install](install.md) lists the validator's default location and `OKF_VALIDATOR` override.

Because `kb` is outside the repository, it is no longer versioned with a
project. Its source of truth is the sysop package; the project only documents it
here. Changing `kb` changes every project on the machine at once.

# Requirement: documentation

`kb` and `okn` are tools every agent depends on, so their pages are part of every
project: `bundle/documentation/kb.md` and `bundle/documentation/okn.md`. The
package ships both with `install.md` and `sysop.md`, and `sysop-init --update`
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
