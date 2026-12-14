# sysop

A helper package for administering a Debian-based machine with an AI agent
([Pi](https://pi.dev)). It targets any Debian derivative (Debian,
Ubuntu, Mint, Raspberry Pi OS, ...) that has `bash`, `git`, `jq`, `make` and
`dpkg`. Pi, `okn` and the OKF validator are installed separately; the `.deb`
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
  (`--answer`), and runs a script as root only after you reviewed it on your
  terminal (`--sudo`, `--sudo --undo`), with a ledger and logs.

The package holds only what is the same on every machine. It contains no
findings, no resolutions and no scripts: those come from the machine they
belong to, and an agent writes them in that machine's project.

## Quick start

    make doctor                      # which tools are missing (okn, pi, ...)
    make install                     # sysop, sysop-init and kb into ~/.local
    sysop-init                       # project in ~/src/localhost
    cd ~/src/localhost && make check
    sysop "Follow INIT.md and document this machine"

Before initializing a project, install Python 3.9+ with PyYAML and the
`okf-generate` skill. Bundle validation runs
`python3 "$HOME/.agents/skills/okf-generate/scripts/validate.py" <bundle-root>`.
Set `OKF_VALIDATOR` if the script lives elsewhere. `okn` is still used for
reading and search.

Before the last command, configure Pi and its credentials for your own account.
Pi runs as the calling user, including root-result follow-ups; the wrapper never
switches to a `sysop` account. No agent server or dedicated account is required.
Pi must be on your `PATH`, or set `PI_BIN` to an accessible absolute path.
Only reviewed root scripts use `sudo`, after terminal confirmation. For a clear
root-change request, the agent prepares the script, undo and documentation first,
then asks you to run `sysop --sudo`; it does not ask for preparation approval.
The wrapper supplies this non-interactive workflow on every Pi invocation and
disables the `ask_user` dialog tool. The root rules in `AGENTS.md` are agent
instructions, not a Pi-enforced permission sandbox.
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
| `share/sysop/bundle/` | Skeleton bundle: router, stub `localhost.md`, agent rules (`sysop`), empty indexes for users, findings and resolutions, and the documentation pages (`install`, `kb`, `okn`, `sysop`). |
| `share/sysop/VERSION` | Package version. |
| `tests/run.sh`, `tests/pi-wrapper.sh` | Smoke and Pi integration tests (`make test`) using temporary state and mock agents and checks that agent runs never switch accounts. |
| `packaging/control.in` | Debian control file for `make deb`. |

## Portability

Written and tested on Ubuntu 26.04 only. Nothing was run on Debian 11 to 13 or
Ubuntu 20.04 to 24.04. Pi follows the root rules in `AGENTS.md`; the wrapper
requires human confirmation on `/dev/tty` and runs the reviewed git snapshot.
No service unit or agent-specific configuration template is shipped. See the
install guide's migration section for retiring previously installed tooling.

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
