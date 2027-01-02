---
type: Documentation
title: sysop
description: Run Pi locally with sysop and run pinned root scripts with sysop-sudo on the execution host.
tags: [documentation, sysop, wrapper, pi, sudo, undo]
status: stable
generated: { by: "pi/claude", at: "2027-01-02T19:05:29Z" }
sources:
  - id: script
    resource: file://@SYSOP_BIN@
    title: sysop
  - id: runner
    resource: file://@SYSOP_BIN@-sudo
    title: sysop-sudo
  - id: results
    resource: file://@SYSOP_BIN@-results
    title: sysop-results
  - id: delivery
    resource: file:share/sysop-agent/roam/delivery.ts
    title: Result delivery in the Pi Roam plugin
  - id: dialog
    resource: file:share/sysop-agent/roam/root-runs.ts
    title: Root runs from a dialog in the Pi Roam plugin
---

# Overview

`sysop` wraps local `pi --mode json` runs as the calling user. It never
runs a privileged command. `sysop-sudo` is the separate Python runner on the
execution host; it invokes sudo after terminal confirmation and does not run
Pi. See [Install](install.md) for setup.[^script][^runner]

Pi emits the exact session ID in its JSON header. The wrapper displays completed
assistant text, discards tool payloads/thinking/deltas before temporary spooling,
and uses bounded-memory status processing. It requires a completed assistant
run (`agent_settled`); malformed or incomplete output, model failures, aborts
and truncated model responses produce a nonzero status. Successful automatic
retries remain successful. Temporary files are cleaned up on exit.[^script]

