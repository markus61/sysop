---
okf_version: "0.3"
title: Local system administration
description: Use this bundle for machine facts, local administration procedures, findings, and resolutions.
---

# Local system administration

Read first: [localhost](localhost.md) (machine facts), the file for your login in [Users](users/), and your file in [Agents](agents/) if `AI_AGENT` is set. `kb context` prints them.

* [localhost](localhost.md) - Machine facts cache: hardware, OS, interfaces, privilege model. A stub until `INIT.md` has run.
* [Users](users/) - Per-login facts: home, shell, startup files, tools.
* [Agents](agents/) - Per-agent rules, selected with the `AI_AGENT` environment variable.
* [Findings](findings/) - One `type: Finding` concept per issue found on the machine, with state and severity as tags. List them with `kb findings [tag ...]`.
* [Resolutions](resolutions/) - One `type: Resolution` concept per script in the `scripts/` directory of this repository (not part of the bundle) that changes or scans the machine, with its runs. Discover only resolutions: `kb resolutions "<text>"` (scanner inventory, no budget).
* [Documentation](documentation/) - `type: Documentation` for the human reader: installing the sysop package, the `sysop` wrapper and [deprecations](documentation/deprecations/), which every bundle must retain.

`INIT.md` adds the sections for this machine (Hardware, System, Network) and their lines here.
