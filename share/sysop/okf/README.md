# Vendored OKF Python tools

`scan.py` is copied unchanged from `okf-consume/scripts/scan.py` and
`validate.py` from `okf-generate/scripts/validate.py`, skill version 0.1.0,
from the installed Open Knowledge Format skills on 2026-12-19.
Upstream: https://github.com/open-knowledge-format/open-knowledge-format

Copyright 2026 Google LLC. Both scripts are Apache-2.0 licensed; the full
license is in `LICENSE`. Their original copyright and license headers are
preserved. Runtime: Python 3.9+ and PyYAML. These are tools, not bundle concepts.

The bundle distribution ships these snapshots; no access to a user's skill
installation is needed at build or runtime. To update, review the upstream
scripts, replace the snapshots, preserve notices, and run `make check`.
`OKF_SCANNER` and `OKF_VALIDATOR` can override them explicitly.
