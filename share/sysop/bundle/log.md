# Directory Update Log

## 2026-12-14
* **Root approval**: The [sysop wrapper](documentation/sysop.md#approval-in-local-pi-gui) now requires one signed approval over a live local Pi backchannel for any privileged apply or undo. The extension supports local and SSH targets and returns the result to the approving session.
* **Package 0.2.2 updates**: Expanded the [install guide](documentation/install.md) with exact-version Debian installation, optional checksum verification, source-install alternatives, and per-project refresh, review and validation steps.

## @DATE@
* **Deprecations**: Every bundle retains [Documentation / Deprecations](documentation/deprecations/). OpenCode and `okn` are deprecated; all sysop uses of `okn` have been removed.
* **Package 0.2.0**: The [install guide](documentation/install.md) lists which prerequisites APT provides and how to verify the external Pi executable and OKF tooling. The package ships no sysop systemd units.
* **Bundle retrieval**: [kb](documentation/kb.md) reads files directly and delegates concept discovery and trust/freshness inventories to the `okf-consume` scanner (`OKF_SCANNER`). Bundle paths replace registry keys; initialization no longer registers bundles. Ranked/budgeted search, link expansion and the old search JSON contract are retired with explicit migration errors.
* **OKF 0.3 validation**: `make validate`, the commit hook and `kb validate` use the Python validator from the `okf-generate` skill. Neither validation nor reading and discovery require `okn`.
* **Root workflow**: A root-change request authorizes the harness (`sysop`, `pi`, pi-gui) to prepare the script, its undo and its script concept without asking; it then gives a risk assessment and asks for `sysop --sudo`. `sysop --sudo` runs the user's newest script, increments `runs:` in the script concept and feeds output and exit status back into the same session. `ask_user` is excluded under sysop.
* **Pi tooling**: The package uses local Pi runs as the calling user, with private state and reviewed root scripts. The wrapper does not switch Unix accounts. Retired agent configuration, agent rules and service payloads are no longer shipped; see [Install](/documentation/install.md) for migration.
* **Creation**: Created by `sysop-init` (sysop @VERSION@): `AGENTS.md`, `INIT.md`, `scripts/README.md`, the agent rules in [Agents](/agents/) and the [Documentation](/documentation/) pages. No findings, resolutions or machine facts yet: run `INIT.md` to document this machine.
