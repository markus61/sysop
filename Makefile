# Bundle distribution: every machine. Agent distribution: the workstation running Pi.
PREFIX  ?= /usr/local
DESTDIR ?=
VERSION := $(shell cat share/sysop/VERSION)
BINDIR  := $(DESTDIR)$(PREFIX)/bin
# Never share/sysop, with any prefix: that is where machine projects live, and
# installing or uninstalling must not touch one.
DATADIR := $(DESTDIR)$(PREFIX)/share/sysop-package
AGENTDIR := $(DESTDIR)$(PREFIX)/share/sysop-agent
# Every machine gets the bundle. Only the workstation that runs Pi needs the agent.
BUNDLE_BIN := sysop-sudo sysop-results sysop-init kb
AGENT_BIN := sysop sysop-remote sysop-agent-install
SHELLS := bin/sysop bin/sysop-init bin/sysop-agent-install bin/kb share/sysop/project/.githooks/pre-commit tests/run.sh tests/pi-wrapper.sh tests/kb.sh tests/distributions.sh tests/roam.sh

.PHONY: help check test doctor install install-bundle install-agent agent uninstall uninstall-bundle uninstall-agent dist dist-bundle dist-agent deb deb-bundle deb-agent clean

help:
	@printf '%s\n' \
		'make check          Syntax-check shell scripts and run tests' \
		'make test           Run smoke and integration tests' \
		'make doctor         Check runtime tools and bundled OKF scripts' \
		'make install        Alias for install-bundle (remote tools; PREFIX/DESTDIR honoured)' \
		'make install-agent  Install the sysop wrapper, agent instructions and Pi Roam plugin (needs Pi Roam)' \
		'make agent          Install/update the Pi Roam plugin for this user (no sudo)' \
		'make uninstall      Remove bundle tools (uninstall-agent removes agent payload)' \
		'make deb            Build sysop-bundle and sysop-agent Debian packages' \
		'make dist           Build separate bundle and agent tarballs from current files' \
		'make clean          Remove build/ and dist/'

check:
	@for f in $(SHELLS); do bash -n "$$f" || exit 1; done
	@echo "shell syntax OK ($(words $(SHELLS)) files)"
	@if command -v shellcheck >/dev/null; then shellcheck -S warning -x $(SHELLS) && echo "shellcheck OK"; \
	else echo "shellcheck not installed, skipped"; fi
	@$(MAKE) --no-print-directory test

test:
	@bash tests/run.sh
	@bash tests/distributions.sh

doctor:
	@for t in bash git make jq kb "$${PI_ROAM_BIN:-pi-roam}" "$${PI_BIN:-pi}" sudo ssh flock setpriv python3 etckeeper dpkg-deb; do \
		if path=$$(command -v -- "$$t") && test -f "$$path" && test -x "$$path"; then printf '  ok       %s\n' "$$t"; \
		else printf '  missing  %s\n' "$$t"; fi; done
	@if python3 -c 'import sys, yaml; sys.exit(sys.version_info < (3, 9))' >/dev/null 2>&1; then \
		echo '  ok       Python 3.9+ with PyYAML'; else echo '  missing  Python 3.9+ with PyYAML'; fi
	@for script in "$${OKF_VALIDATOR:-$(CURDIR)/share/sysop/okf/validate.py}" "$${OKF_SCANNER:-$(CURDIR)/share/sysop/okf/scan.py}"; do \
		if test -r "$$script"; then printf '  ok       %s\n' "$$script"; else printf '  missing  %s\n' "$$script"; fi; done
	@echo 'Bundle: Python 3.9+ with PyYAML, git, make, jq, bash, sudo and util-linux. OKF scripts included.'
	@echo 'Agent: install Pi Roam (and the Pi CLI for the sysop command) and configure credentials as your user; run make agent without sudo.'
	@echo 'Remote execution, bundle creation and validation do not require Pi.'

install: install-bundle
install-bundle:
	install -d $(BINDIR) $(DATADIR)
	install -m 755 $(addprefix bin/,$(BUNDLE_BIN)) $(BINDIR)/
	# Replace the payload, so files dropped from the package do not linger.
	rm -rf $(addprefix $(DATADIR)/,project bundle okf pi systemd)
	cp -a share/sysop/project share/sysop/bundle share/sysop/okf share/sysop/VERSION $(DATADIR)/
	# Before 0.3.0 the bundle had the Pi wrapper. Only the agent needs it.
	@test -d "$(AGENTDIR)" || rm -f $(BINDIR)/sysop
