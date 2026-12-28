# Installer for the prebuilt bundle or agent tarball. No build dependencies.
PREFIX ?= /usr/local
DESTDIR ?=
PAYLOAD := $(if $(filter /usr/local,$(abspath $(PREFIX))),sysop-package,sysop)
.PHONY: install uninstall agent help
install:
	install -d "$(DESTDIR)$(PREFIX)/bin" "$(DESTDIR)$(PREFIX)/share"
	install -m 755 bin/* "$(DESTDIR)$(PREFIX)/bin/"
	@set -eu; if test -d share/sysop; then \
		data="$(DESTDIR)$(PREFIX)/share/$(PAYLOAD)"; \
		mkdir -p "$$data"; \
		cp -a share/sysop/. "$$data/"; \
		rm -f "$$data/pi/sysop-delivery.ts" "$$data/pi/sysop-approval.ts" \
			"$$data/systemd/sysop-opencode.service" "$$data/project/opencode.jsonc.in" "$$data/bundle/agents/opencode.md"; \
		rmdir "$$data/pi" "$$data/systemd" 2>/dev/null || true; \
	else cp -a share/sysop-agent "$(DESTDIR)$(PREFIX)/share/"; fi
	@echo 'Bundle: run sysop-init as the project owner; save changes before sysop-init --update.'
	@echo 'Agent: run sysop-agent-install as your Pi user, without sudo, to enable/update delivery.'
uninstall:
	@for command in bin/*; do rm -f "$(DESTDIR)$(PREFIX)/bin/$${command##*/}"; done
	@if test -d share/sysop; then rm -rf "$(DESTDIR)$(PREFIX)/share/$(PAYLOAD)"; \
	else rm -rf "$(DESTDIR)$(PREFIX)/share/sysop-agent"; fi
agent:
	@bin/sysop-agent-install
help:
	@echo 'make install [PREFIX=/usr/local] [DESTDIR=staging]; make uninstall with the same prefix.'
	@echo 'Agent tarball: make agent (without sudo) checks Pi and installs/updates your extension.'
