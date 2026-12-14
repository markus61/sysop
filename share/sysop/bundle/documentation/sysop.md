---
type: Documentation
title: sysop
description: The sysop wrapper (`sysop` on `PATH`) that runs Pi locally in this project non-interactively, relays answers (--answer) and runs reviewed scripts in `scripts/` as root (--sudo, --sudo --undo, --list), with ledger, logs and feedback to the agent.
tags: [documentation, sysop, wrapper, pi, sudo, undo]
status: stable
generated: { by: "pi/gpt-6.2-sol", at: "2026-12-14T22:54:27Z" }
sources:
  - id: script
    resource: file://@SYSOP_BIN@
    title: sysop
---

# Overview

Bash wrapper around local `pi --mode json` runs. Pi always runs as the calling
user, including root-result follow-ups. The wrapper never impersonates a
`sysop` account and needs no passwordless account-switching rule. Only reviewed
scripts run as root through `--sudo`, with one signed approval from the live
Pi backchannel. No agent server or system service is needed. See [Install](install.md) for setup.[^script]

Pi emits the exact session ID in its JSON header. The wrapper displays completed
assistant text, discards tool payloads/thinking/deltas before temporary spooling,
and uses bounded-memory status processing. It requires a completed assistant
run (`agent_settled`); malformed or incomplete output, model failures, aborts
and output-limit truncation produce a nonzero status. Successful automatic
retries remain successful. Temporary files are cleaned up on exit.[^script]

Pi's root rules in `AGENTS.md` are agent instructions, not an enforced permission
sandbox. The wrapper is outside `scripts/` and never runs an agent as root;
root scripts run only through the approved sudo workflow (read-only
`--sudo --list` needs no approval).
It sets `AI_AGENT=sysop`, so `kb context` prints the rules in
[Agent sysop](/agents/sysop.md), and it always starts in the repository
checkout. Its header comments and `sysop --help` are the short reference; this
page explains what it does and why, for the human reader, in enough detail that an agent can reproduce the behaviour.

