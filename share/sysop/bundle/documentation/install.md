---
type: Documentation
title: Install
description: How to install a prepared sysop package on a new machine, create the project for it, update and uninstall. For sysadmins. How the package is built is in Packaging.
tags: [documentation, install, sysop, package, debian]
status: draft
generated: { by: opencode/claude-sonnet-5-5, at: 2026-12-07T09:00:00Z }
---

# Overview

This page tells a sysadmin how to put a **prepared** sysop package (a `.deb` or a
source tarball) on a new Debian-based machine and start a project there. Building
or changing the package is in [Packaging](/documentation/packaging.md).

The package installs three commands, `sysop`, `sysop-init` and `kb`, and a payload
in `<prefix>/share/sysop`. It holds no machine facts: you create the project of
the new machine afterwards.

# Requirements

Install these first, as root, on the new machine.

| Tool | Needed for | How |
|------|------------|-----|
| `bash`, `git`, `jq`, `make`, `dpkg` | everything | `apt install git jq make` |
| `okn` (OpenKnowledge CLI), system-wide ([okn](/documentation/okn.md)) | `kb`, `make check`, the pre-commit hook, for every account that works in a project | `curl -fsSL https://openknowledge.sh/install \| OPENKNOWLEDGE_INSTALL_DIR=/usr/local/bin bash` as root. |
| `opencode`, system-wide (`/usr/local/bin/opencode`, root-owned, 755) | `sysop` and the optional server unit | Install as root from <https://opencode.ai> into `/usr/local/bin`, or copy a reviewed build there (`install -o root -g root -m 755`). |
| `sudo` | `sysop --sudo` | `apt install sudo` |
| `etckeeper` | optional: `/etc` history and undo | `apt install etckeeper` |

`kb` comes with the package ([kb](/documentation/kb.md)). Install `okn` and
`opencode` into a root-owned directory on every account's `PATH`, never only in a
user's `~/.local/bin`: other accounts (the `sysop` service account) would not find
them and the commit hook would fail with `okn: command not found`.

For the optional OpenCode server you also need the `sysop` account and a password
file, see [below](#opencode-server-optional).

# Install the package

From a `.deb`:

```bash
sudo apt install ./sysop_<version>_all.deb
```

From a source tarball:

```bash
tar xzf sysop-<version>.tar.gz && cd sysop-<version>
sudo make install PREFIX=/usr          # system-wide
make install                           # or: only for you, into ~/.local (must be on PATH)
```

Either way you get `sysop`, `sysop-init` and `kb` in `<prefix>/bin` and the payload
in `<prefix>/share/sysop`. `make doctor` (tarball) lists what is still missing.

# OpenCode server (optional)

`sysop-opencode.service` runs `opencode serve` on `127.0.0.1:4096` as the service
account `sysop`, with `NoNewPrivileges=yes` (agents in the service can never get
root). `sysop` uses it for agent runs and for returning `--sudo` output to the
session. The package ships the unit as
`<prefix>/share/sysop/systemd/sysop-opencode.service` but does **not** install or
enable it.

Steps, all as root, in this order:

1. The account: `apt install ./sysop_*.deb` creates it, together with `/usr/local/share/sysop` (`sysop:sysop`, mode 2775) and adds the user who ran `sudo` to group `sysop` (log in again to use it) (`packaging/postinst`). For a tarball install, create it yourself: `useradd --system --user-group --home-dir /var/lib/sysop --create-home --shell /usr/sbin/nologin sysop`, then `usermod --lock sysop` and `chmod 700 /var/lib/sysop`. No other groups.
2. Install `opencode` system-wide (see Requirements).
3. Create the password file `/var/lib/sysop/.config/sysop/server.env` with one line `OPENCODE_SERVER_PASSWORD=<random>` (for example `head -c 32 /dev/urandom \| base64 -w0 | tr '+/' '-_' | tr -d '='`), owned by `sysop`, mode 600. The directories above it belong to `sysop`, mode 700. Never print or commit it. It is outside `/etc`, so etckeeper never records it.
4. Copy the unit to `/etc/systemd/system/sysop-opencode.service`, adapt `User=`, the paths and `PATH` when the project is not in `/usr/local/share/sysop`, then `systemctl daemon-reload` and `systemctl enable --now sysop-opencode.service`.
5. Log in to a model provider once as the service account: `opencode auth login`.

Check: `systemctl status sysop-opencode.service` and `ss -ltn | grep :4096`.
`/` serves the web UI without a password; every `/api` request needs it.

# Create the project for the machine

```bash
sysop-init                      # project in /usr/local/share/sysop (you must be in group sysop)
sysop-init /srv/myhost          # or another directory (then set SYSOP_PATH or --sysop-path)
cd /usr/local/share/sysop
make check                      # must pass on the empty skeleton
sysop "Follow INIT.md and document this machine"
```

`sysop-init` copies the agent rules, `INIT.md`, `Makefile`, the commit hook,
`opencode.jsonc` (with the path of `scripts/` filled in), `scripts/README.md` and
the bundle skeleton (including the pages [install](/documentation/install.md),
[packaging](/documentation/packaging.md), [sysop](/documentation/sysop.md),
[okn](/documentation/okn.md) and [kb](/documentation/kb.md)). It runs `git init`
and the first commit, enables the hook, registers the bundle with `okn` as
`localhost`. It never
overwrites a file.

The skeleton has a stub `bundle/localhost.md`; the agent that finds it runs
`INIT.md`, which scans the machine read-only and writes inventories, findings and
the purpose draft.

# Update

Install the newer `.deb` (or run `make install` from the newer tarball), then in
each project:

```bash
make update                     # same as: sysop-init --update <project>
git diff                        # review what changed
```

`--update` replaces only the package's own files (agent rules, `INIT.md`,
`Makefile`, the hook and the five documentation pages above); findings,
resolutions, `scripts/`, the rest of the bundle and `opencode.jsonc` stay. A
project that still has a `bin/kb` should delete it (`command -v kb` must print the
system one).

# Uninstall

```bash
sudo apt remove sysop           # or: sudo make uninstall PREFIX=/usr
```

This removes the three commands and the payload, but not an installed
`/etc/systemd/system/sysop-opencode.service`: remove that first (`systemctl disable --now sysop-opencode.service`,
then delete the file).
Projects and `~/.local/state/sysop` stay. The state directory
holds the ledger that `sysop --sudo --undo` needs, so delete it only when nothing
is left to undo.

# Verify

```bash
sysop --version
command -v sysop sysop-init kb okn opencode
kb help | head -3; okn version
systemctl is-active sysop-opencode.service   # only when the server is installed
getent passwd sysop                          # the service account (created by the package)
```

# Not verified

Not tested on a second machine: the `.deb` install, the `sysop` account and
password file steps, and the unit with a project outside
`/usr/local/share/sysop`. The package was written on Ubuntu 26.04; Debian 11 to 13
and Ubuntu 20.04 to 24.04 have not been tried.

# Documented in

[Packaging](/documentation/packaging.md), [sysop](/documentation/sysop.md), [kb](/documentation/kb.md), [okn](/documentation/okn.md)
