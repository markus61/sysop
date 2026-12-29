# Installer for the prebuilt bundle or agent tarball. No build dependencies.
PREFIX ?= /usr/local
DESTDIR ?=
PAYLOAD := $(if $(filter /usr/local,$(abspath $(PREFIX))),sysop-package,sysop)
BIN := $(DESTDIR)$(PREFIX)/bin
SHARE := $(DESTDIR)$(PREFIX)/share
.PHONY: install uninstall agent help
install:
	install -d "$(BIN)" "$(SHARE)"
	install -m 755 bin/* "$(BIN)/"
	@set -eu; if test -d share/sysop; then \
		data="$(SHARE)/$(PAYLOAD)"; \
		for part in project bundle okf pi systemd; do rm -rf "$$data/$$part"; done; \
		mkdir -p "$$data"; cp -a share/sysop/. "$$data/"; \
		test -d "$(SHARE)/sysop-agent" || rm -f "$(BIN)/sysop"; \
		echo 'Run sysop-init as the project owner; save changes before sysop-init --update.'; \
	else \
		rm -rf "$(SHARE)/sysop-agent"; cp -a share/sysop-agent "$(SHARE)/"; \
		echo 'Run sysop-agent-install as your Pi user, without sudo, to update Pi and enable delivery.'; \
	fi
uninstall:
	@for command in bin/*; do rm -f "$(BIN)/$${command##*/}"; done
	@if test -d share/sysop; then rm -rf "$(SHARE)/$(PAYLOAD)"; else rm -rf "$(SHARE)/sysop-agent"; fi
agent:
	@bin/sysop-agent-install
help:
	@echo 'make install [PREFIX=/usr/local] [DESTDIR=staging]; make uninstall with the same prefix.'
	@echo 'Agent tarball: make agent (without sudo) updates Pi and installs/updates your extension.'
