# Findings

Concepts of `type: Finding`: something found on this machine that is wrong, risky or worth a decision. State and severity are tags (`open`, `accepted`, `resolved`; `high`, `medium`, `low`), so they are never repeated here. List them with `bin/kb findings [tag ...]`, for example `bin/kb findings open high`. A `resolved` finding links the script that fixed it, and that script's `# Runs` table links the finding back (`bin/kb check`). Searches (`bin/kb find`, `explore`, `sources`, `text`) hide resolved findings by default; add `--resolved` to include them or `--only-resolved` to show only them.

None yet. `INIT.md` writes the findings of the first scan here, one file each, with a line in this list.
