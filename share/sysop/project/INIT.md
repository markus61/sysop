# INIT: document a machine from scratch

You are an AI agent on a machine that has no (or foreign) system documentation.
This repository (`AGENTS.md`, `Makefile`, `bundle/`) was copied or
cloned here, and `kb` is installed on your PATH and the OKF consumer/generator skills are available. Scan this machine and build
the bundle that `AGENTS.md` expects. Read `AGENTS.md` first. It still applies
to everything below.

Do not assume this machine looks like the one the bundle came from. It may be a
server, a VM, a desktop, a Raspberry Pi or a laptop, with another distribution,
another architecture, no GUI and a completely different purpose.

## Scope

Document **hardware and the operating system only**:

- In scope: firmware and boot, CPU, memory, storage and filesystems, GPU and
  display, network devices and OS-level network configuration, audio, camera,
  input, Bluetooth, USB, sensors, power and thermal, kernel and drivers,
  distribution and package sources, systemd, users and privileges, time and
  locale, security features of the OS (Secure Boot, TPM, disk encryption,
  firewall, AppArmor/SELinux), virtualization support.
- Out of scope: applications and their configuration (browsers, editors, IDEs,
  language toolchains, VPN clients, databases, games, containers and their
  images). Mention an application only when the OS depends on it (for example
  `NetworkManager` as the network stack, `docker` as a group that grants
  privilege), and only as a pointer.
- The documentation workflow's own tools (`kb`, the OKF skills, `etckeeper`,
  `sysop`) belong in the user file, not in the machine inventory.

## Rules

1. **Read-only scan.** Change nothing on the system. Everything you run must be
   a read command. You are not root and `sudo` needs a password, so never try
   it (`AGENTS.md`, "Root privileges"). Facts that need root go into a read-only
   script (step 5).
2. **Never write secrets or identifiers.** No serial numbers, MAC addresses,
   disk or filesystem UUIDs, Wi-Fi passwords or keys, tokens, public IP
   addresses. Interface names, device models and sizes are fine. Private IP
   addresses change often, so leave them out unless the machine is a server
   with a static address.
3. **Cache, not truth.** Every fact has a command that re-checks it (a Verify
   section). A fact without one is a guess. Say "not detected" instead of
   inventing a value.
4. **A missing tool is a fact.** If a command is not installed, use the
   fallback in step 2 or record "not checked: `<tool>` missing". Do not install
   anything.
5. **Don't dump raw output into the docs.** Summarize. Keep a table row or one
   sentence per fact. The goal is that the next agent reads one small file
   instead of probing the machine.
6. **Ask, don't guess, when it matters:** purpose of the machine, what to do
   with foreign existing documentation, which findings to turn into runbooks.
   Follow `bundle/agents/sysop.md` if you run under `sysop` (no `question`
   tool; end with `Needs answer: sysop --answer "<choice>"`). Finish all
   work that does not depend on the answer first.

## Step 0: Prerequisites

Run and record each result. Stop and report if a required tool is missing.

```bash
id -un; echo "AI_AGENT=${AI_AGENT:-}"           # who and which agent
echo "SYSOP_PATH=${SYSOP_PATH:-} OKF_BUNDLE=${OKF_BUNDLE:-}"   # system-wide settings (step 5)
grep -E '^(SYSOP_PATH|OKF_BUNDLE)=' /etc/environment   # same, as stored on disk
command -v kb jq git make bash python3           # required for make check
python3 -c 'import yaml'                        # PyYAML for the OKF validator
kb validate                                     # uses the bundled OKF validator
command -v etckeeper                             # needed to track /etc (AGENTS.md)
git rev-parse --show-toplevel                    # must be this repository
kb scan --json                                  # uses the bundled OKF scanner
```

- `make check` requires `kb`, `git`, `make`, `bash`, Python 3.9+ with PyYAML,
  and the bundled `okf-generate` validator. Discovery uses the bundled
  `okf-consume` scanner (`OKF_SCANNER` overrides its path); `kb findings` uses
  `jq`. `kb` must be on the caller's PATH; see `bundle/documentation/install.md`
  and `bundle/documentation/kb.md`. `okn` is retired and must not be installed
  as a sysop prerequisite.