| Setting | Default | Override |
|---------|---------|----------|
| Pi binary | `pi` from the caller's `PATH` | `PI_BIN` (an accessible absolute path also works) |
| Project directory (`AGENTS.md`, `scripts/`, `bundle/`) | `/usr/local/share/sysop` | `SYSOP_PATH`, flag `--sysop-path DIR` (flag wins). Set explicitly for the project created by `sysop-init`; the wrapper does not read its per-account project registration. |
| Bundle | `$SYSOP_PATH/bundle` | `OKF_BUNDLE` (directory only, resolved relative to the caller's working directory; no registry keys). `sysop` exports it for the agent. |
| Scripts directory | `scripts/` of the project (inside the project's git repository) | `SYSOP_SCRIPTS_DIR` (the old name `SYSOP_SCRIPTS_REPO` still works) |
| `sudo` command | `sudo` | `SUDO_BIN` |
| `/etc` directory (for the record) | `/etc` | `SYSOP_ETC_DIR` |
| State directory | `~/.local/state/sysop` | `SYSOP_STATE_DIR`, else `XDG_STATE_HOME` |

Project, scripts, state and executable paths are normalized before directory
changes. Pi inherits the caller's environment, home and provider credentials.
Configure Pi and project/state access for your own account. See [Install](install.md).
The overrides also support fixture repositories and test stubs.

# Modes

| Command | What it does |
|---------|--------------|
| `sysop "<prompt>"` | `pi --mode json` in the project, **continuing the session sysop used last** (`last-session`, resolved directly to a persisted file). Without a previous session it starts a new one. Pi flags (`--model`, `--provider`, `--session`, `--continue`) pass through; naming a session or using `--continue`/`--fork` replaces the default. |
| `sysop --new "<prompt>"` | Starts a fresh session. `--new` is sysop's own flag and is removed before invoking Pi. Not combinable with `--answer`, session selection or continuation. |
| `sysop --answer "<text>"` | Sends the text as the next message of the session sysop used last (`last-session`), or of `--session`. Fails without a previous session. |
| `sysop --sudo` | Applies your newest Bash script (owned by you) in the scripts directory as root. |
| `sysop --sudo <script>` | Applies a named script. Only regular files directly in the scripts directory, never symlinks. |
| `sysop --sudo --undo` | Runs the `.undo` of the script applied last. Repeat to walk back. Takes no script name. |
| `sysop --sudo --list` | Lists the scripts and their status (`undo: <name>.undo`, `read-only`, `NO UNDO`, `uncommitted`). Needs no terminal. |
| `--no-continue`, `--session ID` | With `--sudo`: skip the hand-over to the agent, or use another session. |
| `sysop --session-id ID "<prompt>"` | Uses an exact Pi session ID, creating the session if absent. |
| `sysop --fork ID "<prompt>"` | Forks an existing Pi session. |
| `sysop --help`, `sysop --version` | Wrapper metadata; does not require Pi or a project. |

`--` ends option parsing: flags after it are literal Pi prompt arguments, not
sysop control flags. Pi options that take values are consumed together, so a
model/name value equal to `--sudo` cannot trigger root mode. `--sudo --list`
does not require Pi.

Non-interactive agents cannot use interactive dialogs. Every Pi invocation,
including root-result follow-ups, receives an appended system prompt defining
the preparation and hand-over contract; `ask_user` is excluded even when the
caller supplies other tool exclusions. This applies to older project
instructions and resumed conversations too.[^script]

A request for a root change authorizes the harness (`sysop`, `pi` or pi-gui)
to prepare, on the user's behalf and without asking, the script, its undo and
its script concept `bundle/resolutions/<script>.md` (with `runs: 0`), nothing
else. The concept does not depend on the exit status. The agent then gives a
risk assessment and ends with
`Needs root: sysop --sudo` plus one line describing the root action. Only a
genuine ambiguity preventing safe preparation calls for a plain-text
`Needs answer: sysop --answer "<choice>"`. Actual execution still requires the
human's review in an interactive Pi session (see [Agent sysop](/agents/sysop.md)).
These are model instructions, not proof that a generated script is correct or
a permission sandbox; review the script before confirming it.

# Approval in local pi-gui

Load the package's `pi/sysop-approval.ts` extension in local Pi and set
`SYSOP_APPROVAL_KEY` to an absolute signing-key path. Provision the matching
public key in a root-owned `/etc/sysop/approvers` allowed-signers file under
principal `sysop-approver` on every target. Prefer a key that requires operator
presence or confirmation. No signing key belongs on the execution host.

The `sysop_approval` tool uses the current session to present the risk assessment
and a private file with the exact snapshot for review. It can start local sysop
or use SSH with strict host-key checking to start the installed sysop on a target.
The project, script, undo and resolution must already be on the target. The
tool passes `--no-continue`, returning stdout, stderr and status directly to the
current session without launching Pi on the target. `--sudo --list` is standalone.[^script]

# How `--sudo` works

1. **Session scripts.** After every agent run sysop compares the content hashes
   of all files in the scripts directory before and after, and records new or
   changed files per session (`sessions/<session id>`, oldest first). Any tool
   that wrote them counts.
2. **Choosing the script.** Among the files owned by the calling user, the
   newest by modification time with a Bash shebang wins (`.undo` files stand for
   their script; data files are ignored), so scripts written by `pi` or pi-gui
   work too. Helpers are not detected; name the main script if a helper is newer.
3. **Staging and review.** The script concept must exist. Sysop stages the
   selected files, pins a Git snapshot and sends a bounded review with the
   complete text of the archive contents (including helpers), the concept and
   warnings. It refuses snapshots it cannot fully review. Unrelated staged
   changes elsewhere in the project are not included in the commit.
4. **Confirmation.** Sysop verifies a signature on its unique challenge over
   the same input/output channel. The signed request binds the target, project,
   script, action and archive digest. Missing, invalid or replayed signatures
   fail closed. Sysop commits only the pinned inputs, then challenges the
   channel again just before sudo; if it was closed, nothing runs. No terminal
   confirmation or bypass is supported.
5. **Root run.** The root runner checks the archived bytes against the approved
   digest before extracting and running the script with stdin from `/dev/null`.
   `sudo -n` needs existing non-interactive authorization; Pi does not collect
   sudo passwords. Around the script a read-only record is taken: `/etc`
   HEAD and uncommitted files before and after (with the `git revert` command
   that undoes the `/etc` commit), and added, upgraded or removed packages. It
   warns when the script left `/etc` dirty.
6. **Log and ledger.** Output goes to `runs/<UTC stamp>-<script>.log` (owned by
   the user, outside the bundle). One tab-separated line goes to `applied.tsv`:
   apply = stamp, apply, script, commit, blob, exit status, session,
   `undoable`/`readonly`/`none`; undo = stamp, undo, apply stamp, script, commit,
   blob, exit status, session.
7. **Run count.** After every apply, whatever the exit status, sysop increments
   `runs:` in the script concept's frontmatter (older concepts without the key
   start from their dated `# Runs` rows) and commits only that file. Undo runs
   are not counted.
8. **Hand-over.** Unless `--no-continue`, sysop runs Pi locally as the calling user with `--session`
   pointing to the persisted session named by the script's `SESSION_ID`, found in
   sysop's session store or in Pi's default store used by `pi` and pi-gui,
   falling back to the last sysop session. It checks that session exists before
   root runs. Scripts embed the literal `PI_SESSION_ID` exposed by Pi's bash tool.
   The follow-up message includes action, script, exit status, the run count
   and the complete output (the last 200 lines when longer, plus the log path).
   The agent acts on it (see `AGENTS.md`, "After the root run"). A pi-gui
   window showing that session must reload it to see the follow-up.

`--sudo --undo` runs the undo from the commit that was applied, and counts it as
undone only when it exits 0. After a failed undo it offers the current version
of the undo (reviewed and committed like any script), because fixing the
repository would not change the applied commit.

# State (outside the bundle)

The selected state directory contains `last-session`, `sessions/`,
`pi-sessions/` (Pi JSONL conversations), `runs/`, `applied.tsv` and `agent.lock`.
`flock` permits only one agent run per state directory, protecting script
attribution. The last-session pointer is replaced atomically with mode 600;
new state is private to the calling user. Existing state permissions are not
recursively changed.[^script]

Other agents' sessions are not migrated: use `sysop --new` after switching;
old undo records can use `--no-continue`. Sysop owns session storage and JSON
output mode: `--session-dir`, `--no-session`, `--mode`, interactive `--resume`
and `--export` are rejected.
Delete nothing there by hand while an undo might still be needed: the ledger
decides what `sysop --sudo --undo` does next.

# Run

Installed by the package as `sysop` in `$PREFIX/bin` on your `PATH`.
Agent runs require Pi configured for your account, `git`, `jq` and `flock`
(Debian `util-linux`). Reviewed root execution needs `sudo`, Python 3 and
OpenSSH's `ssh-keygen` for signature verification. The wrapper's backchannel
is not an OS-level restriction on sudo or a sandbox for the approval key.

# Undo

Nothing to undo: the wrapper changes nothing by itself. Its root runs are undone
with `sysop --sudo --undo`. To remove the wrapper, remove the package (`make uninstall` or `apt remove sysop`) and
optionally `~/.local/state/sysop/`.

# Run records

The wrapper keeps the record of what it ran itself, outside the bundle: `~/.local/state/sysop/applied.tsv` and `runs/` (see State). The script concept carries only the run count (`runs:`), which sysop maintains.

# Documented in

[Agent sysop](/agents/sysop.md), [localhost](/localhost.md)

[^script]: The sysop wrapper's Pi event processing, caller-owned state and reviewed root workflow.
