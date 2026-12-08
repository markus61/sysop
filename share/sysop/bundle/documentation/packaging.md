---
type: Documentation
title: Packaging
description: How the sysop package is built and changed (repository layout, what it ships and what it never ships, make targets, .deb and tarball, release checklist). Read it when you change or release the package. To install a prepared package, read Install.
tags: [documentation, packaging, sysop, package, debian]
status: draft
generated: { by: opencode/claude-sonnet-5-5, at: 2026-12-07T09:00:00Z }
---

# Overview

The sysop package holds what is the same on every Debian-based machine: the
[sysop](/documentation/sysop.md) wrapper, `sysop-init`, [kb](/documentation/kb.md),
the agent rules (`AGENTS.md`, `INIT.md`) and the empty bundle skeleton. It is a git
repository with a `Makefile`. Installing a
finished package on another machine is described in [Install](/documentation/install.md);
this page is for the person who builds it. Releases are built on a packaging host and pushed from there to the public repository.

It never holds findings, resolutions, scripts or machine facts: those belong to the
project of one machine.

# Repository layout

| Path | Content |
|------|---------|
| `bin/sysop`, `bin/sysop-init`, `bin/kb` | The three commands, installed to `$PREFIX/bin` |
| `share/sysop/` | Payload, installed to `$PREFIX/share/sysop` |
| `share/sysop/VERSION` | Package version, used by `make deb`, `make dist` and `sysop --version` |
| `share/sysop/project/` | Files `sysop-init` copies into a new project: `AGENTS.md`, `INIT.md`, `Makefile`, the commit hook, `opencode.jsonc`, `scripts/README.md`, the bundle skeleton |
| `share/sysop/systemd/*.service` | `sysop-opencode.service` (OpenCode server) and `sysop-okn-view.service` (`okn view` of the bundle, `127.0.0.1:9999`). `make deb` also installs them to `/usr/lib/systemd/system/` |
| `packaging/control.in` | Template of the Debian control file |
| `packaging/postinst` | Maintainer script of the `.deb`: creates the `sysop` service account (system user, no login, locked, home `/var/lib/sysop` mode 700) and the project directory `/usr/local/share/sysop` (`sysop:sysop`, 2775), the state directory `/var/lib/sysop-state`, the server password file (random, mode 640), adds `$SUDO_USER` to group `sysop`, enables both units and starts them when `/usr/local/bin/opencode` (server) or `okn` and the bundle (viewer) exist. `prerm` disables it on removal. No data is removed on uninstall |
| `packaging/prerm`, `packaging/postrm` | Disable the unit on removal; `daemon-reload` |
| `tests/run.sh` | Smoke test: creates a project in a temporary `HOME` and verifies it |

# What the package ships and what it does not

| Ships | Does not ship |
|-------|---------------|
| `sysop`, `sysop-init`, `kb`, the `sysop` service account and the project directory (`.deb` only, via `postinst`) | `okn` and `opencode` (not Debian packages; installed system-wide by root, see [okn](/documentation/okn.md), [Install](/documentation/install.md)) |
| Agent rules, `INIT.md`, project `Makefile`, pre-commit hook | Machine settings in `/etc/environment` (the INIT run writes them) |
| Bundle skeleton and the pages `getting-started.md`, `install.md`, `packaging.md`, `sysop.md`, `okn.md`, `kb.md` | Findings, resolutions, scripts, machine facts, ledger |
| `sysop-opencode.service` and `sysop-okn-view.service` (`.deb`: installed to `/usr/lib/systemd/system/` and enabled by `postinst`) | The model login (`opencode auth login`) |

# Make targets

