# Findings

Concepts of `type: Finding`: something found on this machine that is wrong, risky or worth a decision. State and severity are tags (`open`, `accepted`, `resolved`; `high`, `medium`, `low`), so they are never repeated here. List them with `kb findings [tag ...]`, for example `kb findings open high`. A `resolved` finding links the script that fixed it, and that script's concept links the finding back (`kb check`). Discovery uses `kb scan --type Finding` or `kb findings`; resolved findings are not implicitly hidden. Filter explicitly with `kb findings open` or `kb scan --type Finding --tag resolved`. Scanner `--current` is a lifecycle filter, not an open-findings filter.

None yet. `INIT.md` writes the findings of the first scan here, one file each, with a line in this list.