For a system-local install, both commands are in `/usr/local/bin`; the Debian
package uses `/usr/bin`. Use matching commands from the same directory.
See [Install](install.md#install-the-package) and refresh existing projects
with `sysop-init --update` after installing the new tools.

The wrapper sets `AI_AGENT=sysop`; `kb context` prints
`agents/sysop.md`.
Sysop tells Pi to read Markdown directly and use the matching `kb` for scans.
Agent `PATH` guards block ordinary invocations of the privilege commands,
and Linux `no_new_privs` prevents Pi and its children from gaining privileges
through setuid or file capabilities even via absolute paths. The current
`sysop-sudo` also refuses apply and undo under `no_new_privs`. These checks are
not a full sandbox: access your account already has remains available.[^script][^runner]

| Setting | Default | Override |
|---------|---------|----------|
| Pi binary | `pi` from the caller's `PATH` | `PI_BIN` (an accessible absolute path also works) |
| Project directory (`scripts/`, `bundle/`; `AGENTS.md` where Pi runs) | `/usr/local/share/sysop` | `SYSOP_PATH`, flag `--sysop-path DIR` (flag wins). Set explicitly for the project created by `sysop-init`; the wrapper does not read its per-account project registration. |
| Bundle | `$SYSOP_PATH/bundle` | `OKF_BUNDLE` (directory only, resolved relative to the caller's working directory; no registry keys). `sysop` exports it for the agent. |
| Scripts directory | `scripts/` of the project (inside the project's git repository) | `SYSOP_SCRIPTS_DIR` (the old name `SYSOP_SCRIPTS_REPO` still works) |
| `sudo` command | `/usr/bin/sudo` | none, fixed |
| `/etc` directory (for the record) | `/etc` | none, fixed |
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
| `sysop-sudo [<script>]` | Applies a named script or the newest eligible Bash script owned by you. |
| `sysop-sudo --undo` | Runs the undo of the last outstanding undoable apply. |
| `sysop-sudo --record-interrupted` | Records a root run whose result was lost, after you checked its log. Does not run a script or sudo. |
| `sysop-sudo --list` | Lists scripts with undo or read-only status; no terminal required. |
| `sysop-sudo --non-interactive <script>` | Still requires terminal confirmation; uses `sudo -n` afterward, which needs a `NOPASSWD` policy. |
| `sysop-sudo --no-result <script>` | Keeps the result in the log; does not queue it for Pi. |
| `sysop-results --list` | Lists results no Pi session has collected yet. |
| `sysop --session-id ID "<prompt>"` | Uses an exact Pi session ID, creating the session if absent. |
| `sysop --fork ID "<prompt>"` | Forks an existing Pi session. |
| `sysop --help`, `sysop --version` | Wrapper metadata; does not require Pi or a project. |

`--` ends option parsing for `sysop`. Its old `--sudo` option now prints
migration guidance. Non-interactive Pi runs exclude `ask_user` and follow the
preparation and hand-off contract. The agent names the host and ends the
handoff with `Needs root: sysop-sudo <script-name>`.[^script]

How the agent asks depends on the launcher:

| Launcher | Questions |
|----------|-----------|
| `sysop` | Plain text, answered with `sysop --answer "<text>"`. No dialogs. |
| `pi`, pi-gui | `ask_user` if an extension provides it (sysop does not), otherwise numbered options in the chat. |
| Pi Roam | Pi Roam's own question with answer buttons, or a widget for a form. |

An answer never replaces the confirmation in `sysop-sudo`, and an unanswered
question is not consent.

# Terminal confirmation

Review the script, its undo (if any), and the resolution separately. Run the
handed-off command as your normal user in a separate terminal on the named
host; **do not prefix it with `sudo`**. Set `--sysop-path` if the intended
project differs from your terminal's default. When invoking a command over
SSH, allocate a terminal (`ssh -t`). Local and remote execution use the same flow:[^runner]

```sh
/usr/local/bin/sysop-sudo --sysop-path "$HOME/src/localhost" fix-network.sh
```

Replace `fix-network.sh` with the basename in the handoff.

In Pi Roam you can use a [dialog](#run-as-root-in-pi-roam) instead of a terminal.

1. The runner resolves the script, checks its resolution, and pins the Git
   snapshot without changing the real index. The latest apply is selected
   for undo, using the undo from the applied commit on the first attempt.
   It refuses a change script without an `.undo`, unsupported shebang options,
   and uncommitted data files in the scripts directory that are not part of the
   snapshot. Other pending scripts are listed as not included, unless the
   script mentions them by name; then it refuses too.
2. The prompt shows the executing machine, action, script name, SHA-256, undo
   status, files to commit, current apply count, and where the result goes. Enter `d` to show the pinned script and changes, with control
   characters escaped. Input typed before the prompt is discarded.
   Only `y` or `yes` confirms. Declining does not stage, commit, or run anything.
3. The runner commits the pinned changes as the caller, then uses `sudo`.
   The root runner checks the archive digest before extracting and runs the
   Bash script with stdin from `/dev/null`. `--non-interactive` makes sudo
   use `-n` but does not bypass the runner's terminal confirmation.[^runner]
4. The runner always calls `/usr/bin/sudo -k`: a cached login is not used and
   the run does not create one, so sudo asks every time unless its policy says
   `NOPASSWD`. `SUDO_BIN` and `SYSOP_ETC_DIR` are no longer read. This does not
   protect an account whose shell setup is already compromised.[^runner]

# Run as root in Pi Roam

The sysop plugin can run a handed-over script from the session. `sysop-sudo` and
the script are the same as in a terminal, so everything under
[Terminal confirmation](#terminal-confirmation) applies.[^dialog]

1. The agent ends its answer with the hand-over line, such as
   `Needs root: sysop-sudo fix-network.sh`. This only makes the **Run as root…**
   button appear. Nothing has started.
2. You press the button. The plugin starts `sysop-sudo` in a hidden terminal on
   the machine the conversation works on, this one or an SSH host.
3. The dialog shows the runner's summary and the project. **Show script** is the
   prompt's `d`, **Execute as root** its `y`, **Cancel** its `n`.
4. When sudo asks, a password field appears with sudo's own words. It appears
   again if the password was refused. With a `NOPASSWD` policy there is no such
   step, and **Execute as root** is the last one.
5. The dialog shows the exit status and log path. The result reaches the agent
   through the outbox, as after a run in a terminal.

**What is taken from the line.** The text after `Needs root:` is never executed.
The plugin takes only the script name or `--undo` from it and builds the command
itself, without a shell:

```sh
/usr/bin/env -u OKF_BUNDLE -u SYSOP_SCRIPTS_DIR -u SYSOP_SCRIPTS_REPO \
  sysop-sudo --sysop-path <project> <script-name>
```

The three variables are removed so that the project shown is the one used. No
model takes part after the button is pressed.

**No button?** The line must be the last one of a finished answer and have the
exact form: optionally `ssh -t <host>`, then `sysop-sudo`, optionally
`--sysop-path <project>`, then one script name or `--undo`. There is also no
button if it names another project or machine than the conversation works on, or
if you lack Use on the machine. On an SSH host, `<host>` must be the machine's
name in Pi Roam, where that name can be an SSH destination. Use a terminal then.

| Event | What happens |
|-------|--------------|
| Dialog closed at a question | Nothing runs. |
| Question unanswered for 10 minutes | It is given up; nothing runs. |
| Dialog closed while the script runs | The script goes on. |
| Connection lost or Pi Roam stopped while the script runs | The script goes on; `sysop-sudo` records it and queues the result. |
| Connection lost or Pi Roam crashed at a question | Nothing runs. The question may stay open and block other root runs until the next **Run as root…** on that machine gives it up. |

**Who can answer.** Only a signed-in person with Use on the machine, each for
their own run. Agents are refused. The password passes through the browser and
the Pi Roam server to the terminal; the plugin does not store or log it or show
it to an agent. Away from the computer that runs Pi Roam, use an encrypted
connection. This is no sandbox: agents run as your user, so a malicious one could
tamper with the plugin, as with your shell setup.

# Results and undo

The target's log contains the exit status and script output, plus a read-only
record of `/etc` and package changes. Started applies increment `runs:` even if
the script fails; a sudo denial or root setup failure is not counted. Successful
undo marks the apply undone. If undo fails, the next attempt uses the current
undo script. The ledger format is unchanged.[^runner]

After Ctrl-C, SIGTERM or a lost connection, the runner waits for the root run to
end and records its result. If the runner is killed or the machine crashes,
`pending-run.json` remains in the state directory and blocks apply and undo.
Check the run log, then use `sysop-sudo --record-interrupted` with the same
project and state settings. It refuses while the root run is active, and records
status 130 if the log has none. The run can then be undone as usual.[^runner]

The runner queues the result for the Pi session named by the script's literal
`SESSION_ID` in `~/.sysop/outbox/` (private to the user). There is nothing to
register. Undo uses the original apply's session. The result has the action,
commit, exit status, log path and the last 12,000 bytes of output, which become
model context; `--no-result` keeps them in the log.[^runner]

While the session is open in Pi Roam, the sysop plugin follows the outbox of the
machine the session works on with `sysop-results --follow`. The result arrives as
a message and starts the agent. It leaves the outbox only after Pi has stored it,
so a closed session receives it when it is opened again. After an interruption
the plugin reconnects. The host never connects to the workstation. Uncollected
results are removed after 30 days, when a later run queues one. One-shot `sysop`
runs do not receive results.[^results][^delivery]

If nothing delivers the result to your session, give the agent the target log
path (if accessible) or a redacted summary with the exit status. To continue the
last one-shot `sysop` session from a terminal, use `sysop --answer "<result>"`
with the same project and state settings; use `--session` if that is not the
last session.[^script][^runner]

# State (outside the bundle)

The selected state directory contains `last-session`, `sessions/`,
`pi-sessions/` (Pi JSONL conversations), `runs/`, `applied.tsv`, `agent.lock`
and, only during or after an interrupted root run, `pending-run.json`.
`flock` permits only one agent run per state directory, protecting script
attribution. The last-session pointer is replaced atomically with mode 600;
new state is private to the calling user. Existing state permissions are not
recursively changed.[^script]

Use `sysop --new` to start a new conversation after switching agents. Preserve
`applied.tsv`, `runs/`, and the repository while any apply may still need undo.
Remove the tools with `make uninstall` or `apt remove sysop`; that does not
undo completed runs.[^script][^runner]

# Documented in

[localhost](../localhost.md)

[^script]: The sysop wrapper's Pi event processing, handoff policy, and caller-owned session state.
[^runner]: The sysop-sudo terminal prompt, Git snapshot, sudo invocation, ledger and outbox implementation.
[^results]: The sysop-results follower that streams queued results and removes acknowledged ones.
[^delivery]: The Pi Roam plugin in `share/sysop-agent/roam/`, which follows the outbox and adds results to the session.
[^dialog]: The Pi Roam plugin's dialog: the hand-over parser (`handover.ts`), the runs and their command (`root-runs.ts`), the prompts (`root-terminal.ts`) and who may use it (`root-run-server.ts`).