- `etckeeper` missing, or `/etc` not tracked (`test -d /etc/.git` fails, and
  note that `/etc/.git` is root-only, so use `etckeeper vcs status` only if it
  works without root): record it, and write a root script in step 5 that
  installs and initializes it. Never leave a loose command for the user.
- No bundle registration is needed. From the project root, `kb` defaults to
  `./bundle` unless `SYSOP_PATH` is set. Set `OKF_BUNDLE="$PWD/bundle"` explicitly
  when needed; registry keys such as `localhost` are not supported.
- Enable validation on commit once per clone: `make hooks`.
- The scripts live in the `scripts/` directory of this repository (outside
  `bundle/`). `sysop-init` created it with a `README.md`. If it is missing, create it, add a
  short `README.md` from the rules in `AGENTS.md`, "Root privileges", and record
  the absolute path in the user file.

## Step 1: Triage existing documentation

```bash
kb context 2>&1 | head -40     # what does the bundle claim?
hostnamectl --static               # who are we really?
find bundle -type f | sort
```

Compare the hostname and hardware in `bundle/localhost.md` with this machine.

- **Same machine:** this is a refresh. Verify each existing fact with its
  Verify command, fix what changed, and fill the gaps. Do not rewrite files
  that are still correct.
- **Different machine (or no `localhost.md`):** the machine-specific files
  describe another machine. Do not delete anything yet. List the files in three
  groups, show the list, and ask before touching them:
  - *Keep as is* (machine independent): `index.md` router, `agents/`,
    `users/index.md`, `resolutions/index.md` shape, `log.md` history header.
  - *Replace* (machine facts): `localhost.md`, `users/<other-login>.md`.
  - *Other machine's runbooks and concepts* (hardware quirks, Wi-Fi profiles,
    VPN, scripts): propose removing them from this machine's bundle. Git
    history keeps them, so `git rm` is safe. Keep one as a **template** only if
    it shows a shape worth copying.

## Step 2: Scan

Run what applies. Skip a group when the hardware is absent (no battery on a
desktop, no GPU on a headless server). Fallbacks are in the right column.

