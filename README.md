# sysop

A helper package for administering a Debian-based machine with an AI agent
([Pi](https://pi.dev)). It targets any Debian derivative (Debian,
Ubuntu, Mint, Raspberry Pi OS, ...) that has `bash`, `git`, `jq`, `make` and
`dpkg`. The **bundle distribution** includes the OKF scanner and validator
Python tools, templates, `sysop`, `sysop-init`, `sysop-sudo` and `kb`: everything
needed on a remote apart from OS dependencies. The **agent distribution**
contains `sysop-delivery` and a per-user installer that checks for Pi and
installs or updates the extension. Pi itself is installed separately; it is
not required on remotes. The bundle `.deb` declares Python and PyYAML dependencies.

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

    make doctor                      # check runtime prerequisites
    sudo make install-bundle         # remote tools + templates + OKF Python scripts
    # On the agent host, after installing Pi separately:
    make agent                       # check Pi and enable/update sysop-delivery (no sudo)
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

Before initializing a project, install Python 3.9+ with PyYAML. Bundle
validation (`kb validate`, project `make validate`) and discovery (`kb scan`)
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

## Distributions

`make dist` produces `dist/sysop-bundle-<version>.tar.gz` and
`dist/sysop-agent-<version>.tar.gz` from the current checkout, including local
changes. Extract the desired archive and run `make install` (optionally with
`PREFIX` and `DESTDIR`). On the agent host, run `make agent` from its archive,
or the installed `sysop-agent-install`, as your Pi user **without sudo**.
It checks `${PI_BIN:-pi} --version` and copies/updates the extension under
`${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}/extensions/`. Use `/reload` in live Pi.
The installer does not install or update Pi itself.

`make deb` produces `sysop-bundle_<version>_all.deb` and
`sysop-agent_<version>_all.deb`; individual `dist-bundle`, `dist-agent`,
`deb-bundle`, and `deb-agent` targets are available. Install only the bundle on
remotes. The agent package has no bundle dependency. Debian and source payload
installation never changes user homes: after each agent package update run
`sysop-agent-install` as your Pi user to activate the new extension.

`make install`/`make uninstall` remain aliases for the bundle targets.
`sudo make install-agent` installs the agent payload and installer system-wide;
then run `sysop-agent-install` without sudo. `make uninstall-agent` removes
that payload but leaves the user's extension copy intact. Bundle and agent
payloads can coexist and be removed independently.

## Layout

| Path | Content |
|------|---------|
| `bin/sysop` | The wrapper. Settings by environment: `SYSOP_PATH` (or `--sysop-path`), `OKF_BUNDLE`, `SYSOP_STATE_DIR`, `SYSOP_SCRIPTS_DIR`, `PI_BIN`. |
| `bin/sysop-sudo` | Target-side runner. Shares the project and state settings above; always uses `/usr/bin/sudo` and `/etc`; tests replace them in-process. |
| `bin/sysop-init` | Creates and updates a project (`--update`, `--no-register`, `--no-git`). |
| `bin/kb` | The bundle reader and checker, installed system-wide next to `sysop`. |
| `share/sysop/project/` | `AGENTS.md`, `INIT.md`, `Makefile`, the pre-commit hook, `scripts/README.md`. |
| `share/sysop/bundle/` | Skeleton bundle: router, stub `localhost.md`, agent rules (`sysop`), empty indexes for users, findings and resolutions, and the documentation pages (`install`, `kb`, legacy `okn`, `sysop`), including `documentation/deprecations/` in every bundle. OpenCode and `okn` are deprecated; sysop no longer invokes or requires either tool. |
| `share/sysop/VERSION` | Package version. |
| `tests/run.sh`, `tests/kb.sh`, `tests/pi-wrapper.sh` | Smoke, filesystem/scanner and Pi integration tests (`make test`) using temporary state and mock agents and checks that agent runs never switch accounts. |
| `bin/sysop-agent-install` | Checks Pi and installs/updates delivery for the calling user. |
| `share/sysop/okf/` | Vendored scanner, validator and Apache-2.0 license. |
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
files to commit, current apply count, and route availability. Enter `d` to show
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
use the agent distribution's installer and reload the live session:

```sh
make agent                       # from checkout or agent tarball, without sudo
# Or after installing sysop-agent:
sysop-agent-install              # without sudo; checks Pi and copies/updates delivery
```

The agent payload lives at `$PREFIX/share/sysop-agent/pi/sysop-delivery.ts`
(`/usr/share/sysop-agent/pi/sysop-delivery.ts` for Debian). The bundle
distribution contains no extension. Payload installation alone does not enable
it; the user installer does. In a running Pi session, use `/reload` where
supported. Updates replace the user's extension copy, including older symlinks,
without overwriting the symlink target.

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

On the target, register the script's route as shown above. On the Pi
workstation, add that route under `remotes` in the private
`~/.sysop/pi-session` registry (file mode `0600`, directory mode `0700`). Keep
existing local routes under `projects`. Key each remote by the destination
you would use with `ssh <machine>` (a host alias or `user@host`), then by the
**target's** canonical project path and the Pi session ID. The value is the
route ID registered on that target:

```json
{
  "version": 1,
  "projects": {},
  "remotes": {
    "server-01": {
      "/srv/machine-project": {"session-a": "session-a", "session-b": "session-b"}
    },
    "server-02": {
      "/srv/machine-project": {"session-a": "session-a"}
    }
  }
}
```

Here `session-a` opens a backchannel to both servers, while `session-b` opens
its own backchannel to `server-01`. The SSH host key must already be trusted,
authentication must work without prompts, and the server must allow OpenSSH
remote Unix-socket forwarding. Use the same SSH account for delivery as for
route registration. Use one alias per remote account for a given Pi session.
Use the updated `sysop-sudo` on each target so it can discover the socket.

With the extension enabled, start, resume, or `/reload` the live session.
It discovers each target's home over SSH and opens the configured forwards
in the background. The target's `sysop-sudo` finds the socket by session ID;
no remote shell export is required. `/sysop-delivery` shows each destination's
status. Closing Pi closes its forwards. If a forward fails, local delivery
and other forwards remain available. Reload the session after fixing the
problem, and retry queued results on the target with
`sysop-sudo --deliver-pi-results`. One-shot `sysop` runs do not start a
listener or SSH tunnel.

#### Manual forwarding (legacy)

For a manual forward, register the route on the target and mirror the entry
under `projects` (not `remotes`) in the workstation registry. Use absolute
paths and get `<local-pi-socket>` from `/sysop-delivery`:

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

Keep the tunnel open during delivery. The older `SYSOP_PI_SSH_TARGET` and
`SYSOP_PI_SSH_REMOTE_HOME` settings still open a legacy single forward and
require the same socket export. Forward only to a trusted SSH account; that
account can submit results for explicitly registered routes.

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

`share/sysop/project` and `share/sysop/bundle` were taken from the project of
the machine where the package was written, with every machine, user and path
specific removed. `make test` fails on the user name, the hostname of that
machine, `/home/<user>` paths, and on any `type: Finding` or `type: Resolution`
concept or any script in the payload. Bump `share/sysop/VERSION` for a release
and tag `v<version>`.