| Target | Effect |
|--------|--------|
| `make check` | Syntax-checks every shell script (and runs `shellcheck` when installed), then `make test` |
| `make test` | Smoke test of `sysop-init` in a temporary `HOME` |
| `make doctor` | Shows which tools are installed, including the `sysop` account and `/usr/local/bin/opencode` |
| `make install` | Copies the three commands to `$PREFIX/bin` and the payload to `$PREFIX/share/sysop` (`PREFIX` default `~/.local`, `DESTDIR` honoured) |
| `make uninstall` | Removes what `install` put there |
| `make deb` | Builds `dist/sysop_<version>_all.deb` from `make install DESTDIR=… PREFIX=/usr` (needs `dpkg-deb`) |
| `make dist` | Builds `dist/sysop-<version>.tar.gz` from the **committed** files (`git archive`); it warns about uncommitted changes |
| `make clean` | Removes `build/` and `dist/` |

# Rules for changes

- **Documentation is part of the package.** Every project must have
  `bundle/documentation/okn.md` and `bundle/documentation/kb.md`; the package ships
  them together with `getting-started.md`, `install.md`, `packaging.md` and
  `sysop.md`, `sysop-init` creates them and `--update` replaces them. The pages
  `interactive-agents.md`, `sysop-remote.md` and `ssh-forwarding.md` are only
  seeded: a machine adapts them, so `--update` never replaces them. A change to the command set, install
  path or requirements of `okn` or `kb` changes its page in the same commit. INIT
  treats a bundle without the two pages as incomplete.
- **Commands are root-owned.** `kb`, `okn` and `sysop` must be installed into a
  directory on every account's `PATH` and be root-owned: a command the `sysop`
  account can write is a command agents can change
  (otherwise agents can change the tools that guard them). The package must
  not put them into a user's `~/.local/bin` or a project's `bin/` for a system
  install.
- **Files `sysop-init --update` replaces** (the package's own): `AGENTS.md`,
  `INIT.md`, `Makefile`, the hook, `bundle/agents/opencode.md`,
  `bundle/agents/sysop.md`, `bundle/documentation/getting-started.md`,
  `bundle/documentation/install.md`, `bundle/documentation/packaging.md`,
  `bundle/documentation/sysop.md`, `bundle/documentation/okn.md` and
  `bundle/documentation/kb.md`. It never touches the rest of the bundle,
  `opencode.jsonc` or `scripts/`, and it does not touch `bin/kb` (a project that
  still has one deletes it). Adding a file to this list means changing
  `sysop-init` and the smoke test. Only managed files can carry machine
  knowledge by mistake, so `--update` protects them (see [Install](/documentation/install.md#update)):
  it refuses to run on uncommitted changes (`--force` overrides), skips every
  file listed in the project's `.sysop-keep`, and copies each file it replaces
  to `.sysop-update/<stamp>/` (git-ignored) first.
- **Modes.** The packaging working copy may be group-shared (setgid
  directories, ACLs for group `sysop`); nothing of that may reach an install.
  `make install` copies without preserving mode, owner or ACLs and sets
  directories 755 (no setgid) and files 644 (commands and the hook 755); the
  smoke test checks it. Group sharing of a project is set up by `postinst` and
  `sysop-init`, never by copied modes.
- **Unit files.** `share/sysop/systemd/sysop-opencode.service` and `sysop-okn-view.service` must equal the units
  that the project's root scripts for them install. Change both together.
- **No machine specifics.** Nothing in the package names a host, a user or a
  home directory, except as an adjustable default (`/usr/local/share/sysop`); `make test` greps `bin/`, `share/`, `packaging/` and the `Makefile` for host names, user names and `/home/` paths.

# Release checklist

1. Update `share/sysop/VERSION`.
2. `make check` passes (syntax, `shellcheck`, smoke test, and the generated project passes `make check`).
3. Commit everything, then `make dist` and `make deb` (the tarball only holds committed files).
4. Install the `.deb` on a clean machine or container and follow [Install](/documentation/install.md) up to `make check` in a fresh project.
5. Tag the commit with the version.

# Not verified

The package was written and tested on Ubuntu 26.04 only. Building and installing
it for Debian 11 to 13 and Ubuntu 20.04 to 24.04 has not been tried. The release
checklist step 4 has never been done on a second machine.

# Documented in

[Install](/documentation/install.md), [sysop](/documentation/sysop.md), [kb](/documentation/kb.md), [okn](/documentation/okn.md)