| Topic | Commands | Fallback |
|-------|----------|----------|
| Identity, OS, kernel | `hostnamectl`; `cat /etc/os-release`; `uname -srvmo`; `cat /proc/cmdline`, then compare it with `/etc/default/grub` and `/etc/default/grub.d/*` (a difference is a finding: a boot with a one-off edit, or `update-grub` not yet followed by a reboot) | `lsb_release -a` |
| Machine class | `systemd-detect-virt`; `cat /sys/class/dmi/id/{sys_vendor,product_name,product_version,chassis_type,bios_vendor,bios_version,bios_date}` (never `*_serial` or `*_uuid`); `ls /sys/firmware/efi` (UEFI or BIOS) | `/proc/device-tree/model` on ARM boards |
| CPU | `lscpu` | `/proc/cpuinfo` |
| Memory, swap | `free -h`; `swapon --show`; `zramctl` | `/proc/meminfo` |
| Storage devices | `lsblk -o NAME,TYPE,SIZE,ROTA,FSTYPE,MOUNTPOINTS,MODEL` (drop UUID and serial columns) | `/proc/partitions` |
| Filesystems | `findmnt --real -o TARGET,SOURCE,FSTYPE,OPTIONS`; `df -hT -x tmpfs -x devtmpfs`; `cat /etc/fstab` | |
| Encryption, LVM, RAID | `lsblk -o NAME,TYPE,FSTYPE`; `cat /proc/mdstat`; `lsblk -f` | `dmsetup ls` (root-only parts go to step 5) |
| PCI, GPU, display | `lspci -nnk`; `ls /sys/class/drm`; `xrandr --query` or `wlr-randr` (only in a graphical session); `echo $XDG_SESSION_TYPE` | `/sys/bus/pci/devices` |
| USB | `lsusb`; `lsusb -t` | `/sys/bus/usb/devices` |
| Network devices | `ip -br link`; `ip -br addr` (do not copy addresses); `ip route`; `nmcli -t device` or `networkctl list`; `rfkill list` | `/sys/class/net` |
| OS network stack | which of `NetworkManager`, `systemd-networkd`, `netplan`, `ifupdown` is active: `systemctl is-active NetworkManager systemd-networkd`; `resolvectl status \| head -20`; `cat /etc/resolv.conf`; `ls /etc/netplan` | |
| Firewall, listening | `ss -tulpn` (user-visible only; record the bind address of each port, because loopback and all-interfaces mean different exposure, and trace an unexpected listener to its config file); `systemctl is-active ufw nftables firewalld` | `command -v iptables nft` |
| Audio, camera, input | `aplay -l`; `wpctl status` or `pactl info`; `ls /dev/video* /dev/input/by-path 2>/dev/null`; `bluetoothctl list` | `cat /proc/asound/cards` |
| Sensors, power, thermal | `sensors`; `upower -d`; `ls /sys/class/power_supply`; `cat /sys/class/thermal/thermal_zone*/type` | `acpi -V` |
| Kernel and drivers | `lsmod \| wc -l`; `lsmod` (note hardware drivers only); `dkms status`; `ls /lib/firmware \| wc -l`; `journalctl -k -p warning -b --no-pager \| tail -30` (may be root-only: say so) | `dmesg` (often root-only) |
| Firmware updates | `fwupdmgr get-devices` (read-only); `fwupdmgr get-updates` | skip if missing |
| Boot | `systemd-analyze`; `systemd-analyze blame \| head -15`; `systemd-analyze critical-chain \| head -20`; `bootctl status` (may need root); `ls /boot` | |
| Services | `systemctl --failed --no-pager`; `systemctl list-unit-files --state=enabled --no-pager`; `systemctl list-timers --no-pager`; `systemctl --user --failed` | |
| Packages (OS level) | `dpkg -l \| wc -l` or `rpm -qa \| wc -l` or `pacman -Q \| wc -l`; `apt-cache policy \| head`; `ls /etc/apt/sources.list.d` or `/etc/yum.repos.d`; `ubuntu-drivers devices` | `snap list`, `flatpak list` are applications: count only |
| Users, privileges | `getent passwd "$(id -un)"`; `id`; `getent group sudo wheel adm`; `command -v sudo sudo-rs doas`; `readlink -f /usr/bin/sudo` (which implementation is the default) | |
| Time, locale | `timedatectl`; `localectl`; `echo $LANG` | |
| Security features | `mokutil --sb-state`; `ls /dev/tpm*`; `aa-status` or `getenforce` (may be root-only); `cat /sys/kernel/security/lsm`; `lscpu \| grep -i -E 'vulnerab\|virtualization'` | |
| Virtualization support | `lscpu \| grep -i virtualization`; `ls /dev/kvm`; `systemd-detect-virt` | |
| Shell and user tools | `getent passwd "$(id -un)"`; `ls -l ~/.bashrc ~/.profile ~/.bash_profile`; `echo $PATH`; `command -v kb sysop pi` | Never `ls -la ~` (`AGENTS.md`, "Context first") |

Notes:

- Anything that printed "permission denied", "must be root" or came back empty
  because of privileges goes on a **gaps list** for step 5. Do not guess it.
- A graphical command that fails in a non-graphical session is not an error. Say
  "no graphical session in this run".
- Hardware that is present but not working (missing driver, firmware load
  failure, `rfkill` blocked, failed unit, `dmesg` warnings about a device) is a
  **finding**. Write it down with its evidence, but fix nothing now.

## Step 3: Write the bundle

Every bundle must include `bundle/documentation/deprecations/index.md`, linked
from `bundle/documentation/index.md`. Preserve this section even when empty.
Retain the OpenCode and `okn` deprecation records. sysop no longer invokes
`okn`; do not infer that a separately installed copy or old service was removed.

Use OKF 0.3 and the existing files as the style guide. Every concept file has
this frontmatter:

```yaml
---
type: Machine | User | Inventory | Runbook | Script | Agent | Finding
title: <short title>
description: <one or two sentences: what is in it and when to read it>
tags: [hardware, ...]
status: stable | draft
generated: { by: <agent>/<model>, at: <date -u +%Y-%m-%dT%H:%M:%SZ> }
---
```

