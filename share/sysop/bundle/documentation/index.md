# Documentation

Concepts of `type: Documentation`, written for the human reader: how the tools around this machine work and why. They are not resolutions and are not checked by `kb check`. Find them with `kb find "<query>"`.

* [Install](install.md) - How to install the Pi-based sysop package, configure Pi and project paths, create or update a machine project, and uninstall the tooling.
* [kb](kb.md) - `kb`, the system-wide bundle reader and checker installed by the package: commands, requirements, what `kb check` verifies.
* [okn](okn.md) - What okn is, which commands sysop uses, and how to make it available on your PATH. Required reading for anyone who installs or changes the sysop package.
* [sysop](sysop.md) - The sysop wrapper (`sysop` on `PATH`) that runs Pi locally in this project non-interactively, relays answers (--answer) and runs reviewed scripts in `scripts/` as root (--sudo, --sudo --undo, --list), with ledger, logs and feedback to the agent.
