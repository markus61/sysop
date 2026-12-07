# Documentation

Concepts of `type: Documentation`, written for the human reader: how the tools around this machine work and why. They are not resolutions, have no `# Runs` section and are not checked by `kb check`. Find them with `kb find "<query>"`.

* [Getting started](getting-started.md) - From `apt install` to the first documented machine and the daily workflow (prompt, answer, root hand-over, viewer).
* [Install](install.md) - Install a prepared sysop package on a new machine, create the project with `sysop-init`, update and uninstall.
* [Packaging](packaging.md) - Build and change the sysop package: layout, what it ships, make targets, `.deb` and tarball, release checklist.
* [kb](kb.md) - `kb`, the system-wide bundle reader and checker installed by the package: commands, requirements, what `kb check` verifies.
* [okn](okn.md) - `okn`, the OpenKnowledge CLI under `kb` and `make check`: install path, the commands used, registry.
* [sysop](sysop.md) - The `sysop` wrapper: runs opencode in this project, relays answers (`--answer`) and runs reviewed scripts in `scripts/` as root with review, ledger, log and undo (`--sudo`, `--sudo --undo`, `--sudo --list`).
