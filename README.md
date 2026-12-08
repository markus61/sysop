# sysop

A helper package for administering a Debian-based machine with an AI agent
([OpenCode](https://opencode.ai)). It targets any Debian derivative (Debian,
Ubuntu, Mint, Raspberry Pi OS, ...) that has `bash`, `git`, `jq`, `make` and
`dpkg`.

It gives every machine the same workflow:

- **A project per machine** (`/usr/local/share/sysop` by default), one git repository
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

    make doctor                      # which tools are missing (okn, opencode, ...)
    make install                     # sysop and sysop-init into ~/.local
    sysop-init                       # project in /usr/local/share/sysop
    cd /usr/local/share/sysop && make check
    sysop "Follow INIT.md and document this machine"

New here? Read [`getting-started.md`](share/sysop/bundle/documentation/getting-started.md).

Details, requirements, system-wide and `.deb` installs, update and uninstall:
[`share/sysop/bundle/documentation/install.md`](share/sysop/bundle/documentation/install.md)
(`sysop-init` copies it into every project as `bundle/documentation/install.md`).

Building and changing the package (layout, make targets, `.deb`, release checklist):
[`share/sysop/bundle/documentation/packaging.md`](share/sysop/bundle/documentation/packaging.md).

## Layout

| Path | Content |
|------|---------|
| `bin/sysop` | The wrapper. Settings by environment: `SYSOP_PATH` (or `--sysop-path`), `OKF_BUNDLE`, `SYSOP_STATE_DIR`, `SYSOP_SCRIPTS_DIR`, `OPENCODE_BIN`, `SUDO_BIN`, `SYSOP_ETC_DIR`. |
| `bin/sysop-init` | Creates and updates a project (`--update [--force]`, `--no-register`, `--no-git`). `--update` refuses uncommitted changes, honours `.sysop-keep` and backs up replaced files to `.sysop-update/`. |
| `bin/kb` | The bundle reader and checker, installed system-wide next to `sysop`. |
| `share/sysop/systemd/` | `sysop-opencode.service` and `sysop-okn-view.service`, the OpenCode server and bundle viewer units (the `.deb` installs and enables it, see `install.md`). |
| `share/sysop/project/` | `AGENTS.md`, `INIT.md`, `Makefile`, `opencode.jsonc.in`, the pre-commit hook, `scripts/README.md`. |
| `share/sysop/bundle/` | Skeleton bundle: router, stub `localhost.md`, agent rules (`opencode`, `sysop`), empty indexes for users, findings and resolutions, and the documentation pages (`getting-started`, `install`, `kb`, `okn`, `sysop`). |
| `share/sysop/VERSION` | Package version. |
| `tests/run.sh` | Smoke test (`make test`) in a temporary `HOME`. |
| `packaging/control.in` | Debian control file for `make deb`. |

## Portability

Written and tested on Ubuntu 26.04 only. Nothing was run on Debian 11 to 13 or
Ubuntu 20.04 to 24.04. `opencode.jsonc` denies `sudo`, `doas`, `su`, `pkexec` and
`sysop --sudo` to agents: root runs only when a human types `sysop --sudo` in a
terminal. The `.deb` creates the `sysop` account, the password file and the server unit; the
server needs a system-wide `opencode` and a model login (see `install.md`).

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
