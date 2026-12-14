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
  (`--answer`), and runs a script as root only after approval in an interactive
  Pi session (`--sudo`, `--sudo --undo`), with a ledger and logs.

The package holds only what is the same on every machine. It contains no
findings, no resolutions and no scripts: those come from the machine they
belong to, and an agent writes them in that machine's project.

## Quick start

    make doctor                      # which tools and skill scripts are missing
    make install                     # sysop, sysop-init and kb into ~/.local
    sysop-init                       # project in ~/src/localhost
    cd ~/src/localhost && make check
    sysop "Follow INIT.md and document this machine"

Before initializing a project, install Python 3.9+ with PyYAML and the
`okf-generate` and `okf-consume` skills. Bundle validation runs
`python3 "$HOME/.agents/skills/okf-generate/scripts/validate.py" <bundle-root>`.
Set `OKF_VALIDATOR` if the script lives elsewhere. Discovery uses
`$HOME/.agents/skills/okf-consume/scripts/scan.py` (override with `OKF_SCANNER`).
Use `kb scan --grep "<text>"`, inspect relevant indexes, then `kb read <path>`.
There is no ranked/budgeted search, link expansion or bundle registry; old search
commands fail with migration guidance. `kb scan --json` exposes `.concepts[]`,
not the former search `.sources[]`. `OKF_BUNDLE` must be a directory; standalone
`kb` defaults to `$SYSOP_PATH/bundle` if set, otherwise `./bundle`.

Before the last command, configure Pi and its credentials for your own account.
Pi runs as the calling user, including root-result follow-ups; the wrapper never
switches to a `sysop` account. No agent server or dedicated account is required.
Pi must be on your `PATH`, or set `PI_BIN` to an accessible absolute path.
For a clear root-change request, the agent prepares the script, undo and
resolution first. It assesses the risk before asking for approval in interactive
Pi; a non-interactive `sysop` agent hands the prepared step over instead.
The non-interactive wrapper disables `ask_user`. The rules in `AGENTS.md` are
agent instructions, not a permission sandbox.
New agent state is private to your account.

Details, requirements, system-wide and `.deb` installs, update and uninstall:
[`share/sysop/bundle/documentation/install.md`](share/sysop/bundle/documentation/install.md)
(`sysop-init` copies it into every project as `bundle/documentation/install.md`).

## Layout

| Path | Content |
|------|---------|
| `bin/sysop` | The wrapper. Settings by environment: `SYSOP_PATH` (or `--sysop-path`), `OKF_BUNDLE`, `SYSOP_STATE_DIR`, `SYSOP_SCRIPTS_DIR`, `PI_BIN`, `SUDO_BIN`, `SYSOP_ETC_DIR`. |
| `bin/sysop-init` | Creates and updates a project (`--update`, `--no-register`, `--no-git`). |
| `bin/kb` | The bundle reader and checker, installed system-wide next to `sysop`. |
| `share/sysop/project/` | `AGENTS.md`, `INIT.md`, `Makefile`, the pre-commit hook, `scripts/README.md`. |
| `share/sysop/bundle/` | Skeleton bundle: router, stub `localhost.md`, agent rules (`sysop`), empty indexes for users, findings and resolutions, and the documentation pages (`install`, `kb`, legacy `okn`, `sysop`), including `documentation/deprecations/` in every bundle. OpenCode and `okn` are deprecated; sysop no longer invokes or requires either tool. |
| `share/sysop/VERSION` | Package version. |
| `tests/run.sh`, `tests/kb.sh`, `tests/pi-wrapper.sh` | Smoke, filesystem/scanner and Pi integration tests (`make test`) using temporary state and mock agents and checks that agent runs never switch accounts. |
| `packaging/control.in` | Debian control file for `make deb`. |

## Portability

Written and tested on Ubuntu 26.04 only. Nothing was run on Debian 11 to 13 or
Ubuntu 20.04 to 24.04. Pi follows the root rules in `AGENTS.md`; the wrapper
requires one signed approval per privileged run and runs the reviewed Git snapshot.
No service unit is shipped. See the
install guide's migration section for retiring previously installed tooling.

## Approve root scripts from pi-gui

1. Install the updated sysop on each execution host, including the local host if
   you run local scripts. Put the script, undo and resolution in that host's
   machine project. The tool does not sync files.
2. Load the trusted `share/sysop/pi/sysop-approval.ts` extension in **local** Pi
   (for example, copy it into `~/.pi/agent/extensions/` and reload or restart
   pi-gui). `make install` ships the file in `$PREFIX/share/sysop/pi/` but does
   not enable it. Start pi-gui with `SYSOP_APPROVAL_KEY` set to the absolute
   path of a dedicated SSH signing key, or its `.pub` file if the key can sign
   via your local SSH agent. Prefer a key that requires operator presence or
   confirmation; do not share the private key with target hosts.
3. As an administrator, put the public key in `/etc/sysop/approvers` on each
   target, including local targets. The root-owned OpenSSH allowed-signers file
   has a line of the form `sysop-approver namespaces="sysop-approval-v1" ssh-ed25519 AAAA…`
   (replace the key type and body with the real public key). Ensure neither
   the file nor its directory is writable by the execution account.
4. In the local session, ask Pi to use `sysop_approval` with the SSH alias or
   `user@alias` (or `local`), the absolute canonical project path, the explicit
   script name, and a risk assessment. For undo ask it to propose the last
   recorded undo. Already trust the target's SSH host key; the tool won't
   accept unknown keys. Read the full snapshot at the private local file path
   shown in the confirmation dialog, then approve or cancel.

Every apply and undo requires a new approval on a live channel. `--sudo --list`
remains standalone. Results go back to the approving session; the execution
host also keeps its usual ledger and log. No remote Pi is required. The review
is limited to inspectable UTF-8 snapshot files and a 256 KiB approval request.

**Sudo is separate:** the execution host runs `sudo -n`. If its policy requires
an interactive password or TTY, the run fails; the tool never collects a sudo
password. Do not grant blanket passwordless Bash access to make this work.
The gate protects the trusted sysop workflow, not other sudo commands or against
arbitrary same-account code with access to the approval key.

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
`--export` are rejected. `--help`, `--version` and `--sudo --list` do not need Pi.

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
