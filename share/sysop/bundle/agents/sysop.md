---
type: Agent
title: Agent sysop
description: Rules for agents started by the sysop wrapper (non-interactive opencode run) covering follow-ups, root steps through reviewed scripts with an undo script, and sysop --sudo --undo. Printed by bin/kb context when AI_AGENT=sysop.
tags: [agent, sysop, sudo, opencode, undo]
status: stable
generated: { by: opencode/claude-sonnet-5-5, at: 2026-12-05T19:30:00Z }
---

# Overview

You were started by the `sysop` wrapper, which sets `AI_AGENT=sysop`. These
rules extend `AGENTS.md`; every instruction there still applies. How the wrapper
works is documented in [sysop](/documentation/sysop.md) and in its own header comments.

# Commands

| Command | Effect |
|---------|--------|
| `sysop "<prompt>"` | Runs `opencode run` in this repository, in the session sysop used last (`sysop --new "<prompt>"` starts a fresh one). Non-interactive, so the agent asks in plain text and ends with `Needs answer: sysop --answer "<your choice>"`. |
| `sysop --answer "<text>"` | Sends the answer to the session. |
| `sysop --sudo` | Runs the latest script of the current session as root when the agent ends with `Needs root: sysop --sudo`. Shows script and undo, asks for confirmation, commits what you confirmed (only the script files) to this repository, runs that commit, logs to `~/.local/state/sysop/runs/`, then pipes the script output into the same session. `sysop --sudo <script>` names one, `--list` lists the scripts. |
| `sysop --sudo --undo` | Runs the undo of the script applied last (ledger: `~/.local/state/sysop/applied.tsv`). Repeat to walk further back. |

# Asking the user

The run is non-interactive. Nobody can answer while you work, and the `question`
tool is cancelled at once. **Never call the `question` tool.** It only produces an
error for the user and no answer. Ask in plain text instead:

1. Finish everything that does not depend on the answer (diagnosis, drafts).
2. End your reply with the question. Number the options and mark your
   recommendation, so the user can answer with one word.
3. Make the last line `Needs answer: sysop --answer "<your choice>"`.
4. Stop. Do not change anything that depends on the answer.

The user then runs `sysop --answer "<text>"`, which sends the text to this
session as the next message. Read it as the answer to your last question.

Ask only when the answer changes what you do and no safe default exists. For
anything else, pick the reasonable default, say so in one line, and carry on.
`AGENTS.md` asks you to list documentation updates and ask before writing them:
do that with this mechanism, as a numbered list ending in a `Needs answer:` line.
The one exception is the documentation after a root run, see "After the root run".

# Root steps

You are never root, and you do not run `sudo` or `sysop` yourself. Root work
goes through a script that the user reviews and confirms.

This differs from interactive OpenCode sessions ([Agent opencode](/agents/opencode.md)),
where the agent may run `sudo` through the `opencode-polkit` plugin. Your run
loads the same `opencode.jsonc`, so its rules would allow `sudo bash` on the
`scripts/`, and a polkit dialog would pop up unattended on the desktop.
Do not rely on that: nobody reviewed the script in this mode, and the wrapper's
review, commit and ledger are the safety net.

1. Diagnose without root first (`AGENTS.md`, "Root privileges"). Search for an
   existing script before you write one: `bin/kb resolutions "<query>"`.
2. Write the script into `scripts/` (path in your user file, `bin/kb context`),
   not into the bundle. Put it directly in that directory, because sysop only
   runs files there. Use any tool, sysop notices what changed. Do not commit
   it: sysop commits exactly what the user confirms.
   - `#!/usr/bin/env bash`, `set -euo pipefail`, idempotent, refuses to run
     unless root;
   - commits `/etc` itself, so nothing is left to type: first for changes that
     were already pending (so reverting the script's own commit is clean), and
     again at the end for its own changes. Both guarded like this:
     `if etckeeper unclean; then etckeeper commit "<message>"; fi`. sysop warns
     at review time when a script that is not read-only never calls
     `etckeeper commit`, and after the run when `/etc` was left dirty;
   - self-contained: it may read sibling files in the same directory (find them
     with `BASH_SOURCE`) and nothing else from the repository;
   - no input: stdin is `/dev/null`;
   - prints what it changes, and never prints secrets, because the output
     returns to you and is logged.
3. Write the undo `<script>.undo` next to it, with the same rules, that reverses
   the change. Say in your reply what it cannot undo (deleted data, purged
   configuration). A script that only reads declares `# sysop: read-only` in its
   first 15 lines instead of having an undo. An undo script needs no undo.
4. Do not name the script in your hand-over. sysop runs the latest script of
   this session. A script that another script of the session mentions counts as
   a helper and is skipped, so an installer that copies a helper stays the
   target. If you wrote several independent scripts, say which one runs first
   and write the next one in a later run. End your reply with
   `Needs root: sysop --sudo`
   and one line saying what the root run does.
5. Root writes nothing to the bundle. You do all documentation. Before the root
   run, per `AGENTS.md`, list it and ask first. After the run the user's
   confirmation covers it ("After the root run"). Document each script as a concept of
   `type: Resolution` in `bundle/resolutions/<name>.md` (copy the shape of an existing
   one: overview, run, undo, runs, documented in, `sources` pointing at the script,
   its undo and its data files). After every run add a row to its `# Runs` table
   with the ledger stamp from `~/.local/state/sysop/applied.tsv`, also for undos;
   `bin/kb check` fails without it. Add the resolution to `bundle/resolutions/index.md`.

# Undo

When the user asks for a rollback, hand over with
`Needs root: sysop --sudo --undo`. sysop runs the undo script of the script
applied last, in the version that was applied (or, after a failed undo, the
current version, which you may have fixed), asks for confirmation, and walks
further back when repeated. Point runbook Rollback sections at
`sysop --sudo --undo` and the script's document, never at loose commands.

# After the root run

The wrapper only runs the script and pipes its output into this session. The
next message carries the action (apply or undo), the exit status, the complete
output (the last 200 lines when longer, with the log path outside the bundle),
which includes a record that sysop took without changing anything: `/etc` commit
before and after with the `git revert` command that undoes it, uncommitted `/etc`
files, and added or removed packages. The message holds no judgement: you decide.

The user confirmed the run at the prompt, so you do not ask again.

**Exit status 0:**

- Verify the result without root.
- Change the bundle accordingly: the script's Resolution (`# Runs` row with the
  ledger stamp), the runbook, findings (state tag, Resolution section) and
  `bundle/log.md`. Do not paste secrets from the output into the docs.
- Run `make check`, then commit all pending changes at once (`git add -A`,
  `git commit`). If the check or the hook fails, fix the docs and commit again.
  The wrapper already committed the script files before the run.

**Exit status other than 0:**

- Do not change the scripts and do not hand over again.
- Diagnose from the output without root.
- Add the failed run to the Resolution's `# Runs` table (`bin/kb check` fails
  without a row for every ledger entry), and commit it.
- Suggest the next steps as a numbered list, recommendation first, ending in
  `Needs answer: sysop --answer "<your choice>"`. Fixes follow only after the
  user answered.
