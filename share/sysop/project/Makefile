BUNDLE ?= bundle

.PHONY: check validate hooks update help

check: validate
	@bash -n bin/kb
	@bin/kb check
	@echo "kb helper syntax OK"

validate:
	@okn validate $(BUNDLE)

hooks:
	git config core.hooksPath .githooks
	@echo "Git hooks enabled (.githooks/pre-commit)"

update:
	sysop-init --update "$(CURDIR)"

help:
	@printf '%s\n' \
		'make check     Validate the bundle, bin/kb syntax and the finding/script/run links' \
		'make validate  Validate the OKF bundle only' \
		'make hooks     Enable tracked Git hooks (once per clone)' \
		'make update    Refresh the files of the installed sysop package (review with git diff)'
