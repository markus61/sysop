# sysop

A helper package for administering a Debian-based machine with an AI agent
([Pi](https://pi.dev)). It targets any Debian derivative (Debian,
Ubuntu, Mint, Raspberry Pi OS, ...). There are two packages:

- **`sysop-bundle`**, for every machine: `sysop-sudo`, `sysop-results`,
  `sysop-init`, `kb`, an empty knowledge bundle and the OKF scripts. It needs
  neither Pi nor agent instructions.
- **`sysop-agent`**, only for the workstation that runs [Pi Roam](https://pi.dev): the
  sysop plugin, `AGENTS.md`, `INIT.md`, `sysop-remote` for other hosts, the `sysop`
  wrapper for the Pi CLI and `sysop-agent-install`. It requires `sysop-bundle` and
  Pi Roam 1.12.0 or later; installation stops without Pi Roam.

It gives every machine the same workflow:

- **A project per machine** with a git repository of its own that tracks only
  `bundle/` and `scripts/`. `bundle/` is an [OKF](https://openknowledge.sh)
  bundle that caches the machine facts, so agents read one small file instead
  of probing the system.
- **`scripts/`** in that project for reviewed root scripts. Every change script
  has an `.undo`, commits `/etc` with etckeeper, and is documented as a
  `type: Resolution` concept in the bundle that records each run.
- **`sysop`**, a wrapper that runs the agent non-interactively, relays answers
  (`--answer`), and never runs privileged commands.
- **`sysop-sudo`**, a standalone Python runner with terminal confirmation,
  sudo, undo, a ledger, and logs on the execution host. It does not need Pi.
- **`sysop-results`**, which hands the queued results to the Pi session that
  prepared the script. It never runs scripts or sudo.

The package holds only what is the same on every machine. It contains no
findings, no resolutions and no scripts: those come from the machine they
belong to, and an agent writes them in that machine's project.

## Quick start

    make doctor                      # check runtime prerequisites
    sudo make install-bundle         # every machine
    sysop-init                       # project in $SYSOP_PATH, else ~/src/localhost
    # Only on the workstation, after installing Pi Roam:
    sudo make install-agent
    sysop-agent-install              # install the Pi Roam plugin (no sudo)
    pi-roam apply                    # load it
    sysop "Follow INIT.md and document this machine"

Install the agent package before `sysop-init` on the workstation, or run
`sysop-init --update` afterwards: it adds `AGENTS.md` and `INIT.md` there.

For an existing project, **save your local changes, then run**
`/usr/local/bin/sysop-init --update /path/to/project` as the project owner
(not with sudo). Review the diff, run `kb check` in that project, and start
with `sysop --new`. The package does not update projects during installation.
Templates live in `<prefix>/share/sysop-package`, never in the default project
`/usr/local/share/sysop`. The `.deb` installs in `/usr/bin`; use the source
install above for `/usr/local/bin`.

Before initializing a project, install Python 3.9+ with PyYAML. Bundle
validation (`kb check`, `kb validate`) and discovery (`kb scan`)
use the bundled `okf-generate` validator and `okf-consume` scanner in the
payload's `okf/` directory. No separate skill installation is required.
`OKF_VALIDATOR` and `OKF_SCANNER` override those scripts explicitly.
Pi reads bundle Markdown directly and uses `kb scan --grep "<text>"` when it
needs to discover files. Sysop points the agent at the `kb` next to the resolved
wrapper, so stale PATH entries do not take precedence. For manual shell use,
`kb index` and `kb read <path>` are still available. If `kb scan` only prints
usage, run `type -a kb` to check for an older installation shadowing the new one.
There is no ranked/budgeted search, link expansion or bundle registry; old search
commands fail with migration guidance. `kb scan --json` exposes `.concepts[]`,
not the former search `.sources[]`. `OKF_BUNDLE` must be a directory; standalone
`kb` defaults to `$SYSOP_PATH/bundle` if set, otherwise `./bundle`.

Before the last command, configure Pi and its credentials for your own account.
Pi runs as the calling user; the wrapper never
switches to a `sysop` account. No agent server or dedicated account is required.
Pi must be on your `PATH`, or set `PI_BIN` to an accessible absolute path.
For a clear root-change request, the agent prepares the script, undo and
resolution first, then names the target and hands off a `sysop-sudo` command
with a risk assessment.
Every wrapper run uses the root section of the installed `AGENTS.md` and points
the agent at the installed `sysop-root-change` skill, which has the full root
workflow. It warns if the project's copy of either differs. It never rewrites the project on launch.
Run `sysop-init --update` after saving local changes so direct Pi sessions also
see the current rules.

How the agent asks depends on what started it: `sysop` asks in plain text, `pi`
and pi-gui can use dialogs, and Pi Roam uses the chat or a widget. No answer
there replaces the confirmation in `sysop-sudo`.

The non-interactive wrapper disables `ask_user` and intercepts ordinary calls
to `sudo`, `sudoedit`, `doas`, `su`, `pkexec` and `sysop-sudo` in the agent's
`PATH`. It starts Pi with `setpriv --no-new-privs` (util-linux), so Pi and its
children cannot gain privileges through setuid or file capabilities even if
they use absolute paths. This is not a full sandbox: it does not restrict
privileges your account already has or access to privileged services.
New agent state is private to your account.

Details, requirements, system-wide and `.deb` installs, update and uninstall:
[`share/sysop-agent/bundle/documentation/install.md`](share/sysop-agent/bundle/documentation/install.md)
(where the agent package is installed, `sysop-init` copies it to `bundle/documentation/install.md`).

## Distributions

`make dist` produces `dist/sysop-bundle-<version>.tar.gz` and
`dist/sysop-agent-<version>.tar.gz` from the current checkout, including local
changes. Extract the desired archive and run `make install` (optionally with
`PREFIX` and `DESTDIR`). On the agent host, run `make agent` from its archive,
or the installed `sysop-agent-install`, as your Pi user **without sudo**.
It installs the plugin under `${XDG_CONFIG_HOME:-$HOME/.config}/pi/plugins/`; load
it with `pi-roam apply`. It also runs `pi update --self` if the Pi CLI is there.

`make deb` produces `sysop-bundle_<version>_all.deb` and
`sysop-agent_<version>_all.deb`; individual `dist-bundle`, `dist-agent`,
`deb-bundle`, and `deb-agent` targets are available. Install only the bundle on
remotes. The agent package depends on the bundle. Debian and source payload
installation never changes user homes: after each agent package update run
`sysop-agent-install` as your Pi user, then `pi-roam apply`.

`make install`/`make uninstall` remain aliases for the bundle targets.
`sudo make install-agent` installs the agent payload and installer system-wide;
then run `sysop-agent-install` without sudo. `make uninstall-agent` removes
that payload but leaves the user's copy of the plugin.

## Layout

| Path | Content |
|------|---------|
| `bin/sysop` | The wrapper. Settings by environment: `SYSOP_PATH` (or `--sysop-path`), `OKF_BUNDLE`, `SYSOP_STATE_DIR`, `SYSOP_SCRIPTS_DIR`, `PI_BIN`. |
| `bin/sysop-sudo` | Target-side runner. Shares the project and state settings above; always uses `/usr/bin/sudo` and `/etc`; tests replace them in-process. |
| `bin/sysop-results` | Streams queued results to one Pi session and removes them once Pi has saved them; `--list` shows waiting ones. |
| `bin/sysop-init` | Creates and updates a project (`--update`, `--no-agent`, `--no-git`). |
| `bin/kb` | The bundle reader and checker, installed on every machine. |
| `share/sysop/project/` | The commit hooks (`kb check`, `Pi-Session` trailer) and `scripts/README.md`. |
| `share/sysop-agent/` | `AGENTS.md`, `INIT.md`, the `sysop-root-change` and `sysop-docs` skills, agent rules, and the `install` and `sysop` pages. |
| `share/sysop/bundle/` | Skeleton bundle: router, stub `localhost.md`, empty indexes for users, findings and resolutions, and the `kb` page. |
| `share/sysop/VERSION` | Package version. |
| `tests/run.sh`, `tests/kb.sh`, `tests/pi-wrapper.sh` | Smoke, filesystem/scanner and Pi integration tests (`make test`) using temporary state and mock agents and checks that agent runs never switch accounts. |
| `bin/sysop-remote` | Installs `sysop-bundle` on other hosts and checks them. |
| `bin/sysop-agent-install` | Installs/updates the Pi Roam plugin for the calling user, and updates the Pi CLI if there is one. |
| `packaging/preinst-agent` | Stops the installation of `sysop-agent` where no user has Pi Roam. |
| `share/sysop/okf/` | Vendored scanner, validator and Apache-2.0 license. |
| `share/sysop-agent/roam/` | The Pi Roam plugin. `sysop-agent-install` adds `texts.ts` with the agent instructions. |
| `tests/roam.sh` | Runs the plugin in Pi Roam's own test server. Not part of `make test`: it downloads about 450 MB once. |
| `packaging/control-{bundle,agent}.in` | Independent Debian package definitions. |

## Portability

No service unit is shipped. `sysop-sudo` needs Python 3.9+, Git, Bash, and
sudo; execution and queueing do not require Pi or model credentials.

## Run a root script

Run as your normal user in a terminal **on the execution host**, including for
local runs. Over SSH, open an interactive session or specify `ssh -t`:

```sh
sysop-sudo --sysop-path ~/src/localhost fix-network.sh
sysop-sudo --sysop-path ~/src/localhost --undo
sysop-sudo --sysop-path ~/src/localhost --list
ssh -t server-01 'sysop-sudo --sysop-path "$HOME/src/localhost" fix-network.sh'
```

Apply and undo show the machine, action, script name and SHA-256, undo status,
files to commit, current apply count, and where the result goes. Enter `d` to show
the pinned script and changes. Confirm with `y` or `yes`; the default is no,
and input typed before the prompt is discarded. Sudo asks for
authentication on every run (`sudo -k`) unless its policy says `NOPASSWD`; a
cached login is not used, and the run does not create one. `--non-interactive` only adds
`sudo -n`, so it needs a `NOPASSWD` policy; it does not skip terminal
confirmation. With no script name, the runner picks the newest eligible script
owned by you. `--list` needs no confirmation. The old `sysop --sudo` command
now prints migration guidance; the signed approval extension is retired.

Output and exit status go into the target's private state directory (default
`~/.local/state/sysop`). An apply that starts counts even if the script fails;
a sudo denial does not count. Undo uses the applied commit on its first attempt.

The runner refuses a change script without an `.undo`, data files in the scripts
directory that differ from the snapshot (commit them first), and shebang options
it cannot pass on to Bash. After Ctrl-C or a lost connection it waits for the
root run to end and records it. If the runner itself was killed, apply and undo
stop until you have checked the log and run
`sysop-sudo --sysop-path <project> --record-interrupted` (no sudo, no script run).

### Results in Pi

If the script has a literal `SESSION_ID`, the runner queues the result for that
Pi session in `~/.sysop/outbox/` on the execution host. There is nothing to
register. The prompt says where the result goes:

```text
Result to:  Pi session 01a2bdb9-... (listening)
Result to:  Pi session 01a2bdb9-... (not open here; waits until it is)
Result to:  log only (--no-result)
```

The result has the action, exit status, run count, log path and the last 12,000
bytes of output. **It becomes model context**, so a script must not print
secrets. Use `--no-result` to keep one in the log. Undo uses the session of the
original apply. Results nobody collects are removed after 30 days, when a later
run queues one; the log stays.

The sysop plugin for Pi Roam receives them. While a session is open, it follows
`sysop-results --follow <session-id>` on the machine the session works on, adds the
result to the session and starts a turn, or queues it if the agent is busy. The
result leaves the outbox only after Pi has stored it, so it arrives when a closed
session is opened again. `sysop-results --list` shows what is waiting. One-shot
`sysop` runs do not receive results.

The plugin also gives agents the sysop rules in every sysop project, on any machine
and without agent files there. For people, it adds a Knowledge tab to a session: it
searches the machine's bundle with `kb` and opens the pages found. See
[its README](share/sysop-agent/roam/README.md).

### Other hosts

```sh
sysop-remote install server-01   # sysop-bundle and project on the host (asks for sudo)
sysop-remote check server-01
```

Then add the host in Pi Roam as an SSH host and start a session in its sysop
project. The host never connects to the workstation and gets no agent files.
Requirements and details:
[install.md](share/sysop-agent/bundle/documentation/install.md#set-up-another-host).

## Pi usage

```sh
sysop --new "Start a fresh investigation"
sysop "Continue the last investigation"
sysop --answer "Use the second option"
sysop --model provider/model --thinking high "Investigate boot performance"
sysop --session-id boot-investigation "Use a named Pi session"
sysop --fork boot-investigation "Explore an alternative"
sysop -- "A literal prompt containing --sudo or --new"
```

Pi runs in one-shot JSON mode. Completed assistant text appears per turn;
large tool payloads, thinking and deltas are discarded by the wrapper rather
than copied into a second full transcript. Pi keeps the actual session in
`$SYSOP_STATE_DIR/pi-sessions/`. The wrapper checks `agent_settled` and the final
response, so aborted, truncated, malformed and incomplete runs fail, while
successful automatic retries remain successful.

One agent run per state directory is allowed, protecting script attribution.
Session pointers are updated atomically. `--new` cannot be combined with
session selection; `--mode`, `--session-dir`, `--no-session`, `--resume` and
`--export` are rejected. `--help`, `--version` and `sysop-sudo --list` do not need Pi.

Sysop enables Pi's built-in `grep` by default without changing user settings.
Explicit `--tools`, `--no-tools` and `--no-builtin-tools` selections still take
precedence. To disable only `grep`, pass `--exclude-tools grep`.

## Development

    make check     # bash -n on every script, shellcheck if installed, then make test
    make deb       # dist/sysop-{bundle,agent}_<version>_all.deb
    make dist      # dist/sysop-{bundle,agent}-<version>.tar.gz (current files)

`share/sysop` and `share/sysop-agent` were taken from the project of
the machine where the package was written, with every machine, user and path
specific removed. `make test` fails on the user name, the hostname of that
machine, `/home/<user>` paths, and on any `type: Finding` or `type: Resolution`
concept or any script in the payload. Bump `share/sysop/VERSION` for a release
and tag `v<version>`.