ifeq ($(DESTDIR),)
	@echo 'New project? Run "$(PREFIX)/bin/sysop-init" as its owner (not with sudo).'
	@echo 'Existing project? Save local changes, then run "$(PREFIX)/bin/sysop-init" --update /path/to/project as its owner (not with sudo).'
endif

install-agent:
	@test -n "$(DESTDIR)" || sh packaging/preinst-agent install
	install -d $(BINDIR) $(AGENTDIR)
	install -m 755 $(addprefix bin/,$(AGENT_BIN)) $(BINDIR)/
	rm -rf $(addprefix $(AGENTDIR)/,project bundle pi roam)
	cp -a share/sysop-agent/project share/sysop-agent/bundle share/sysop-agent/roam share/sysop/VERSION $(AGENTDIR)/
	# sysop-remote installs this on other hosts. "make deb" builds it.
	rm -f $(AGENTDIR)/sysop-bundle_*.deb
	@deb="dist/sysop-bundle_$(VERSION)_all.deb"; if test -f "$$deb"; then install -m 644 "$$deb" $(AGENTDIR)/; \
	else echo "note: $$deb not built; sysop-remote install will need --deb (or run make deb first)"; fi
	@echo 'As your Pi user (without sudo), run "$(PREFIX)/bin/sysop-agent-install" to install/update the Pi Roam plugin.'

agent:
	@bin/sysop-agent-install

uninstall: uninstall-bundle
uninstall-bundle:
	rm -f $(addprefix $(BINDIR)/,$(BUNDLE_BIN))
	rm -rf $(DATADIR)

uninstall-agent:
	rm -f $(addprefix $(BINDIR)/,$(AGENT_BIN))
	rm -rf $(AGENTDIR)
	@echo 'The plugin in your home remains; remove ~/.config/pi/plugins/sysop-roam separately if desired.'

dist: dist-bundle dist-agent
dist-bundle dist-agent:
	rm -rf build/$@
	$(MAKE) --no-print-directory install-$(patsubst dist-%,%,$@) DESTDIR=$(CURDIR)/build/$@ PREFIX=/usr
	cp packaging/distribution.mk build/$@/usr/Makefile
	cp README.md build/$@/usr/README.md
	test $@ != dist-agent || cp packaging/preinst-agent build/$@/usr/check-pi-roam
	mkdir -p dist
	tar -czf dist/sysop-$(patsubst dist-%,%,$@)-$(VERSION).tar.gz --transform='s,^usr,sysop-$(patsubst dist-%,%,$@)-$(VERSION),' -C build/$@ usr
	@echo dist/sysop-$(patsubst dist-%,%,$@)-$(VERSION).tar.gz

deb: deb-bundle deb-agent
# The agent package carries the matching bundle package for other hosts.
dist-agent deb-agent: deb-bundle
deb-bundle deb-agent:
	rm -rf build/$@
	$(MAKE) --no-print-directory install-$(patsubst deb-%,%,$@) DESTDIR=$(CURDIR)/build/$@ PREFIX=/usr
	install -d -m 755 build/$@/DEBIAN build/$@/usr/share/doc/sysop-$(patsubst deb-%,%,$@)
	sed 's/@VERSION@/$(VERSION)/g' packaging/control-$(patsubst deb-%,%,$@).in > build/$@/DEBIAN/control
	install -m 755 packaging/postinst-$(patsubst deb-%,%,$@) build/$@/DEBIAN/postinst
	test ! -f packaging/preinst-$(patsubst deb-%,%,$@) || install -m 755 packaging/preinst-$(patsubst deb-%,%,$@) build/$@/DEBIAN/preinst
	gzip -n -9c packaging/changelog > build/$@/usr/share/doc/sysop-$(patsubst deb-%,%,$@)/changelog.gz
	cd build/$@ && find usr -type f -print0 | LC_ALL=C sort -z | xargs -0 md5sum > DEBIAN/md5sums
	find build/$@ -type d -exec chmod 755 {} +
	find build/$@ -type f ! -perm /111 -exec chmod 644 {} +
	find build/$@ -type f -perm /111 -exec chmod 755 {} +
	mkdir -p dist
	dpkg-deb -Zgzip --root-owner-group --build build/$@ dist/sysop-$(patsubst deb-%,%,$@)_$(VERSION)_all.deb
	@echo dist/sysop-$(patsubst deb-%,%,$@)_$(VERSION)_all.deb

clean:
	rm -rf build dist
