---
type: Documentation
title: Install
description: How to install the Pi-based sysop package, configure Pi and project paths, create or update a machine project, and uninstall the tooling.
tags: [documentation, install, sysop, package, debian, pi]
status: draft
generated: { by: "pi/gpt-6.2-sol", at: "2026-12-14T22:54:27Z" }
sources:
  - id: wrapper
    resource: file://@SYSOP_BIN@
    title: sysop wrapper
  - id: init
    resource: file://@SYSOP_BIN@-init
    title: sysop-init
  - id: packaging
    resource: sysop package checkout Makefile (install and deb targets)
    title: Package build and installation rules
  - id: pi
    resource: https://pi.dev
    title: Pi installation and CLI documentation
---

# Overview

The package contains the [sysop](sysop.md) wrapper, `sysop-init`, [kb](kb.md),
agent instructions and an empty knowledge bundle. Findings, resolutions, root
scripts and machine facts belong to each machine's project, not this package.

The wrapper runs Pi locally as the calling user, including root-result
follow-ups. It never switches to a `sysop` account. Only reviewed scripts run
as root through `--sudo`, with a signed approval from the live Pi backchannel.
No agent server or systemd unit is shipped.[^wrapper]

# Requirements

| Tool or configuration | Needed for | Setup |
|---|---|---|
| `bash`, `git`, `jq`, `make`, standard GNU utilities | Wrapper, project creation, checks and hooks | Debian packages; `dpkg` is needed for package builds |
| `sudo`, `ssh-keygen` | Reviewed root execution only | Debian `sudo` and `openssh-client` packages; install the approval public key and use existing non-interactive sudo authorization |
| `flock` | One Pi run per state directory, preventing ambiguous script attribution | Debian `util-linux` package |
| Pi CLI and its runtime | Local agent runs | Install from <https://pi.dev>; use a binary on your `PATH`, or set `PI_BIN` to an absolute path[^pi] |
| Pi model credentials | Model access | Configure Pi for your own account; keep secrets outside the project and bundle |
| Project and state access | Reading and writing sessions, ledger, scripts, docs and repository objects | Use locations writable by your account; do not grant world access to conversations |
| [kb](kb.md) and the `okf-consume` skill's scanner | Direct bundle reads, concept discovery and project checks | `kb` is supplied by this package; install the skill separately |
| Python 3.9+, PyYAML and the `okf-generate` skill's validator | OKF 0.3 validation in `make check`, the commit hook and `kb validate` | Debian packages `python3` and `python3-yaml`; install the skill separately |
| `etckeeper` | Optional `/etc` history and rollback records | Debian `etckeeper` package |

To validate a project bundle directly, run this from the project directory:

```bash
python3 "$HOME/.agents/skills/okf-generate/scripts/validate.py" bundle
```

`make validate` and `kb validate` use that script by default. Export
`OKF_VALIDATOR` with an absolute script path if the skill is installed elsewhere.
Discovery uses `$HOME/.agents/skills/okf-consume/scripts/scan.py`; export
`OKF_SCANNER` with an absolute path to override it. Direct reads and `kb check`
do not require the scanner. `make doctor` checks the caller's tools, the
configured Pi executable, PyYAML and both skill scripts, but cannot prove that
credentials or project permissions work. The Debian package installs the
declared APT dependencies; install Pi and both OKF skills separately. Make `pi` available on
the caller's `PATH` or set `PI_BIN` before running `sysop`.[^pi]