Use `status: draft` for anything you could not verify. Write headings in this
order for inventories: Overview, the facts (tables), Findings (if any, links to
`type: Finding` concepts, see the last rule below), Verify.

Create only what exists on this machine:

| File | Type | Content |
|------|------|---------|
| `bundle/localhost.md` | Machine | Overview, **Purpose**, Machine table (hostname, hardware or VM, OS, kernel, architecture, firmware, network interfaces by name and kind, config tracking, scripts directory), Privileges, Verify. Same shape as the existing file. |
| `bundle/users/<login>.md` | User | Login, home, shell, groups of note, startup files and what they do, tools in `~/.local/bin` that serve the documentation workflow, Verify. Update `users/index.md`. |
| `bundle/hardware/cpu-memory.md` | Inventory | CPU model, cores, flags that matter (virtualization), RAM, swap, zram. |
| `bundle/hardware/storage.md` | Inventory | Disks (model, size, SSD or HDD, bus), partition layout, filesystems, mounts, encryption, LVM, RAID, swap. No UUIDs. |
| `bundle/hardware/graphics-display.md` | Inventory | GPUs and drivers, displays, session type. Skip on headless machines. |
| `bundle/hardware/peripherals.md` | Inventory | Audio, camera, input, Bluetooth, notable USB devices, sensors. Split a device into its own runbook only when it needs setup or has a problem. |
| `bundle/hardware/power-thermal.md` | Inventory | Battery, AC, power profiles, thermal zones, fans. Skip on machines without them. |
| `bundle/hardware/index.md` | index | One line per file. |
| `bundle/system/os.md` | Inventory | Distribution, release and support status, kernel and why, package manager and OS repositories, firmware updates, time zone, locale. |
| `bundle/system/boot.md` | Inventory | Firmware (UEFI or BIOS), bootloader, kernel command line, initramfs, boot time and the slowest units. |
| `bundle/system/services.md` | Inventory | systemd: failed units, enabled units that matter for the OS (not applications), timers. |
| `bundle/system/security.md` | Inventory | Secure Boot, TPM, encryption, firewall, MAC (AppArmor or SELinux), privilege model, remote access (SSH server present or not). |
| `bundle/system/index.md` | index | One line per file. |
| `bundle/network/os-network.md` | Inventory | Interface list by kind, network manager, DNS resolver, firewall, routing summary. No addresses, no credentials, no SSIDs unless the user asks. |
| `bundle/network/index.md` | index | One line per file. |

Rules for the writing:

- Update `bundle/index.md` (router) with one line per section and remove lines
  for sections that you removed. Follow the "Local system administration"
  heading and the Read-first paragraph.
- A section that would be empty does not get an index or a directory.
- Link with absolute bundle paths (`/hardware/storage.md`), as the existing
  files do.
- Keep each file small. If an inventory passes about 150 lines, split it by
  topic.
- Keep each inline code span (backticks) on one line.
- Facts you inferred and could not verify (for example "soldered RAM" from the
  model name) get "not verified" in the text, and the file `status: draft`.
- Every finding is a concept of `type: Finding` in `bundle/findings/<slug>.md`
  (add it to `findings/index.md`), and the inventory's Findings section links
  to it. Tags are `[finding, <state>, <severity>, <area>]`: state is `open`,
  `accepted` or `resolved`; severity is `high` (exposes the machine or breaks
  it), `medium` (weakens security or wastes noticeable resources) or `low`
  (cosmetic or informational). Sections: Overview (with the date found and a
  link to the inventory), Evidence (the command that showed it), Impact,
  Resolution (`Open: ...`, `Accepted: <reason>` or `Resolved: <script link>`; a resolved finding always links the resolution,
  and that resolution links the finding back, see `kb check`).
  Quote a `description` that contains a backtick or `: `. List with
  `kb findings [tag ...]`. Offer a runbook for the important ones
  (step 6), but do not write fixes now.

## Step 4: Purpose

