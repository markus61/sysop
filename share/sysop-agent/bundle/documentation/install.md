---
type: Documentation
title: Install
description: How to install the Pi-based sysop package, configure Pi and project paths, create or update a machine project, and uninstall the tooling.
tags: [documentation, install, sysop, package, debian, pi]
status: draft
generated: { by: "pi/gpt-6.1-sol", at: "2026-12-19T15:44:48Z" }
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
  - id: runner
    resource: file://@SYSOP_BIN@-sudo
    title: sysop-sudo
  - id: remote
    resource: file://@SYSOP_BIN@-remote
    title: sysop-remote
---

# Overview

Two packages, by role:[^packaging]

| Package | Where | Contents |
|---|---|---|
| `sysop-bundle` | Every machine | `sysop-sudo`, `sysop-results`, `sysop-init`, [kb](kb.md), the empty knowledge bundle, and the OKF scanner and validator |
| `sysop-agent` | Only the workstation that runs Pi Roam | The Pi Roam plugin, `AGENTS.md`, `INIT.md`, agent rules, this page and the sysop page, the [sysop](sysop.md) wrapper for the Pi CLI, `sysop-agent-install`, and `sysop-remote` with the matching `sysop-bundle` package for other hosts |

A remote needs neither Pi nor agent instructions. `sysop-agent` requires
`sysop-bundle` and Pi Roam. Pi Roam is no Debian package: install it first, as
your own user. The installation of `sysop-agent` stops if no user has it.

Findings, resolutions, root scripts and machine facts belong to each machine's
project, not to these packages.[^packaging]

The wrapper runs Pi locally as the calling user. `sysop-sudo` runs root
scripts after terminal confirmation on the execution host, under its existing
sudo policy. No agent server or systemd unit is shipped.[^wrapper][^runner]

# Requirements

| Tool or configuration | Needed for | Setup |
|---|---|---|
| `bash`, `git`, `jq`, standard GNU utilities | Project creation, checks and hooks | Debian packages; `make` and `dpkg` are needed only to install from source or build packages |
| `sudo`, Python 3.9+ | Target-side root execution | Debian `sudo` and `python3` packages; use the target’s existing sudo policy |
| `flock`, `setpriv` | Serialize Pi runs and launch Pi with Linux `no_new_privs` | Debian `util-linux` package |
| Pi Roam 1.12.0 or later | `sysop-agent` | Install from <https://pi.dev> as your own user, before the package |
| Pi CLI, latest stable release | The `sysop` command only | Install from <https://pi.dev>; `sysop-agent-install` updates it; use a binary on your `PATH`, or set `PI_BIN` to an absolute path[^pi] |
| Pi model credentials | Model access | Configure Pi for your own account; keep secrets outside the project and bundle |
| Project and state access | Reading and writing sessions, ledger, scripts, docs and repository objects | Use locations writable by your account; do not grant world access to conversations |
| [kb](kb.md) and the `okf-consume` skill's scanner | Direct bundle reads, concept discovery and project checks | Both `kb` and the scanner are in `sysop-bundle` |
| Python 3.9+, PyYAML and the `okf-generate` skill's validator | OKF 0.3 validation in `kb check`, the commit hook and `kb validate` | Debian packages `python3` and `python3-yaml`; validator included in `sysop-bundle` |
| `etckeeper` | Optional `/etc` history and rollback records | Debian `etckeeper` package |

To validate the bundle and check its links, run this from the project directory:

```bash
kb check
```

`kb validate` only validates. Validation and discovery use the
bundled Python scripts in the payload's `okf/` directory; no separate skill
installation is needed. Export `OKF_VALIDATOR` or `OKF_SCANNER` to override a
script path explicitly. Direct reads and `kb check` do not require the scanner.
`make doctor` checks tools, Pi, PyYAML and the bundled scripts, but cannot prove
credentials or project permissions work. The bundle Debian package installs
the declared APT dependencies. Install Pi separately only on hosts where you
use the `sysop` command; make `pi` available on `PATH` or set `PI_BIN`.[^packaging][^pi]

