BUNDLE ?= bundle

.PHONY: check validate hooks help

# kb reads the bundle of this project, whatever the okn registry says.
check: export OKF_BUNDLE := $(abspath $(BUNDLE))
check: validate
	@bash -n "$$(command -v kb)"
	@kb check
	@echo "kb helper syntax OK"

validate:
	@okn validate $(BUNDLE)

hooks:
	git config core.hooksPath .githooks
	@echo "Git hooks enabled (.githooks/pre-commit)"

help:
	@printf '%s\n' \
		'make check     Validate the bundle, kb syntax and the finding/script/run links' \
		'make validate  Validate the OKF bundle only' \
		'make hooks     Enable tracked Git hooks (once per clone)'
