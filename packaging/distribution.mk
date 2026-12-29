# Installer for the prebuilt bundle or agent tarball. No build dependencies.
PREFIX ?= /usr/local
DESTDIR ?=
BIN := $(DESTDIR)$(PREFIX)/bin
SHARE := $(DESTDIR)$(PREFIX)/share
.PHONY: install uninstall agent help
install:
	@if test -z "$(DESTDIR)" && test -f check-pi-roam; then sh ./check-pi-roam install; fi
	install -d "$(BIN)" "$(SHARE)"
	install -m 755 bin/* "$(BIN)/"
	@set -eu; if test -d share/sysop-package; then \
		data="$(SHARE)/sysop-package"; \
		for part in project bundle okf pi systemd; do rm -rf "$$data/$$part"; done; \
		mkdir -p "$$data"; cp -a share/sysop-package/. "$$data/"; \
		test -d "$(SHARE)/sysop-agent" || rm -f "$(BIN)/sysop"; \
		echo 'Run sysop-init as the project owner; save changes before sysop-init --update.'; \
	else \
		rm -rf "$(SHARE)/sysop-agent"; cp -a share/sysop-agent "$(SHARE)/"; \
		echo 'Run sysop-agent-install as your Pi user, without sudo, to install/update the Pi Roam plugin.'; \
	fi
uninstall:
	@for command in bin/*; do rm -f "$(BIN)/$${command##*/}"; done
	@if test -d share/sysop-package; then rm -rf "$(SHARE)/sysop-package"; else rm -rf "$(SHARE)/sysop-agent"; fi
agent:
	@bin/sysop-agent-install
help:
	@echo 'make install [PREFIX=/usr/local] [DESTDIR=staging]; make uninstall with the same prefix.'
	@echo 'Agent tarball: make agent (without sudo) installs/updates the Pi Roam plugin.'
