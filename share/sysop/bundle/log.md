# Directory Update Log

## @DATE@
* **Package 0.2.0**: The [install guide](documentation/install.md) lists which prerequisites APT provides and how to verify the external Pi executable and OKF tooling. The package ships no sysop systemd units.
* **Bundle retrieval**: The project instructions distinguish `kb find` for targeted search from `okf-consume` for filtered inventories and trust checks. The [kb guide](documentation/kb.md) clarifies which search commands accept resolved-state flags.
* **OKF 0.3 validation**: `make validate`, the commit hook and `kb validate` use the Python validator from the `okf-generate` skill. `okn` is still used for reading and search.
* **Root workflow**: A root-change request authorizes the harness (`sysop`, `pi`, pi-gui) to prepare the script, its undo and its script concept without asking; it then gives a risk assessment and asks for `sysop --sudo`. `sysop --sudo` runs the user's newest script, increments `runs:` in the script concept and feeds output and exit status back into the same session. `ask_user` is excluded under sysop.
* **Pi tooling**: The package uses local Pi runs as the calling user, with private state and reviewed root scripts. The wrapper does not switch Unix accounts. Retired agent configuration, agent rules and service payloads are no longer shipped; see [Install](/documentation/install.md) for migration.
* **Creation**: Created by `sysop-init` (sysop @VERSION@): `AGENTS.md`, `INIT.md`, `scripts/README.md`, the agent rules in [Agents](/agents/) and the [Documentation](/documentation/) pages. No findings, resolutions or machine facts yet: run `INIT.md` to document this machine.
