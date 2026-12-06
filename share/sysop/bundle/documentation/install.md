---
type: Documentation
title: Install
description: How to install the sysop package (the sysop wrapper and sysop-init), create the project for a machine, update it and uninstall. Read it when setting up a machine or moving the tooling to another one.
tags: [documentation, install, sysop, package, debian]
status: draft
generated: { by: opencode/claude-sonnet-5-5, at: 2026-12-06T20:00:00Z }
---

# Overview

The sysop package holds what is the same on every Debian-based machine: the
[sysop](/documentation/sysop.md) wrapper, `sysop-init`, the agent rules
(`AGENTS.md`, `INIT.md`, `bin/kb`) and the empty bundle skeleton. It holds no
findings, resolutions, scripts or machine facts: those belong to the project of
one machine. It is a git repository with a `Makefile`; `make install` or a
`.deb` puts two commands on the machine, `sysop` and `sysop-init`.

# Requirements

| Tool | Needed for | Where from |
|------|------------|------------|
| `bash`, `git`, `jq`, `make`, `dpkg` | everything | `apt install git jq make` |
| `okn` (OpenKnowledge CLI) | `bin/kb`, `make check` in a project | <https://openknowledge.sh>, or `npm install -g @openknowledge-sh/openknowledge` |
| `opencode` | `sysop` | <https://opencode.ai> |
| `sudo` | `sysop --sudo` | `apt install sudo` |
| `etckeeper` | optional: `/etc` history, undo of `/etc` changes | `apt install etckeeper` |

`make doctor` in the package checkout shows what is missing. `okn` and
`opencode` are not Debian packages, so the `.deb` does not install them.

# Install the package

From a checkout of the package (user install to `~/.local`, which must be on `PATH`):

```bash
make install
```

System-wide, or as a Debian package:

```bash
sudo make install PREFIX=/usr
make deb && sudo apt install ./dist/sysop_*_all.deb
```

`make install` copies `sysop` and `sysop-init` to `$PREFIX/bin` and the payload
to `$PREFIX/share/sysop` (`DESTDIR` is honoured). `make dist` builds a source
tarball of the committed files. `sysop --version` prints the installed version.

# Create the project for a machine

```bash
sysop-init                      # project in ~/src/localhost
sysop-init ~/admin/myhost       # or another directory
cd ~/src/localhost
sysop "Follow INIT.md and document this machine"
```

`sysop-init` copies `AGENTS.md`, `INIT.md`, `Makefile`, `bin/kb`, the commit
hook, `opencode.jsonc` (with the path of `scripts/` filled in), `scripts/README.md`
and the bundle skeleton into the directory. It runs `git init` and the first
commit, enables the hook (`core.hooksPath`), registers the bundle with `okn` as
`localhost`, and records the project in `~/.config/sysop/project`, which `sysop`
reads. It never overwrites a file. Check the result with `make check` in the
project: it must pass on the empty skeleton.

The skeleton has a stub `bundle/localhost.md`. An agent that finds the stub
runs `INIT.md`, which scans the machine read-only and writes the inventories,
findings and the purpose draft.

# Update

After pulling a new version of the package, run `make install` again (or install
the new `.deb`), then in each project:

```bash
make update                     # same as: sysop-init --update <project>
git diff                        # review what changed
```

`--update` replaces only the files that belong to the package: `AGENTS.md`,
`INIT.md`, `Makefile`, `bin/kb`, the hook, `bundle/agents/opencode.md`,
`bundle/agents/sysop.md`, `bundle/documentation/install.md` and
`bundle/documentation/sysop.md`. The rest of the bundle, `opencode.jsonc` and everything
in `scripts/` is never touched.

# Uninstall

```bash
make uninstall                  # or: sudo apt remove sysop
```

This removes the two commands and the payload. Projects, `~/.config/sysop` and
`~/.local/state/sysop` stay; the state directory holds the ledger that
`sysop --sudo --undo` needs, so delete it only when nothing is left to undo.

# Verify

```bash
sysop --version
command -v sysop sysop-init okn opencode
cat ~/.config/sysop/project            # the project sysop will use
```

# Not verified

The package was written and tested on Ubuntu 26.04. Installing it on Debian
11 to 13 and Ubuntu 20.04 to 24.04 has not been tried.

# Documented in

[sysop](/documentation/sysop.md)
