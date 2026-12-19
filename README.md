# sysop

A helper package for administering a Debian-based machine with an AI agent
([Pi](https://pi.dev)). It targets any Debian derivative (Debian,
Ubuntu, Mint, Raspberry Pi OS, ...) that has `bash`, `git`, `jq`, `make` and
`dpkg`. Pi and the OKF consumer/generator skills are installed separately; the `.deb`
declares the APT dependencies, including Python and PyYAML.

It gives every machine the same workflow:

- **A project per machine** (`~/src/localhost` by default), one git repository
  with `AGENTS.md` (rules every agent follows), `INIT.md` (how an agent scans
  the machine read-only and writes its documentation), `kb` (installed system-wide) and an
  [OKF](https://openknowledge.sh) bundle that caches the machine facts, so
  agents read one small file instead of probing the system.
- **`scripts/`** in that project for reviewed root scripts. Every change script
  has an `.undo`, commits `/etc` with etckeeper, and is documented as a
  `type: Resolution` concept in the bundle that records each run.
- **`sysop`**, a wrapper that runs the agent non-interactively, relays answers
  (`--answer`), and never runs privileged commands.
- **`sysop-sudo`**, a standalone Python runner with terminal confirmation,
  sudo, undo, a ledger, and logs on the execution host. It does not need Pi.

The package holds only what is the same on every machine. It contains no
findings, no resolutions and no scripts: those come from the machine they
belong to, and an agent writes them in that machine's project.

## Quick start

    make doctor                      # which tools and skill scripts are missing
    sudo make install                # sysop, sysop-sudo, sysop-init and kb into /usr/local/bin
    sysop-init                       # project in ~/src/localhost
    cd ~/src/localhost && make check
    sysop "Follow INIT.md and document this machine"

For an existing project, **save your local changes, then run**
`/usr/local/bin/sysop-init --update /path/to/project` as the project owner
(not with sudo). Review the diff, run `make check` in that project, and start
with `sysop --new`. The package does not update projects during installation.
Templates live in `/usr/local/share/sysop-package`, not in the default project
`/usr/local/share/sysop`. The `.deb` installs in `/usr/bin`; use the source
install above for `/usr/local/bin`.

Before initializing a project, install Python 3.9+ with PyYAML and the
`okf-generate` and `okf-consume` skills. Bundle validation runs
`python3 "$HOME/.agents/skills/okf-generate/scripts/validate.py" <bundle-root>`.
Set `OKF_VALIDATOR` if the script lives elsewhere. Discovery uses
`$HOME/.agents/skills/okf-consume/scripts/scan.py` (override with `OKF_SCANNER`).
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
Every wrapper run uses the installed template's `AGENTS.md` root section and
warns if the project's copy differs. It never rewrites the project on launch.
Run `sysop-init --update` after saving local changes so direct Pi sessions also
see the current rules.

The non-interactive wrapper disables `ask_user` and intercepts ordinary calls
to `sudo`, `sudoedit`, `doas`, `su`, `pkexec` and `sysop-sudo` in the agent's
`PATH`. It starts Pi with `setpriv --no-new-privs` (util-linux), so Pi and its
children cannot gain privileges through setuid or file capabilities even if
they use absolute paths. This is not a full sandbox: it does not restrict
privileges your account already has or access to privileged services.
New agent state is private to your account.

Details, requirements, system-wide and `.deb` installs, update and uninstall:
[`share/sysop/bundle/documentation/install.md`](share/sysop/bundle/documentation/install.md)
(`sysop-init` copies it into every project as `bundle/documentation/install.md`).

## Layout

| Path | Content |
|------|---------|
| `bin/sysop` | The wrapper. Settings by environment: `SYSOP_PATH` (or `--sysop-path`), `OKF_BUNDLE`, `SYSOP_STATE_DIR`, `SYSOP_SCRIPTS_DIR`, `PI_BIN`. |
| `bin/sysop-sudo` | Target-side runner. Shares the project and state settings above; accepts `SUDO_BIN` and `SYSOP_ETC_DIR` for fixtures. |
| `bin/sysop-init` | Creates and updates a project (`--update`, `--no-register`, `--no-git`). |
| `bin/kb` | The bundle reader and checker, installed system-wide next to `sysop`. |
| `share/sysop/project/` | `AGENTS.md`, `INIT.md`, `Makefile`, the pre-commit hook, `scripts/README.md`. |
| `share/sysop/bundle/` | Skeleton bundle: router, stub `localhost.md`, agent rules (`sysop`), empty indexes for users, findings and resolutions, and the documentation pages (`install`, `kb`, legacy `okn`, `sysop`), including `documentation/deprecations/` in every bundle. OpenCode and `okn` are deprecated; sysop no longer invokes or requires either tool. |
| `share/sysop/VERSION` | Package version. |
| `tests/run.sh`, `tests/kb.sh`, `tests/pi-wrapper.sh` | Smoke, filesystem/scanner and Pi integration tests (`make test`) using temporary state and mock agents and checks that agent runs never switch accounts. |
| `packaging/control.in` | Debian control file for `make deb`. |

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

Apply and undo show the machine, action, script name, current apply count,
and route availability—not the script contents. Review the script separately.
Confirm with `y` or `yes`; the default is no. Sudo may ask for authentication
separately. `--non-interactive` only adds `sudo -n`; it does not skip terminal
confirmation. With no script name, the runner picks the newest eligible script
owned by you. `--list` needs no confirmation. The old `sysop --sudo` command
now prints migration guidance; the signed approval extension is retired.

Output and exit status go into the target's private state directory (default
`~/.local/state/sysop`). An apply that starts counts even if the script fails;
a sudo denial does not count. Undo uses the applied commit on its first attempt.

### Pi result route (target-side interface)

To set up result queueing, run this once for the script's session as your
normal user on the execution host, with the same project path as the apply:

```sh
sysop-sudo --sysop-path /srv/machine-project --register-pi-route fix-network.sh
```

This does not run the script or invoke sudo. It creates or tightens `~/.sysop`
to mode `0700` and writes the user-owned `~/.sysop/pi-session` registry with
mode `0600`. Only those two paths are changed. It uses the script's literal
`SESSION_ID` as the default route ID and preserves existing entries. Symlinks,
malformed registries, and registries writable by other users are refused.
Package installation does not touch home directories.

At apply time, `sysop-sudo` looks up the literal `SESSION_ID` in the pinned
script under the canonical project path. A version-1 registry looks like this:

```json
{"version":1,"projects":{"/srv/machine-project":{"pi-session-id":"route-id"}}}
```

A matching route is **available** even if Pi is offline. The runner atomically
queues one private `~/.sysop/outbox/<run-id>.json` event with the session and
route IDs, exit status, target log path, and an output excerpt. For undo it
uses the original apply's session. Without a valid route the result stays in
the target log.

### Deliver results into a running Pi session (opt-in)

Load `share/sysop/pi/sysop-delivery.ts` from this checkout with `pi -e`, or
install the packaged extension into your Pi user extensions directory and
reload the live session. For an existing session, use Pi's `/reload` after
installing the extension, where the client supports it. The default local
package installs the file at
`/usr/local/share/sysop-package/pi/sysop-delivery.ts`; the Debian package
installs it at `/usr/share/sysop/pi/sysop-delivery.ts`. Package installation
does not enable it. For example, on a default local install:

```sh
mkdir -p ~/.pi/agent/extensions
ln -s /usr/local/share/sysop-package/pi/sysop-delivery.ts ~/.pi/agent/extensions/sysop-delivery.ts
```

Keep the creating session open in Pi (TUI, Pi GUI, or RPC). The extension does not open
a listener in the one-shot `sysop` wrapper. After `sysop-sudo` queues the result,
it attempts to send it over a private Unix socket to that exact session. Pi
stores it as a custom message and starts a turn, or queues a follow-up if it is
busy. Output enters model context; use delivery only for trusted targets and
logs suitable for your model provider. Acknowledgement means Pi saved the
message, not that it finished responding.

If Pi has not confirmed persistence, the event remains in the outbox. Retry
from the target as the same user, without sudo or a script rerun:

```sh
sysop-sudo --deliver-pi-results
```

`/sysop-delivery` in Pi shows the socket path. If Pi crashed and left the
socket behind, remove it only after confirming no live Pi is using that path,
then reload the session.

#### Over SSH

To start forwarding automatically whenever a live Pi session is created or
resumed, set these variables in the environment that launches Pi (or the Pi
GUI host) with the delivery extension enabled:

```sh
export SYSOP_PI_SSH_TARGET=operator@server-01  # or an OpenSSH host alias
export SYSOP_PI_SSH_REMOTE_HOME=/home/operator # absolute home on the target
pi -e /path/to/sysop-delivery.ts                # use pi -c -e … to resume
```

The SSH account needs a private `~/.sysop` directory (mode `0700`),
non-interactive SSH authentication with a known host key, and permission to
use OpenSSH remote Unix-socket forwarding. Prepare the directory with
`mkdir -m 700 ~/.sysop` if it doesn't already exist, or register a route as
shown above. The extension opens the local socket first, then starts SSH.
`/sysop-delivery` reports the forward and shows the
`export SYSOP_PI_DELIVERY_SOCKET=...` line to run in the target shell. Use
that shell to run `sysop-sudo` or retry delivery. The basename changes when
the session is reopened; closing the session closes the tunnel. A failed
forward is reported without disabling local delivery. After fixing the
problem, reload the session to retry. One-shot `sysop` runs do not start a
listener or SSH tunnel.

For **either** automatic or manual forwarding, register the route on the
target before running the script, and add the same
`project → session_id → route_id` entry to the Pi host's private
`~/.sysop/pi-session` registry (mode `0600`). The project key must be the
**target's** canonical project path.

To forward manually instead, use absolute paths and get `<local-pi-socket>`
from `/sysop-delivery`:

```sh
ssh -t -o ExitOnForwardFailure=yes \
    -R '<remote-home>/.sysop/forward.sock:<local-pi-socket>' server-01
```

In that SSH shell, point the client at the forwarded socket basename:

```sh
export SYSOP_PI_DELIVERY_SOCKET=forward.sock
sysop-sudo --sysop-path /srv/machine-project fix-network.sh
# Or retry an already-queued event through the same tunnel:
sysop-sudo --deliver-pi-results
```

Keep the tunnel open during delivery. Forward only to a trusted SSH account;
that account can submit results for explicitly registered routes.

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
    make deb       # dist/sysop_<version>_all.deb
    make dist      # dist/sysop-<version>.tar.gz of the committed files

`share/sysop/project` and `share/sysop/bundle` were taken from the project of
the machine where the package was written, with every machine, user and path
specific removed. `make test` fails on the user name, the hostname of that
machine, `/home/<user>` paths, and on any `type: Finding` or `type: Resolution`
concept or any script in the payload. Bump `share/sysop/VERSION` for a release
and tag `v<version>`.
