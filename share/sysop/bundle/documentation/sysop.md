---
type: Documentation
title: sysop
description: The sysop wrapper that runs opencode in this project non-interactively, relays answers (--answer) and runs reviewed scripts in `scripts/` as root (--sudo, --sudo --undo, --list), with ledger, logs and feedback to the agent.
tags: [documentation, sysop, wrapper, opencode, sudo, undo]
status: stable
generated: { by: opencode/claude-sonnet-5-5, at: 2026-12-05T22:00:00Z }
sources:
  - id: script
    resource: file://@SYSOP_BIN@
    title: sysop
---

# Overview

User-level bash wrapper around `opencode run`. It is not part of the
`scripts/` directory and never runs as root itself (it refuses root).
It sets `AI_AGENT=sysop`, so `bin/kb context` prints the rules in
[Agent sysop](/agents/sysop.md), and it always starts in the repository
checkout. Its header comments and `sysop --help` are the short reference; this
page explains what it does and why, for the human reader, in enough detail that an agent can reproduce the behaviour.

| Setting | Default | Override |
|---------|---------|----------|
| OpenCode binary | `opencode` on `PATH`, else `~/.opencode/bin/opencode` | `OPENCODE_BIN` |
| Project directory | first line of `~/.config/sysop/project` (written by `sysop-init`), else `~/src/localhost` | `LOCALHOST_PROJECT` |
| Scripts directory | `scripts/` of the project (inside the project's git repository) | `SYSOP_SCRIPTS_DIR` (the old name `SYSOP_SCRIPTS_REPO` still works) |
| `sudo` command | `sudo` | `SUDO_BIN` |
| `/etc` directory (for the record) | `/etc` | `SYSOP_ETC_DIR` |
| State directory | `~/.local/state/sysop` | `XDG_STATE_HOME` |

The overrides exist for tests with fixture repositories and stubs.

# Modes

| Command | What it does |
|---------|--------------|
| `sysop "<prompt>"` | `opencode run` in the project, **continuing the session sysop used last** (`last-session`, as `--session <id>`). Without a previous session it starts a new one. Other OpenCode flags (`--model`, `--session`, `--continue`, `--agent`) pass through; naming a session or using `--continue`/`--fork` replaces the default. |
| `sysop --new "<prompt>"` | Starts a fresh session. `--new` is sysop's own flag and is removed before `opencode run` (OpenCode has no such flag). Not combinable with `--answer`. |
| `sysop --answer "<text>"` | Sends the text as the next message of the session sysop used last (`last-session`), or of `--session`. Fails without a previous session. |
| `sysop --sudo` | Applies the latest script of the current session as root. |
| `sysop --sudo <script>` | Applies a named script. Only regular files directly in the scripts directory, never symlinks. |
| `sysop --sudo --undo` | Runs the `.undo` of the script applied last. Repeat to walk back. Takes no script name. |
| `sysop --sudo --list` | Lists the scripts and their status (`undo: <name>.undo`, `read-only`, `NO UNDO`, `uncommitted`). Needs no terminal. |
| `--no-continue`, `--session ID` | With `--sudo`: skip the hand-over to the agent, or use another session. |

Non-interactive agents cannot ask questions. They end with
`Needs answer: sysop --answer "<choice>"` or `Needs root: sysop --sudo`
(see [Agent sysop](/agents/sysop.md)).

# How `--sudo` works

1. **Session scripts.** After every agent run sysop compares the content hashes
   of all files in the scripts directory before and after, and records new or
   changed files per session (`sessions/<session id>`, oldest first). Any tool
   that wrote them counts.
2. **Choosing the script.** The latest recorded file with a bash shebang wins
   (`.undo` files stand for their script, data files are ignored). A script that
   another script of the session mentions is a helper and is skipped. A script
   that already exists must therefore be edited before it counts as the
   session's script.
3. **Staging and review.** The session's changed files (script, undo, data files)
   are staged and shown exactly as staged, with the kind (`change script with
   undo`, `read-only`, `NO UNDO SCRIPT`) and notes (already applied and not
   undone, files committed with it). Warnings appear when a non-read-only script
   never calls `etckeeper commit` or has no undo. Staged changes that sysop did
   not make abort the run. Staged changes elsewhere in the project (for example bundle edits) are left alone.
4. **Confirmation.** The answer is read from `/dev/tty`, so an agent's shell can
   neither see nor give it. There is no override. `y` commits the staged files, and only those,
   to the project repository (`sysop: <script> (confirmed by <user>)`; the
   pre-commit hook is skipped, because it validates the bundle) and `n` unstages them. Whatever ends
   the run, nothing stays staged.
5. **Root run.** `git archive` of the commit, limited to `scripts/`, goes through `sudo bash` and is
   unpacked in a temporary directory, so exactly the reviewed commit runs, with
   stdin from `/dev/null`. Around the script a read-only record is taken: `/etc`
   HEAD and uncommitted files before and after (with the `git revert` command
   that undoes the `/etc` commit), and added, upgraded or removed packages. It
   warns when the script left `/etc` dirty.
6. **Log and ledger.** Output goes to `runs/<UTC stamp>-<script>.log` (owned by
   the user, outside the bundle). One tab-separated line goes to `applied.tsv`:
   apply = stamp, apply, script, commit, blob, exit status, session,
   `undoable`/`readonly`/`none`; undo = stamp, undo, apply stamp, script, commit,
   blob, exit status, session.
7. **Hand-over.** Unless `--no-continue`, sysop does nothing more than pipe the
   output into the same user-mode session: a message with action, script, exit
   status and the complete output (the last 200 lines when longer, plus the log
   path). On success the agent verifies without root, changes the bundle
   accordingly and commits everything at once, without asking. On failure it
   records the run, commits that and suggests the next steps (see
   [Agent sysop](/agents/sysop.md), "After the root run").

`--sudo --undo` runs the undo from the commit that was applied, and counts it as
undone only when it exits 0. After a failed undo it offers the current version
of the undo (reviewed and committed like any script), because fixing the
repository would not change the applied commit.

# State (outside the bundle)

`~/.local/state/sysop/`: `last-session`, `sessions/`, `runs/`, `applied.tsv`.
Delete nothing there by hand while an undo might still be needed: the ledger
decides what `sysop --sudo --undo` does next.

# Run

Installed by the sysop package (see [Install](/documentation/install.md)); `sysop --version` prints the package version. Requires `git`, `jq` (to read the
newest session id), `less` (optional pager) and a terminal for `--sudo`.

# Undo

Nothing to undo: the wrapper changes nothing by itself. Its root runs are undone
with `sysop --sudo --undo`. To remove the wrapper, uninstall the package ([Install](/documentation/install.md)) and
optionally delete `~/.local/state/sysop/`.

# Run records

The wrapper keeps the record of what it ran itself, outside the bundle: `~/.local/state/sysop/applied.tsv` and `runs/` (see State). Each row there is also a row in the `# Runs` section of the resolution it ran.

# Documented in

[Agent sysop](/agents/sysop.md), [Install](/documentation/install.md),
[localhost](/localhost.md)
