# Directory Update Log

## @DATE@
* **Machine-only repository**: The project repository tracks only `bundle/` and `scripts/`. Agent instructions and the `sysop` wrapper moved to the agent package, which only the workstation needs; `kb check` replaces the project Makefile. See [Install](documentation/install.md).
* **Safer root runs**: [sysop-sudo](documentation/sysop.md#terminal-confirmation) records interrupted runs so undo selects the right script, shows the pinned script and changes on request, and refuses missing undos, uncommitted data files and unsupported shebang options.
* **Separate distributions**: The [bundle distribution](documentation/install.md) includes remote tools, templates and the OKF Python scanner and validator. The independent agent distribution checks Pi and installs/updates sysop-delivery for the calling user; package installation never changes user homes.
* **Results in Pi**: [sysop-sudo](documentation/sysop.md#results-and-undo) queues each result for the Pi session named in the script, and Pi collects it with `sysop-results` while that session is open. This replaces route registration, sockets and SSH tunnels.
* **Install and update**: The default system-local install puts both commands in `/usr/local/bin` and keeps the packaged templates separate from the machine project. The [install guide](documentation/install.md) explains the owner-run update; the [workflow guide](documentation/sysop.md) documents terminal-only execution and how to return results to Pi.
* **Target-side execution**: [sysop-sudo](documentation/sysop.md#terminal-confirmation) replaces the Pi approval backchannel with terminal confirmation on the executing host and queues results for configured session routes.
* **Deprecations**: Every bundle retains [Documentation / Deprecations](documentation/deprecations/). OpenCode and `okn` are deprecated; all sysop uses of `okn` have been removed.
* **Package 0.2.0**: The [install guide](documentation/install.md) lists which prerequisites APT provides and how to verify the external Pi executable and OKF tooling. The package ships no sysop systemd units.
* **Bundle retrieval**: [kb](documentation/kb.md) reads files directly and delegates concept discovery and trust/freshness inventories to the `okf-consume` scanner (`OKF_SCANNER`). Bundle paths replace registry keys; initialization no longer registers bundles. Ranked/budgeted search, link expansion and the old search JSON contract are retired with explicit migration errors.
* **OKF 0.3 validation**: `kb check`, the commit hook and `kb validate` use the Python validator from the `okf-generate` skill. Neither validation nor reading and discovery require `okn`.
* **Root workflow**: An agent prepares the script, undo and concept, then gives a risk assessment and names the exact `sysop-sudo` command for the operator. The target runner counts started applies and saves their output and exit status. `ask_user` is excluded under `sysop`.
* **Pi tooling**: The package uses local Pi runs as the calling user, with private state and reviewed root scripts. The wrapper does not switch Unix accounts. Retired agent configuration, agent rules and service payloads are no longer shipped; see [Install](/documentation/install.md) for migration.
* **Creation**: Created by `sysop-init` (sysop @VERSION@): `scripts/README.md` and the [Documentation](/documentation/) pages. No findings, resolutions or machine facts yet: run `INIT.md` to document this machine.

## 2026-12-14
* **Historical root approval**: The old `sysop --sudo` workflow required one signed approval over a live local Pi backchannel. It has been replaced by terminal confirmation on the execution host.
* **Package 0.2.2 updates**: Expanded the [install guide](documentation/install.md) with exact-version Debian installation, optional checksum verification, source-install alternatives, and per-project refresh, review and validation steps.