The purpose of the machine is not in the hardware. Infer a **draft** from
evidence: GUI or not, number of cores and memory, listening services, groups
the user belongs to, virtualization support, and so on. Write that draft in
`localhost.md` as a one or two sentence "Purpose" section with `status: draft`
on the file, then ask the user to confirm or correct it, and update the file
with the answer. Later agents use that section to decide what a task means.

## Step 5: Root gaps (read-only script)

If the gaps list is not empty, `etckeeper` is missing or uninitialized, or
`SYSOP_PATH` and `OKF_BUNDLE` are not set system-wide (step 0 shows them), put
the root work in scripts in `scripts/` as `AGENTS.md` ("Root
privileges") and `bundle/agents/sysop.md` describe:

- A **read-only scan script** (`# sysop: read-only` in its first 15 lines, no
  undo) for facts that need root: `dmidecode -t system,memory,bios` (omit
  serials), `smartctl -H -i` on each disk (omit serials), `bootctl status`,
  `cryptsetup status`, `aa-status`, `journalctl -k -p warning -b`, `fwupdmgr`
  with root, `ethtool` on wired interfaces. It prints a summary to stdout and
  never prints secrets.
- An **etckeeper script** with a `.undo`, only if `/etc` is not tracked. It
  installs and initializes etckeeper and makes the first commit.

- A **system-wide settings script** `sysop-env` with a `.undo`, only if
  `/etc/environment` does not already hold the right values. `SYSOP_PATH` is the
  absolute path of this repository (`git rev-parse --show-toplevel`: it holds
  `AGENTS.md`, `scripts/` and `bundle/`) and `OKF_BUNDLE` is `$SYSOP_PATH/bundle`.
  `sysop` and `kb` read them, so they work from any directory and for every
  user. The script runs from a snapshot, not from this repository, so write the
  two absolute paths into it as variables at the top. It keeps one marked
  block (`# sysop: begin` ... `# sysop: end`) in `/etc/environment` (plain
  `KEY=value` lines, read by PAM at login), replaces that block on every run
  and removes an older line of either key outside the block, printing what it
  removed. The `.undo` deletes the block. The values apply from the next login:
  say so in the log entry, and export them in your own shell for the rest of
  the run.

Hand over with the rules of the agent file you are running under (for `sysop`:
`Needs root: sysop-sudo <script-name>`). Prepare its script concept in `bundle/resolutions/`
with the script (`runs: 0`; `sysop-sudo` counts started applies). When the result arrives in the session or the operator provides it,
read it and add the facts to the inventories. Do not wait for root
before writing the rest: finish steps 3 and 4 first, mark the gaps as
`not checked (needs root)`, and fill them in afterwards.

## Step 6: Finish

1. `make check`. Fix every error. It must pass before you stop.
2. Add a `bundle/log.md` entry under today's date (`## YYYY-MM-DD`, newest
   first) with **Initialization**: which machine, which files were created,
   which were replaced or removed, the findings and the gaps still open.
3. List the documentation changes (files created, replaced, removed) and ask
   before writing the removal and any change to `AGENTS.md`, as `AGENTS.md`
   requires. Only the *new* inventory files need no extra confirmation: they
   are what the user asked for.
4. Suggest runbooks for the findings, ordered by impact (for example "boot takes
   2 minutes", "camera listed but not working", "disk 95% full", "failed
   units"). Do not start them.
5. Suggest changes to this file if anything was missing, unclear or wrong. It
   has to stay good enough that a future agent can reproduce the result
   (reproducibility is the goal of this repository).
6. Do not commit until the user has verified the result. Then commit the bundle
   and the scripts, both in this repository (scripts only under `scripts/`).
   Exception: whenever sysop changes the machine, commit the corresponding
   documentation changes without asking, as `AGENTS.md` requires.

## Done when

- `kb context` prints a correct machine file, a user file for the current
  login, and, if an agent file exists for `AI_AGENT`, that file.
- Each fact in the bundle has a Verify command or is marked `draft`.
- `make check` passes.
- `SYSOP_PATH` and `OKF_BUNDLE` are set system-wide (or the script that does it is waiting for the user's confirmation).
- No application is documented, no secret or identifier was written, and
  nothing on the system was changed.
- The user has a list of open gaps, findings and suggested runbooks.
