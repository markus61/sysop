# Documentation

Concepts of `type: Documentation`, written for the human reader: how the tools around this machine work and why. They are not resolutions and are not checked by `kb check`. Locate them with `kb scan --type Documentation --grep "<text>"`, then read selected files.

* [Deprecations](deprecations/) - Deprecated tools and workflows, their replacements and remaining migration work; required in every bundle.
* [Install](install.md) - How to install the Pi-based sysop package, configure Pi and project paths, create or update a machine project, and uninstall the tooling.
* [kb](kb.md) - How kb reads bundle files, delegates discovery to the OKF consumer scanner, and checks finding and resolution links without a registry or search engine.
* [okn (deprecated)](okn.md) - Historical reference for the retired okn integration, replaced by direct bundle reads and the OKF consumer scanner.
* [sysop](sysop.md) - The sysop wrapper (`sysop` on `PATH`) that runs Pi locally in this project non-interactively, relays answers (--answer) and runs reviewed scripts in `scripts/` as root (--sudo, --sudo --undo, --list), with ledger, logs and feedback to the agent.