The execution host does not need Pi. Review each script separately, then run
[`sysop-sudo`](sysop.md#terminal-confirmation) in a terminal on that host.[^runner]

# Install the package

For a system-local install, run these commands yourself from the package checkout:

```bash
make doctor
make check
sudo make install-bundle        # every machine; default PREFIX: /usr/local
sudo make install-agent         # only where Pi Roam runs
hash -r
command -v sysop-sudo sysop-results sysop-init kb
```

The commands are installed in `/usr/local/bin`. The templates go in
`/usr/local/share/sysop-package`, separate from the default machine project
`/usr/local/share/sysop`. The installer does not update the machine project.
For a per-user install, run `make install PREFIX="$HOME/.local"` without sudo.
Any other prefix also uses `$PREFIX/share/sysop-package`. `DESTDIR` is
supported for staging. `make dist` builds independent
`sysop-bundle-@VERSION@.tar.gz` and `sysop-agent-@VERSION@.tar.gz` archives from
the current checkout, including local changes. Extract the desired archive and
run its `make install` with the same prefix options.[^packaging]

On the workstation, install Pi Roam and sign in to a model provider as your own
account. After every install or update of the agent package, run
`sysop-agent-install` as your Pi user, **without sudo**. It installs the plugin
in `${XDG_CONFIG_HOME:-$HOME/.config}/pi/plugins/sysop-roam`. Load it with
`pi-roam apply`. If the Pi CLI is there, it is updated with `pi update --self`
(`--no-pi-update` skips that). Package installation never changes user
homes.[^packaging]

Versions before 0.6.0 installed an extension for the Pi CLI and Pi GUI,
`~/.pi/agent/extensions/sysop-delivery.ts`. It is no longer shipped or updated.
Remove it when you work only in Pi Roam.

The Debian package is a separate install option. It uses `/usr/bin` and
`/usr/share/sysop-package`; it does not install into `/usr/local`. Use the source
install above if you want the commands in `/usr/local/bin`.[^packaging]

**After installation:** if a project already exists, [refresh it as the
project owner](#2-refresh-each-machine-project). Do not run that step with sudo.
For a new project, follow [Create the project for a machine](#create-the-project-for-a-machine).

# Configure Pi and project paths

Pi prompts run as your own account, with your
home, environment and Pi credentials. No dedicated `sysop` account or
passwordless account-switching sudoers rule is needed. If you previously added
a rule solely for switching this wrapper to `sysop`, remove that obsolete rule
with `visudo`; the wrapper no longer uses it.[^wrapper]

| Setting | Purpose |
|---|---|
| `SYSOP_PATH` or `--sysop-path DIR` | Machine project containing `scripts/` and `bundle/` |
| `SYSOP_STATE_DIR` | Ledger, run logs, Pi conversations and session pointers; defaults to `~/.local/state/sysop` (or `$XDG_STATE_HOME/sysop`) |
| `OKF_BUNDLE` | Bundle directory only; sysop defaults to `$SYSOP_PATH/bundle`; standalone `kb` uses that when `SYSOP_PATH` is set, otherwise `./bundle` |
| `OKF_SCANNER`, `OKF_VALIDATOR` | Optional absolute paths to the consumer scanner and generator validator |
| `PI_BIN` | Executable name on your `PATH`, or an accessible absolute executable path |

Use the same state location for `sysop-sudo` calls and normal agent runs. New
agent-created state is private to your account; atomic `last-session` files have
mode 600. Existing files are not recursively repermissioned by the wrapper.

Install `kb` on your `PATH`; every project includes its guide at
`bundle/documentation/kb.md`. No bundle
registration is performed. Relative bundle paths resolve from the caller's
working directory; use an absolute `OKF_BUNDLE` to work from anywhere.

# Set up another host

The agent stays on the workstation. The host needs Debian, `sudo` for your
account, an entry in `~/.ssh/config` or `user@host`, a known host key, and a login
without a password prompt. Run this on the workstation:[^remote]

```bash
sysop-remote install server-01   # sysop-bundle and the project; asks for sudo there
sysop-remote check server-01     # later; takes several hosts
```

`install` shows what the host calls itself and its steps, and asks first. It
refuses if the project on the host has uncommitted changes. Repeat it after
updating sysop on the workstation. `--path` selects another project directory
than `/usr/local/share/sysop`.

Then add the host in Pi Roam: Settings of a project or Global, New, SSH host.
Start a session on it in its sysop project. The plugin gives the agent the rules
for that host, and results come back to the session. Its Knowledge tab searches
the bundle of that host and opens the pages. Roam runs its helper
`pi-env` there; no agent instructions are copied to the host.

Workspaces in `~/.sysop/<host>/` from versions before 0.6.0 are no longer updated.
Delete them when you no longer open them. Keep `~/.sysop/outbox/`.

# Create the project for a machine

Do this on every machine, as the user who will own the project (not with sudo).
The default directory is `$SYSOP_PATH`, else `~/src/localhost`:

```bash
sysop-init
```

If you cannot create the directory, `sysop-init` prints the command that does.
It creates `bundle/` and `scripts/`, a git repository **of its own for this
machine**, and the first commit. The repository tracks only `bundle/` and
`scripts/`; the generated `.gitignore` excludes everything else, including
itself. A hook runs `kb check` before each commit.
Another adds `Pi-Session: <id>` to commits made by a Pi agent; `sysop-sudo` adds
the session named in the script. If git has no identity,
`sysop-init` sets one for this repository, because `sysop-sudo` commits
too.[^init]

Where `sysop-agent` is installed, it also writes `AGENTS.md`, `INIT.md`,
`bundle/agents/` and two skills in `.agents/skills/`, which agents load only when
needed: `sysop-root-change` for root changes and `sysop-docs` for writing the bundle; `--no-agent` leaves them out. Pi lists project
skills only after you trust the project. Then document the machine:

```bash
SYSOP_PATH="$HOME/src/localhost" sysop "Follow INIT.md and document this machine"
```

Existing files are kept unless they are managed files and `--update` was
used.[^init]

The stub `bundle/localhost.md` tells the agent to follow `INIT.md` and document
the machine read-only. No findings, resolutions or machine root scripts are
provided by the package.

# Update and migration

Updating has two separate steps: install the new commands and payload, then
refresh the managed files in **each machine project**. Installing the Debian
package alone does not update existing projects.[^packaging][^init]

## 1. Install the new package

For a system-local install, use the `make` commands above. If you use
APT instead, build and install the desired version by exact filename:

```bash
cd /path/to/sysop
make check
make deb
sudo apt install ./dist/sysop-bundle_@VERSION@_all.deb
# Where Pi Roam runs, install both:
# sudo apt install ./dist/sysop-bundle_@VERSION@_all.deb ./dist/sysop-agent_@VERSION@_all.deb
# sysop-agent-install             # as your Pi user, without sudo
```

If the `.deb` has already been built or downloaded, skip the build commands.
Use the exact new package filename, rather than a wildcard that can select
older packages in `dist/`. If its checksum file is available, verify it from
the checkout before installation:

```bash
sha256sum -c dist/sysop-bundle_@VERSION@_all.deb.sha256
```

A checksum detects corruption; it does not authenticate an untrusted package
unless the expected checksum came from a trusted source.

For a source installation using a nondefault prefix, reuse its `PREFIX` when
updating. Clear your shell's command cache (`hash -r` in Bash), then run
`type -a sysop-sudo sysop-results sysop-init kb` to detect older copies on `PATH`. Use
matching tools from the same directory; `sysop --version` alone does not tell
you which runner your shell will execute.[^packaging]

## 2. Refresh each machine project

Run this as the project owner, not with `sudo`. Save or commit local changes
first: `--update` replaces managed files, including any local edits to them.
The default project path is `~/src/localhost`; substitute your actual path.[^init]

```bash
cd ~/src/localhost
git status --short              # save or commit pending changes before continuing
/usr/local/bin/sysop-init --update .   # use /usr/bin/sysop-init for the .deb
git status --short
git diff                        # review refreshed files and any migration work
kb check
# After reviewing, stage only the intended files and commit them:
git add <reviewed-files>
git commit -m "Update sysop project to @VERSION@"
```

Alternatively, invoke `sysop-init --update ~/src/localhost` from any directory,
then change into that project to review and check it. Repeat for every project.
The update does not create a commit automatically.[^init]

Projects from before 0.3.0 also tracked `AGENTS.md`, `INIT.md`, the `Makefile`
and other files. `--update` removes everything outside `bundle/` and `scripts/`
from the git index, lists it, and leaves the files on disk. **Changes to them
are no longer versioned.** Move machine files worth keeping under `scripts/`
before you commit. The old `Makefile` is no longer needed.[^init]

`--update` refreshes the agent instructions and skills, the hook, `bundle/agents/sysop.md`,
and the documentation pages `kb.md` and, where `sysop-agent` is installed,
`install.md` and `sysop.md`.
It refreshes the shipped links in the agents and documentation indexes without
replacing local entries or prose. It preserves machine-specific bundle files,
logs and existing files in `scripts/`, and seeds missing template files.[^init]

## 3. Complete legacy migrations

If an existing bundle still declares 0.2, migrate its root
`bundle/index.md` and content to 0.3 rather than overwriting the index, then
run `kb validate`.[^init]
Review older project-owned pages (for example `getting-started.md`,
`interactive-agents.md` or `sysop-remote.md`) and index prose for retired
`sysop --sudo`, `--no-continue` or agent-server instructions. Replace active
directions with the [operator handoff](sysop.md#terminal-confirmation); keep
historical records clearly labeled. The update does not edit these pages.

Pages of retired tools are no longer shipped. `--update` does not delete the
copies in a project (`documentation/okn.md`, `documentation/deprecations/`,
`agents/opencode.md`, `opencode.jsonc`), because other pages may link to them.
Remove them and their links when you migrate. Package installation does not stop
services or uninstall other tools.

Existing agent sessions are not converted. Start with `sysop --new` after
migration. Keep the ledger and logs while an undo may be needed; an old run can
be undone with `sysop-sudo --undo`, which does not need the original Pi session.

# Uninstall

```bash
sudo make uninstall             # system-local install; use the same PREFIX
# Or: sudo apt remove sysop-bundle
# Agent payload: sudo make uninstall-agent (or sudo apt remove sysop-agent)
```

This removes the commands and package payload. **Projects stay as they are**,
with their git history, also after `apt purge`; so do per-account configuration,
Pi credentials and state. You can still commit in a project; its hook then skips
`kb check` with a warning. Delete a project yourself if you no longer need it. Delete state only when no root
run needs undoing; `applied.tsv` determines what `sysop-sudo --undo` does next.

# Verify

```bash
command -v sysop-sudo sysop-results sysop-init kb sudo python3
python3 -c 'import yaml'
kb help
# Where Pi Roam runs, without sudo:
sysop --version
sysop-agent-install
# In the machine project:
kb check
SYSOP_PATH="$PWD" sysop-sudo --list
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

[sysop](sysop.md), [kb](kb.md)

[^wrapper]: The sysop wrapper's caller-owned Pi runs, configuration, session handling and agent-side privilege restrictions.
[^init]: The sysop-init managed/seed copy rules, git setup and tool checks.
[^packaging]: The checkout Makefile builds independent sysop-bundle and sysop-agent archives and Debian packages; install-bundle and install-agent honor PREFIX and DESTDIR. The agent package checks for Pi Roam, and sysop-agent-install installs the plugin as the calling user; no package maintainer script changes user homes.
[^pi]: Pi's installation and CLI documentation.

[^runner]: The sysop-sudo CLI and terminal confirmation workflow.
[^remote]: `sysop-remote --help`, and the plugin in `share/sysop-agent/roam/` of the package.
