BUNDLE ?= bundle

.PHONY: check validate hooks help

check: validate
	@bash -n "$$(command -v kb)"
	@root="$$(cd -- "$(BUNDLE)" && pwd)" && OKF_BUNDLE="$$root" kb check
	@echo "kb helper syntax OK"

validate:
	@root="$$(cd -- "$(BUNDLE)" && pwd)" && OKF_BUNDLE="$$root" $(if $(OKF_VALIDATOR),OKF_VALIDATOR="$(OKF_VALIDATOR)") kb validate

hooks:
	git config core.hooksPath .githooks
	@echo "Git hooks enabled (.githooks/pre-commit)"

help:
	@printf '%s\n' \
		'make check     Validate the bundle, kb syntax and the finding/script/run links' \
		'make validate  Validate the OKF bundle only' \
		'make hooks     Enable tracked Git hooks (once per clone)'
