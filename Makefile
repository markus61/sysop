# sysop: a helper package for system administration with an AI agent on
# Debian-based machines. See README.md.
PREFIX  ?= /usr/local
DESTDIR ?=
VERSION := $(shell cat share/sysop/VERSION)
BINDIR  := $(DESTDIR)$(PREFIX)/bin
# /usr/local/share/sysop is a longstanding default machine project, not payload.
PAYLOAD := $(if $(filter /usr/local,$(abspath $(PREFIX))),sysop-package,sysop)
DATADIR := $(DESTDIR)$(PREFIX)/share/$(PAYLOAD)
DEBROOT := build/deb/sysop_$(VERSION)_all
SHELLS  := bin/sysop bin/sysop-init bin/kb share/sysop/project/.githooks/pre-commit tests/run.sh tests/pi-wrapper.sh tests/kb.sh

.PHONY: help check test doctor install uninstall dist deb clean

help:
	@printf '%s\n' \
		'make check      Syntax-check every shell script, then run make test' \
		'make test       Smoke test: create a project in a temp HOME and verify it' \
		'make doctor     Show which tools sysop needs are installed' \
		'make install    Install sysop, sysop-sudo, sysop-init, kb and the payload to $$(PREFIX) (default /usr/local; DESTDIR honoured)' \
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
	@for t in bash git make jq kb "$${PI_BIN:-pi}" sudo ssh flock setpriv python3 etckeeper dpkg-deb; do \
		if path=$$(command -v -- "$$t") && test -f "$$path" && test -x "$$path"; then printf '  ok       %s\n' "$$t"; \
		else printf '  missing  %s\n' "$$t"; fi; done
	@if python3 -c 'import sys, yaml; sys.exit(sys.version_info < (3, 9))' >/dev/null 2>&1; then \
		echo '  ok       Python 3.9+ with PyYAML'; else echo '  missing  Python 3.9+ with PyYAML'; fi
	@validator="$${OKF_VALIDATOR:-$$HOME/.agents/skills/okf-generate/scripts/validate.py}"; \
		if test -r "$$validator"; then printf '  ok       %s\n' "$$validator"; else printf '  missing  %s\n' "$$validator"; fi
	@scanner="$${OKF_SCANNER:-$$HOME/.agents/skills/okf-consume/scripts/scan.py}"; \
		if test -r "$$scanner"; then printf '  ok       %s\n' "$$scanner"; else printf '  missing  %s\n' "$$scanner"; fi
	@echo "Runtime: Pi (pi on PATH or PI_BIN) with caller credentials, jq, flock and setpriv (util-linux)."
	@echo "Bundle tooling: git, make, kb, Python 3.9+ with PyYAML, the OKF scanner and validator."
	@echo "Target root runs: Python 3.9+, git, bash and sudo. Optional: etckeeper. Package builds: dpkg-deb."

install:
	install -d $(BINDIR) $(DATADIR)
	install -m 755 bin/sysop bin/sysop-sudo bin/sysop-init bin/kb $(BINDIR)/
	cp -a share/sysop/. $(DATADIR)/
	# Remove retired payload files on upgrades, never installed system services.
	rm -f $(DATADIR)/systemd/sysop-opencode.service $(DATADIR)/project/opencode.jsonc.in $(DATADIR)/bundle/agents/opencode.md $(DATADIR)/pi/sysop-approval.ts
	@rmdir "$(DATADIR)/systemd" 2>/dev/null || true
ifeq ($(DESTDIR),)
	@echo 'New project? Run "$(PREFIX)/bin/sysop-init" ~/src/localhost as its owner.'
	@echo 'Existing project? Save local changes, then run "$(PREFIX)/bin/sysop-init" --update /path/to/project as its owner (not with sudo).'
endif

uninstall:
	rm -f $(BINDIR)/sysop $(BINDIR)/sysop-sudo $(BINDIR)/sysop-init $(BINDIR)/kb
	rm -rf $(DATADIR)

dist:
	@git diff --quiet HEAD -- . || echo "warning: uncommitted changes are not in the tarball"
	mkdir -p dist
	git archive --prefix=sysop-$(VERSION)/ -o dist/sysop-$(VERSION).tar.gz HEAD
	@echo dist/sysop-$(VERSION).tar.gz

deb:
	rm -rf $(DEBROOT)
	$(MAKE) --no-print-directory install DESTDIR=$(CURDIR)/$(DEBROOT) PREFIX=/usr
	install -d -m 755 $(DEBROOT)/DEBIAN $(DEBROOT)/usr/share/doc/sysop
	sed 's/@VERSION@/$(VERSION)/' packaging/control.in > $(DEBROOT)/DEBIAN/control
	install -m 755 packaging/postinst $(DEBROOT)/DEBIAN/postinst
	gzip -n -9c packaging/changelog > $(DEBROOT)/usr/share/doc/sysop/changelog.gz
	cd $(DEBROOT) && find usr -type f -print0 | LC_ALL=C sort -z | xargs -0 md5sum > DEBIAN/md5sums
	find $(DEBROOT) -type d -exec chmod 755 {} +
	find $(DEBROOT) -type f ! -perm /111 -exec chmod 644 {} +
	find $(DEBROOT) -type f -perm /111 -exec chmod 755 {} +
	mkdir -p dist
	# Older dpkg releases cannot unpack zstd-compressed package members.
	dpkg-deb -Zgzip --root-owner-group --build $(DEBROOT) dist/sysop_$(VERSION)_all.deb
	@echo dist/sysop_$(VERSION)_all.deb

clean:
	rm -rf build dist
