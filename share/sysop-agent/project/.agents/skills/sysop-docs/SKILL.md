---
name: sysop-docs
description: Write, search and commit the documentation of a machine administered with sysop, an OKF bundle in bundle/ read with kb. Covers kb scan filters, citing concepts, the states and links of findings and resolutions, kb check, and commits in the project repository. Use before writing to bundle/, opening, accepting or resolving a finding, committing bundle or script changes, or auditing the bundle for stale or unverified concepts.
---

# Documentation of a sysop project

`bundle/` and `scripts/` below are directories of the sysop project (`$SYSOP_PATH`), not of this skill. `AGENTS.md`, "Documentation", says when to ask before writing.

## Writing

- Keep instructions concise and specific to local system administration. Place OKF 0.3 documents under `bundle/`. Run `kb check` (OKF validation plus finding, resolution and run-count links).
- The rules and the template here cover normal edits. Load the `okf-generate` skill only to migrate or repair a bundle, to record a human verification, or for an Attested Computation.
- Write only what a source supports, and list it in `sources` (`id`, `resource`, `title`). A footnote `[^id]` needs a source with that `id` and a definition `[^id]: <text>`. Never invent a `verified` entry.
- When the meaning of a concept changes, set `generated` to yourself and the current UTC time. Keep unknown keys, `verified` entries and text you did not have to change.
- Link concepts from the bundle root, `[title](/findings/<name>.md)`, and only if they exist. A retired concept stays, with `status: deprecated`.
- Add a new concept to the `index.md` of its directory as `* [Title](<name>.md) - <description>`, without its state or severity, and replace a "None yet" line. Record the change in `bundle/log.md` as `* **<Kind>**: <what>` under today's `## YYYY-MM-DD`, newest date first. Neither file gets frontmatter.

Finding, `bundle/findings/<name>.md`:

```markdown
---
type: Finding
title: <what is wrong>
description: <one or two sentences>
tags: [finding, <open|accepted|resolved>, <high|medium|low>, <area>]
status: stable
generated: { by: "pi/<model>", at: "<UTC time, 2026-01-31T12:00:00Z>" }
sources:
  - id: check
    resource: "Output of <command> on <host>, <date>"
    title: Live check
---

# Overview

<What was found, and when.>

# Evidence

`<command>` shows <result>.

# Impact

<What can happen.>

# Resolution

<Open: options. | Accepted: reason and who decided. | Resolved: what fixed it, with [title](/resolutions/<script>.md).>
```

Quote a `description` that contains a backtick or `: `.

## Finding things

`AGENTS.md` has the basics. `OKF_BUNDLE` is a directory path, never a registry key. `bundle/documentation/kb.md` describes `kb`.

1. **Locate:** `kb scan` delegates to the `okf-consume` skill's scanner (`OKF_SCANNER` overrides its path); it supports type/tag filters and trust/freshness audits, e.g. `kb scan --type Finding --tag open`. Results are inventories, not ranked, token-budgeted snippets. `--grep` is a literal case-insensitive substring match over the full file. `--current` includes stable/draft concepts even if stale or tagged resolved; it is not an open-findings filter.
2. **Verify:** Open only the relevant concepts directly with your read tool; inventory metadata is for discovery, not verification. When answering from the bundle, follow `okf-consume` if available. Cite the supporting concepts and report their provenance, trust tier, lifecycle status and freshness.
3. Scripts are not in the bundle. They live in the `scripts/` directory of this repository, outside `bundle/` (path in `users/<login>.md`), and are documented in `bundle/resolutions/` as concepts of `type: Resolution`. Discover only those with `kb resolutions "<text>"` or `kb scan --type Resolution --grep "<text>"`; there is no token budget. Open a script file only when running or changing it. Explanations for the human reader (the `sysop` wrapper, reference copies of other scripts) are `type: Documentation` in `bundle/documentation/`.
4. Findings (something wrong, risky or worth a decision) are concepts of `type: Finding` in `bundle/findings/`. State (`open`, `accepted`, `resolved`) and severity (`high`, `medium`, `low`) are tags. List them with `kb findings [tag ...]`, e.g. `kb findings open high`. Discovery does not implicitly hide resolved findings; select `open` or `resolved` tags explicitly. To close one, change its state tag and write its Resolution section. `resolved` always links the resolution that fixed it (`/resolutions/<name>.md`), and that resolution links the finding back. `accepted` gives the reason. `kb check` rejects a resolved finding without that link in both directions.
5. Use `bundle/log.md` only for history questions.

Use `kb scan --json` only for scripting (metadata in `.concepts[]`). The old search commands `find`, `explore`, `sources`, `json` and `text` are retired; do not use their flags or `.sources[]` schema.

## Commits

Commit user-verified changes to the bundle. A hook runs `kb check` before each commit. Another adds the trailer `Pi-Session: <id>` from `$PI_SESSION_ID`, so commit from your bash tool and never remove or invent that line. To find the session behind a change, use `git log --grep "Pi-Session: <id>"`. Scripts live in `scripts/` of this same repository: commit user-verified scripts there, never into `bundle/`.