Root setup remains a reviewed machine-project script. A target does not need
Pi, but `--no-continue` does not bypass the approval requirement. Set up the
[local approval extension and target trust](sysop.md#approval-in-local-pi-gui)
before attempting a privileged run.

# Install the package

From the package checkout:

```bash
make doctor
make install                    # default PREFIX: ~/.local
```

For a system-wide installation, use a system-wide prefix:

```bash
sudo make install PREFIX=/usr
# Or build and install the Debian package:
make deb
sudo apt install ./dist/sysop_*_all.deb
```

`make install` copies `sysop`, `sysop-init` and `kb` into `$PREFIX/bin`, with the
payload in `$PREFIX/share/sysop`; `DESTDIR` is supported. Use a prefix on your
`PATH`.
`make dist` archives committed source files. `sysop --version` reports the
package version without starting Pi.

Do not use the package payload directory as the machine project. In particular,
`PREFIX=/usr/local` puts the payload at the wrapper's default project path,
`/usr/local/share/sysop`; select a separate project with `SYSOP_PATH` or
`--sysop-path` in that case.

# Configure Pi and project paths

Normal prompts and root-result follow-ups run as your own account, with your
home, environment and Pi credentials. No dedicated `sysop` account or
passwordless account-switching sudoers rule is needed. If you previously added
a rule solely for switching this wrapper to `sysop`, remove that obsolete rule
with `visudo`; the wrapper no longer uses it.[^wrapper]

| Setting | Purpose |
|---|---|
| `SYSOP_PATH` or `--sysop-path DIR` | Machine project containing `AGENTS.md`, `scripts/` and `bundle/` |
| `SYSOP_STATE_DIR` | Ledger, run logs, Pi conversations and session pointers; defaults to `~/.local/state/sysop` (or `$XDG_STATE_HOME/sysop`) |
| `OKF_BUNDLE` | Bundle directory only; sysop defaults to `$SYSOP_PATH/bundle`; standalone `kb` uses that when `SYSOP_PATH` is set, otherwise `./bundle` |
| `OKF_SCANNER`, `OKF_VALIDATOR` | Optional absolute paths to the consumer scanner and generator validator |
| `PI_BIN` | Executable name on your `PATH`, or an accessible absolute executable path |

Use the same state location for `--sudo` calls and normal agent runs. New
agent-created state is private to your account; atomic `last-session` files have
mode 600. Existing files are not recursively repermissioned by the wrapper.

Install `kb` on your `PATH`; every project includes its guide at
`bundle/documentation/kb.md`. `okn` is retired and not required. No bundle
registration is performed. Relative bundle paths resolve from the caller's
working directory; use an absolute `OKF_BUNDLE` to work from anywhere.

# Create the project for a machine

```bash
sysop-init ~/admin/localhost
cd ~/admin/localhost
make check
SYSOP_PATH="$PWD" sysop "Follow INIT.md and document this machine"
```

Before the final command, configure Pi credentials for your own account. The
default `sysop-init` destination is `~/src/localhost`.

`sysop-init` copies `AGENTS.md`, `INIT.md`, `Makefile`, the commit hook,
`scripts/README.md` and the bundle skeleton. It initializes git and the first
commit, enables the hook, and records the destination in `~/.config/sysop/project`. Set `SYSOP_PATH`
explicitly when invoking the wrapper; its default is `/usr/local/share/sysop`.
Existing files are kept unless they are managed files and `--update` was used.[^init]

The stub `bundle/localhost.md` tells the agent to follow `INIT.md` and document
the machine read-only. No findings, resolutions or machine root scripts are
provided by the package.

# Update and migration

Updating has two separate steps: install the new commands and payload, then
refresh the managed files in **each machine project**. Installing the Debian
package alone does not update existing projects.[^packaging][^init]

## 1. Install the new package

From the sysop source checkout, build and install the desired version. For
version 0.2.5:

```bash
cd /path/to/sysop
make check
make deb
sudo apt install ./dist/sysop_0.2.5_all.deb
sysop --version
```

If the `.deb` has already been built or downloaded, skip the build commands.
Use the exact new package filename, rather than a wildcard that can select
older packages in `dist/`. If its checksum file is available, verify it from
the checkout before installation:

```bash
sha256sum -c dist/sysop_0.2.5_all.deb.sha256
```

A checksum detects corruption; it does not authenticate an untrusted package
unless the expected checksum came from a trusted source.

For a non-Debian-package installation, reinstall with the **same prefix** used
originally instead of running APT:[^packaging]

```bash
make install                    # per-user installation in ~/.local
# Or, for an existing system-wide source installation:
sudo make install PREFIX=/usr
```

Check `command -v sysop sysop-init kb` if `sysop --version` still reports an old
version: a per-user or other installation earlier on `PATH` may hide the new
commands. Do not mix installation methods or prefixes unintentionally.

## 2. Refresh each machine project

Run this as the project owner, not with `sudo`. Save or commit local changes
first: `--update` replaces managed files, including any local edits to them.
The default project path is `~/src/localhost`; substitute your actual path.[^init]

```bash
cd ~/src/localhost
git status --short              # save or commit pending changes before continuing
sysop-init --update .
git status --short
git diff                        # review refreshed files and any migration work
make check
# After reviewing, stage only the intended files and commit them:
git add <reviewed-files>
git commit -m "Update sysop project to 0.2.5"
```

Alternatively, invoke `sysop-init --update ~/src/localhost` from any directory,
then change into that project to review and check it. Repeat for every project.
The update does not create a commit automatically.[^init]

`--update` refreshes managed instructions, the Makefile, the hook, `bundle/agents/sysop.md`,
and the documentation pages `install.md`, `sysop.md`, `okn.md`, `kb.md` and the
shipped [deprecation records](deprecations/index.md).
It preserves existing machine-specific bundle files, indexes, logs and everything
in `scripts/`, and seeds missing template files.[^init] New documentation links
may therefore need to be added manually to an existing documentation index.

## 3. Complete legacy migrations

If an existing bundle still declares 0.2, migrate its root
`bundle/index.md` and content to 0.3 rather than overwriting the index, then
run `make validate`. Every bundle must retain `documentation/deprecations/index.md`.
For an older project, add a link to `deprecations/` in its documentation index:
`--update` seeds the new section but preserves existing indexes.[^init]

The [okn integration](deprecations/okn.md) is retired. Replace registry keys with
bundle directory paths, and replace old search commands with `kb scan` followed
by selected file reads. The scanner provides inventories and trust metadata,
not ranked, token-budgeted snippets or link expansion. `kb scan --json` uses
`.concepts[]`, not the former `.sources[]`. The package does not uninstall
separately installed `okn` binaries, remove registries or stop viewer services.

The package ships no OpenCode configuration, agent rules or sysop systemd
units. Upgrading removes the retired files from the installed package
payload. Existing project copies (`opencode.jsonc` and
`bundle/agents/opencode.md`) are not automatically deleted, because they may
contain local changes. Review and remove those obsolete copies and their index
links when migrating. Likewise, an already-installed machine service must be
retired with the reviewed undo of its installation script; package installation
does not stop services or remove files from `/etc`.

Existing agent sessions are not converted. Start with `sysop --new` after
migration. Keep the ledger and logs while an undo may be needed; an old run can
be undone from the `sysop_approval` tool, which does not need the original Pi session.

# Uninstall

```bash
make uninstall                  # use the same PREFIX as installation
# Or: sudo apt remove sysop
```

This removes the commands and package payload. Projects, per-account
configuration, Pi credentials and state remain. Delete state only when no root
run needs undoing; `applied.tsv` determines what `--sudo --undo` does next.

# Verify

```bash
sysop --version
command -v sysop sysop-init kb sudo flock python3
command -v -- "${PI_BIN:-pi}"
python3 -c 'import yaml'
kb help
test -r "${OKF_SCANNER:-$HOME/.agents/skills/okf-consume/scripts/scan.py}"
# In the machine project:
make check
SYSOP_PATH="$PWD" sysop --sudo --list
```

A human should additionally verify Pi's executable and configured credentials
under their own account, and access to the selected project and state.
Do not print credentials or include them in the knowledge bundle.

# Not verified

Project permissions and provider authentication have not been verified on a
second machine. Package smoke and Pi integration tests use temporary projects
and mocked agents; they do not prove a
live provider connection. The package has been tested on Ubuntu 26.04, not on
Debian 11–13 or Ubuntu 20.04–24.04.

# Documented in

[sysop](sysop.md), [kb](kb.md), [Deprecations](deprecations/index.md)

[^wrapper]: The sysop wrapper's caller-owned Pi runs, configuration, session handling and reviewed root execution.
[^init]: The sysop-init managed/seed copy rules, git setup and tool checks.
[^packaging]: The source checkout Makefile builds `dist/sysop_<version>_all.deb` with `make deb` and installs the commands and payload with `make install`, honoring `PREFIX` and `DESTDIR`.
[^pi]: Pi's installation and CLI documentation.
