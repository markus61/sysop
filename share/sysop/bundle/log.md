# Directory Update Log

## @DATE@
* **Safer root runs**: [sysop-sudo](documentation/sysop.md#terminal-confirmation) records interrupted runs so undo selects the right script, shows the pinned script and changes on request, and refuses missing undos, uncommitted data files and unsupported shebang options.
* **Separate distributions**: The [bundle distribution](documentation/install.md) includes remote tools, templates and the OKF Python scanner and validator. The independent agent distribution checks Pi and installs/updates sysop-delivery for the calling user; package installation never changes user homes.
* **Live Pi delivery**: The target runner sends queued results to the opt-in Pi extension. [Retry delivery](documentation/sysop.md#results-and-undo) without re-running a script.
* **Package 0.2.8**: [Register Pi result routes](documentation/sysop.md#results-and-undo) as the target user without running the script or invoking sudo. The runner explains why an unconfigured route is unavailable.
* **Install and update**: The default system-local install puts both commands in `/usr/local/bin` and keeps the packaged templates separate from the machine project. The [install guide](documentation/install.md) explains the owner-run update; the [workflow guide](documentation/sysop.md) documents terminal-only execution and how to return results to Pi.
* **Target-side execution**: [sysop-sudo](documentation/sysop.md#terminal-confirmation) replaces the Pi approval backchannel with terminal confirmation on the executing host and queues results for configured session routes.
* **Deprecations**: Every bundle retains [Documentation / Deprecations](documentation/deprecations/). OpenCode and `okn` are deprecated; all sysop uses of `okn` have been removed.
* **Package 0.2.0**: The [install guide](documentation/install.md) lists which prerequisites APT provides and how to verify the external Pi executable and OKF tooling. The package ships no sysop systemd units.
* **Bundle retrieval**: [kb](documentation/kb.md) reads files directly and delegates concept discovery and trust/freshness inventories to the `okf-consume` scanner (`OKF_SCANNER`). Bundle paths replace registry keys; initialization no longer registers bundles. Ranked/budgeted search, link expansion and the old search JSON contract are retired with explicit migration errors.
* **OKF 0.3 validation**: `make validate`, the commit hook and `kb validate` use the Python validator from the `okf-generate` skill. Neither validation nor reading and discovery require `okn`.
* **Root workflow**: An agent prepares the script, undo and concept, then gives a risk assessment and names the exact `sysop-sudo` command for the operator. The target runner counts started applies and saves their output and exit status. `ask_user` is excluded under `sysop`.
* **Pi tooling**: The package uses local Pi runs as the calling user, with private state and reviewed root scripts. The wrapper does not switch Unix accounts. Retired agent configuration, agent rules and service payloads are no longer shipped; see [Install](/documentation/install.md) for migration.
* **Creation**: Created by `sysop-init` (sysop @VERSION@): `AGENTS.md`, `INIT.md`, `scripts/README.md`, the agent rules in [Agents](/agents/) and the [Documentation](/documentation/) pages. No findings, resolutions or machine facts yet: run `INIT.md` to document this machine.

## 2026-12-14
* **Historical root approval**: The old `sysop --sudo` workflow required one signed approval over a live local Pi backchannel. It has been replaced by terminal confirmation on the execution host.
* **Package 0.2.2 updates**: Expanded the [install guide](documentation/install.md) with exact-version Debian installation, optional checksum verification, source-install alternatives, and per-project refresh, review and validation steps.
