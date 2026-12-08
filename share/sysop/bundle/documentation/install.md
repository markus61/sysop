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

# OpenCode server

`sysop-opencode.service` runs `opencode serve` on `127.0.0.1:4096` as the service
account `sysop`, with `NoNewPrivileges=yes` (agents in the service can never get
root). `sysop` uses it for agent runs and for returning `--sudo` output to the
session; without it `sysop "<prompt>"` stops with "not running".

**With the `.deb`** (`packaging/postinst`) everything except `opencode` and the
model login is done for you:

- account `sysop` (system user, no login, locked), home `/var/lib/sysop`;
- `/usr/local/share/sysop` (project) and `/var/lib/sysop-state` (ledger, sessions),
  owned `sysop:sysop`, setgid, group-writable;
- git trusts the project system-wide (`git config --system --add safe.directory /usr/local/share/sysop`; without it git fails with "dubious ownership" for every account except the owner) and an existing project repository is made group-shared (`core.sharedRepository=group`, group `sysop`, setgid directories, group-writable; without it `sysop --sudo` fails with `index.lock: Permission denied`);
- password file `/var/lib/sysop/.config/sysop/server.env` (random, mode 640 `sysop:sysop`,
  never printed; members of group `sysop` can read it, `sysop` needs that to talk
  to the server);
- the user who ran `sudo apt install` joins group `sysop` (log in again);
- the unit is installed to `/usr/lib/systemd/system/` and enabled. It starts only
  when `/usr/local/bin/opencode` exists (the install starts it when it does);
- `sysop-okn-view.service` (the `okn view` browser view of the bundle on
  `127.0.0.1:9999`, read-only, as `sysop`) is installed and enabled the same way. It
  starts when `/usr/local/bin/okn` and `/usr/local/share/sysop/bundle` exist, so
  after `sysop-init` run `systemctl restart sysop-okn-view.service`.

Still to do by hand, as root:

1. Install `opencode` system-wide (see Requirements), then `systemctl start sysop-opencode.service`.
2. Log in to a model provider once as the service account: `sudo -u sysop -H opencode auth login`.

**With a tarball** do the same by hand: create the account (`useradd --system
--user-group --home-dir /var/lib/sysop --create-home --shell /usr/sbin/nologin sysop`,
`usermod --lock sysop`, `chmod 710`), the directories and the password file as above,
copy `<prefix>/share/sysop/systemd/sysop-opencode.service` to
`/etc/systemd/system/` (adapt `User=`, paths and `PATH` for another project
directory), then `systemctl daemon-reload` and `systemctl enable --now sysop-opencode.service`.
Also set `git config --system --add safe.directory /usr/local/share/sysop` and, in
the project, `git config core.sharedRepository group` (`sysop-init` does the latter,
and the former when run as root); the project directories must be group `sysop`,
setgid and group-writable.

Whatever the install method, a user added to group `sysop` must log in again
(`sg sysop -c "sysop --sudo"` works until then) and use `SYSOP_STATE_DIR=/var/lib/sysop-state`
(the default of `sysop` and `kb`).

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
the bundle skeleton (including the pages [getting started](/documentation/getting-started.md),
[install](/documentation/install.md),
[packaging](/documentation/packaging.md), [sysop](/documentation/sysop.md),
[okn](/documentation/okn.md) and [kb](/documentation/kb.md)). It runs `git init`
and the first commit, enables the hook, registers the bundle with `okn` as
`localhost`. It never
overwrites a file.

The skeleton has a stub `bundle/localhost.md`; the agent that finds it runs
`INIT.md`, which scans the machine read-only and writes inventories, findings and
the purpose draft.

# Troubleshooting

| Message | Cause and fix |
|---------|---------------|
| `sysop: git refuses ... (dubious ownership)` | The project belongs to another account and git does not trust it. As root: `git config --system --add safe.directory /usr/local/share/sysop` (the `.deb` does this). |
| `fatal: Unable to create '.../.git/index.lock': Permission denied` | The login session lacks group `sysop` (joined after login) or the repository is not group-writable. Log in again or use `sg sysop -c "sysop --sudo"`; as root `chgrp -R sysop`, `chmod -R g+rwX`, `find -type d -exec chmod g+s`, `git config core.sharedRepository group` in the project. |

# Update

Install the newer `.deb` (or run `make install` from the newer tarball), then in
each project:

```bash
git status                      # must be clean: --update refuses uncommitted changes
sysop-init --update <project>
git diff                        # review what changed, then commit or git checkout
```

`--update` replaces only the package's own files (agent rules, `INIT.md`,
`Makefile`, the hook and the six package documentation pages above); findings,
resolutions, `scripts/`, the rest of the bundle and `opencode.jsonc` stay.
To keep a managed file you adapted on this machine, list its project-relative
path in `.sysop-keep` (one per line, `#` comments), for example
`bundle/documentation/packaging.md`. Every file `--update` replaces is copied to
`.sysop-update/<UTC stamp>/` first (ignored by git); delete it after review. A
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
