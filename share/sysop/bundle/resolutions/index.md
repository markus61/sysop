# Resolutions

Concepts of `type: Resolution`, one per script in the `scripts/` directory of this repository (outside this bundle) that changes or scans the machine, usually to resolve a [finding](/findings/). Search only resolutions with `bin/kb resolutions "<query>"`. Every resolution has a `# Runs` section that records each run and undo (root scripts: a table with the sysop ledger stamp and the finding resolved); `bin/kb check` enforces it. Explanations for the human reader, such as the `sysop` wrapper, are in [Documentation](/documentation/).

None yet. An agent adds a resolution with each script it writes, with a line in this list.
