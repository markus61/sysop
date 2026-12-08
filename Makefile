# sysop: a helper package for system administration with an AI agent on
# Debian-based machines. See README.md.
PREFIX  ?= $(HOME)/.local
DESTDIR ?=
VERSION := $(shell cat share/sysop/VERSION)
BINDIR  := $(DESTDIR)$(PREFIX)/bin
DATADIR := $(DESTDIR)$(PREFIX)/share/sysop
DEBROOT := build/deb/sysop_$(VERSION)_all
SHELLS  := bin/sysop bin/sysop-init bin/kb share/sysop/project/.githooks/pre-commit tests/run.sh packaging/postinst packaging/prerm packaging/postrm

.PHONY: help check test doctor install uninstall dist deb clean

help:
	@printf '%s\n' \
		'make check      Syntax-check every shell script, then run make test' \
		'make test       Smoke test: create a project in a temp HOME and verify it' \
		'make doctor     Show which tools sysop needs are installed' \
		'make install    Install sysop, sysop-init, kb and the payload to $$(PREFIX) (default ~/.local; DESTDIR honoured)' \
		'make uninstall  Remove what install put there' \
		'make deb        Build dist/sysop_$(VERSION)_all.deb (needs dpkg-deb)' \
		'make dist       Build dist/sysop-$(VERSION).tar.gz from the committed files' \
		'make clean      Remove build/ and dist/'

check:
	@for f in $(SHELLS); do bash -n "$$f" || exit 1; done
	@echo "shell syntax OK ($(words $(SHELLS)) files)"
	@if command -v shellcheck >/dev/null; then shellcheck -S warning -x $(SHELLS) && echo "shellcheck OK"; \
	else echo "shellcheck not installed, skipped"; fi
	@$(MAKE) --no-print-directory test

test:
	@bash tests/run.sh

doctor:
	@for t in bash git make jq kb okn opencode sudo etckeeper less dpkg-deb; do \
		if command -v $$t >/dev/null; then printf '  ok       %s\n' $$t; else printf '  missing  %s\n' $$t; fi; done
	@if [ -x /usr/local/bin/opencode ]; then echo '  ok       /usr/local/bin/opencode (system-wide)'; else echo '  missing  /usr/local/bin/opencode (system-wide, needed by the OpenCode server unit)'; fi
	@if getent passwd sysop >/dev/null; then echo '  ok       account sysop'; else echo '  missing  account sysop (optional, OpenCode server)'; fi
	@echo "required: bash git make jq kb okn opencode. optional: sudo etckeeper less dpkg-deb, account sysop, system-wide opencode, server password file"

install:
	install -d $(BINDIR) $(DATADIR)
	install -m 755 bin/sysop bin/sysop-init bin/kb $(BINDIR)/
	cp -r --no-preserve=mode,ownership,xattr share/sysop/. $(DATADIR)/
	find $(DATADIR) -type d -exec chmod 755 {} + -exec chmod g-s {} +
	find $(DATADIR) -type f -exec chmod 644 {} +
	chmod 755 $(DATADIR)/project/.githooks/pre-commit
	@echo "installed to $(DESTDIR)$(PREFIX). Next: sysop-init (project in /usr/local/share/sysop, run as root or the sysop account)"

uninstall:
	rm -f $(BINDIR)/sysop $(BINDIR)/sysop-init $(BINDIR)/kb
	rm -rf $(DATADIR)

dist:
	@git diff --quiet HEAD -- . || echo "warning: uncommitted changes are not in the tarball"
	mkdir -p dist
	git archive --prefix=sysop-$(VERSION)/ -o dist/sysop-$(VERSION).tar.gz HEAD
	@echo dist/sysop-$(VERSION).tar.gz

deb:
	rm -rf $(DEBROOT)
	$(MAKE) --no-print-directory install DESTDIR=$(CURDIR)/$(DEBROOT) PREFIX=/usr
	find $(DEBROOT) -type d -exec chmod 755 {} + -exec chmod g-s {} +
	install -d -m 755 $(DEBROOT)/DEBIAN
	sed 's/@VERSION@/$(VERSION)/' packaging/control.in > $(DEBROOT)/DEBIAN/control
	install -m 755 packaging/postinst packaging/prerm packaging/postrm $(DEBROOT)/DEBIAN/
	install -D -m 644 share/sysop/systemd/sysop-opencode.service $(DEBROOT)/usr/lib/systemd/system/sysop-opencode.service
	install -D -m 644 share/sysop/systemd/sysop-okn-view.service $(DEBROOT)/usr/lib/systemd/system/sysop-okn-view.service
	mkdir -p dist
	dpkg-deb --root-owner-group --build $(DEBROOT) dist/sysop_$(VERSION)_all.deb
	@echo dist/sysop_$(VERSION)_all.deb

clean:
	rm -rf build dist
