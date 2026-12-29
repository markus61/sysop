---
type: Documentation
title: kb (bundle reader and checker)
description: How kb reads bundle files, delegates discovery to the OKF consumer scanner, and checks finding and resolution links without a registry or search engine.
tags: [documentation, kb, tools, install]
status: draft
generated: { by: "pi/gpt-6.1-sol", at: "2026-12-19T15:44:48Z" }
sources:
  - id: kb-help
    resource: "kb help output and bin/kb implementation from the sysop package"
    title: kb command-line contract
  - id: scanner
    resource: "okf-consume skill scripts/scan.py and SKILL.md"
    title: OKF consumer discovery and trust rules
  - id: install
    resource: /documentation/install.md
    title: sysop installation requirements
---

# Overview

`kb` is a filesystem reader and adapter to the OKF skills, installed once at
`$PREFIX/bin/kb` alongside `sysop`. It does not need `okn`, a bundle registry or
a search engine. Discover concepts, inspect relevant indexes, then read only
the selected documents.[^kb-help][^scanner]

| Command | Effect |
|---------|--------|
| `kb context [--full]` | Machine file, current user file and optional `agents/$AI_AGENT.md`; default omits frontmatter and Verify sections; `--full` keeps them |
| `kb index` | Exact root router |
| `kb read <path>` | Exact bundle-contained file; a leading `/` is relative to the bundle root; traversal and symlink escapes are rejected |
| `kb scan [filters]` | Forward the consumer scanner's filters, including `--type`, `--tag`, `--grep`, `--current`, `--stale`, `--deprecated`, `--unverified`, `--now` and `--json` |
| `kb findings [tag ...]` | Scanner-backed Finding inventory matching all supplied tags, case-insensitively |
| `kb resolutions [query]` | Scanner-backed Resolution inventory, optionally matching a literal substring; no token budget |
| `kb validate` | Run the generator skill's OKF validator |
| `kb check` | Validate, then check root run counts and reciprocal links between resolved findings and resolutions |

These are the package's command contracts; `kb help` is the reference.[^kb-help]

# Discovery and trust

`scan.py` returns concept IDs, paths, types, titles, descriptions, tags, trust
tiers, lifecycle status and freshness. `--grep` is a case-insensitive literal
substring match across the path, title and full file. Results are inventories,
not ranked sections. There are no token budgets, section snippets or link
expansion. `--current` includes `stable` and `draft` concepts, even if stale or
tagged `resolved`. No resolved-state filter is applied implicitly.[^scanner]

Use `kb findings open high` to narrow findings, or `kb scan --type Finding
--tag resolved` to locate closed ones. Open selected files before answering;
compact context omits the metadata needed to judge trust. Follow `okf-consume`
for trust, freshness, provenance and conflict handling.[^kb-help][^scanner]

```bash
kb scan --grep "firewall"
kb scan --type Resolution --grep "firewall"
kb scan --deprecated
kb scan --json                 # .concepts[], not the old .sources[]
kb read system/security.md
```

# Configuration

| Setting | Meaning |
|---------|---------|
| `OKF_BUNDLE` | Directory only, relative to the caller's working directory when not absolute; defaults to `$SYSOP_PATH/bundle` if `SYSOP_PATH` is set, otherwise `./bundle` |
| `OKF_SCANNER` | Scanner script override; default is the bundle distribution's `okf/scan.py` |
| `OKF_VALIDATOR` | Validator script override; default is the bundle distribution's `okf/validate.py` |

Reads and `kb check` do not require the scanner; `kb check` needs the validator. Discovery needs Python 3.9+,
PyYAML and the scanner; `kb findings` also uses `jq`. Validation needs the
validator. Missing scripts produce actionable errors rather than falling back
to legacy tools. Use an absolute `OKF_BUNDLE` to work from any directory.[^kb-help][^install]

# Migration

The commands `find`, `explore`, `sources`, `json` and `text` are retired and fail
with migration guidance. Replace their use with `kb scan --grep <text>`, inspect
relevant indexes, and `kb read <path>`. Scripts should use `kb scan --json` and
its `.concepts[]` metadata, not the former search `.sources[]` schema.
`kb resolutions` no longer accepts a budget. Bundle registry keys are not
supported: replace `OKF_BUNDLE=localhost` with the actual directory path.[^kb-help]

The deprecated [okn integration](deprecations/okn.md) is not needed.
Every bundle retains the [deprecations section](deprecations/index.md).
The package refreshes this guide with `sysop-init --update`.[^install]

# Verify

```bash
kb help
kb context --full
kb scan --type Documentation
kb validate
kb check
```

[^kb-help]: `bin/kb` implementation and `kb help` in this package.
[^scanner]: `okf-consume/SKILL.md`, `references/trust.md` and `scripts/scan.py` in the installed consumer skill.
[^install]: [Installation requirements and skill configuration](install.md).
