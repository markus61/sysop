# Documentation

Concepts of `type: Documentation`, written for the human reader: how the tools around this machine work and why. They are not resolutions, have no `# Runs` section and are not checked by `bin/kb check`. Find them with `bin/kb find "<query>"`.

* [Install](install.md) - Install the sysop package, create the project for a machine with `sysop-init`, update and uninstall.
* [sysop](sysop.md) - The `sysop` wrapper: runs opencode in this project, relays answers (`--answer`) and runs reviewed scripts in `scripts/` as root with review, ledger, log and undo (`--sudo`, `--sudo --undo`, `--sudo --list`).
