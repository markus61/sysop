BUNDLE ?= bundle
OKF_VALIDATOR ?= $(HOME)/.agents/skills/okf-generate/scripts/validate.py

.PHONY: check validate hooks help

check: validate
	@bash -n "$$(command -v kb)"
	@root="$$(cd -- "$(BUNDLE)" && pwd)" && OKF_BUNDLE="$$root" kb check
	@echo "kb helper syntax OK"

validate:
	@test -r "$(OKF_VALIDATOR)" || { echo "OKF validator not found or unreadable: $(OKF_VALIDATOR) (set OKF_VALIDATOR to its path)" >&2; exit 1; }
	@python3 -- "$(OKF_VALIDATOR)" "$(BUNDLE)"

hooks:
	git config core.hooksPath .githooks
	@echo "Git hooks enabled (.githooks/pre-commit)"

help:
	@printf '%s\n' \
		'make check     Validate the bundle, kb syntax and the finding/script/run links' \
		'make validate  Validate the OKF bundle only' \
		'make hooks     Enable tracked Git hooks (once per clone)'
