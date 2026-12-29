---
name: sysop-docs
description: Write, search and commit the documentation of a machine administered with sysop, an OKF bundle in bundle/ read with kb. Covers kb scan filters, citing concepts, the states and links of findings and resolutions, kb check, and commits in the project repository. Use before writing to bundle/, opening, accepting or resolving a finding, committing bundle or script changes, or auditing the bundle for stale or unverified concepts.
---

# Documentation of a sysop project

`bundle/` and `scripts/` below are directories of the sysop project (`$SYSOP_PATH`), not of this skill. `AGENTS.md`, "Documentation", says when to ask before writing.

## Writing

- Keep instructions concise and specific to local system administration. Place OKF 0.3 documents under `bundle/`. Run `kb check` (OKF validation plus finding, resolution and run-count links).

## Finding things

System docs live in `bundle/` (OKF 0.3). `OKF_BUNDLE` is a directory path, never a registry key; no bundle registration is needed. Do not preload the whole bundle. Use your read tool for Markdown; use `kb` (`bundle/documentation/kb.md`) for context, discovery and checks. If sysop supplies a KB command path, use it for those commands.

1. **Orient:** Open `index.md` under `OKF_BUNDLE` (default: `bundle/`) with your read tool, then open only the relevant sub-indexes.
2. **Locate:** If the indexes do not identify the files you need, use `kb scan --grep "<text>"`, then read selected concepts. `kb scan` delegates to the `okf-consume` skill's scanner (`OKF_SCANNER` overrides its path); it supports type/tag filters and trust/freshness audits, e.g. `kb scan --type Finding --tag open`. Results are inventories, not ranked, token-budgeted snippets. `--grep` is a literal case-insensitive substring match over the full file. `--current` includes stable/draft concepts even if stale or tagged resolved; it is not an open-findings filter.
3. **Verify:** Open only the relevant concepts directly with your read tool; inventory metadata is for discovery, not verification. When answering from the bundle, follow `okf-consume` if available. Cite the supporting concepts and report their provenance, trust tier, lifecycle status and freshness.
4. Scripts are not in the bundle. They live in the `scripts/` directory of this repository, outside `bundle/` (path in `users/<login>.md`), and are documented in `bundle/resolutions/` as concepts of `type: Resolution`. Discover only those with `kb resolutions "<text>"` or `kb scan --type Resolution --grep "<text>"`; there is no token budget. Open a script file only when running or changing it. Explanations for the human reader (the `sysop` wrapper, reference copies of other scripts) are `type: Documentation` in `bundle/documentation/`.
5. Findings (something wrong, risky or worth a decision) are concepts of `type: Finding` in `bundle/findings/`. State (`open`, `accepted`, `resolved`) and severity (`high`, `medium`, `low`) are tags. List them with `kb findings [tag ...]`, e.g. `kb findings open high`. Discovery does not implicitly hide resolved findings; select `open` or `resolved` tags explicitly. To close one, change its state tag and write its Resolution section. `resolved` always links the resolution that fixed it (`/resolutions/<name>.md`), and that resolution links the finding back. `accepted` gives the reason. `kb check` rejects a resolved finding without that link in both directions.
6. Use `bundle/log.md` only for history questions.

Use `kb scan --json` only for scripting (metadata in `.concepts[]`). The old search commands `find`, `explore`, `sources`, `json` and `text` are retired; do not use their flags or `.sources[]` schema.

## Commits

Commit user-verified changes to the bundle. The repository tracks only `bundle/` and `scripts/`; `sysop-init` sets that up and enables `kb check` before each commit. A hook adds the trailer `Pi-Session: <id>` from `$PI_SESSION_ID`, so commit from your bash tool and never remove or invent that line. To find the session behind a change, use `git log --grep "Pi-Session: <id>"`. Scripts live in `scripts/` of this same repository: commit user-verified scripts there, never into `bundle/`.

Only the project directory is the repository: run `git` from there, never `git -C ~`. `/etc` is tracked separately by etckeeper and needs root.
