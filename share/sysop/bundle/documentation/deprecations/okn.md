---
type: Documentation
title: okn
description: okn is retired from sysop in favor of direct bundle reads and the OKF consumer scanner, without registry support.
tags: [documentation, deprecations, okn, tools]
status: deprecated
superseded_by: /documentation/kb.md
generated: { by: "pi/gpt-6.1-sol", at: "2026-12-14T18:16:15Z" }
sources:
  - id: decision
    resource: "User instruction in the sysop maintenance conversation on 2026-12-14"
    title: OpenCode and okn are deprecated
  - id: replacement
    resource: /documentation/kb.md
    title: Filesystem reader and consumer scanner
---

`okn` (`openknowledge`) is deprecated.[^decision] sysop has removed all runtime uses: reading, discovery, root lookup and project initialization no longer invoke it.[^replacement]

# Replacement and migration

Use [kb](../kb.md) for direct reads and the `okf-consume` scanner for concept discovery and trust metadata. Validation uses the `okf-generate` validator. Set `OKF_BUNDLE` to an actual directory, not the former `localhost` registry key; no bundle registration is needed.[^replacement]

Ranked, token-budgeted section search and link expansion are not replaced. `kb find`, `explore`, `sources`, `json` and `text` are retired; use scan → indexes → read. `kb scan --json` returns `.concepts[]`, not the former search `.sources[]`. `kb resolutions [query]` is an inventory without budgets.[^replacement]

# Remaining dependencies

There are no remaining sysop dependencies on `okn`. This does not establish whether other applications on a machine still need it. The package does not uninstall a separately installed binary, delete its registry or stop old viewer services. Review those separately before removal. The [historical reference](../okn.md) is not current setup advice.[^replacement]

[^decision]: User instruction: “currently opencode and okn tools are deprecated.”
[^replacement]: [kb command contracts and migration](../kb.md).
