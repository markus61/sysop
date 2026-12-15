# Resolutions

Concepts of `type: Resolution`, one per script in the `scripts/` directory of this repository (outside this bundle) that changes or scans the machine, usually to resolve a [finding](/findings/). Discover only resolutions with `kb resolutions "<text>"` or `kb scan --type Resolution --grep "<text>"`, then read selected files; no ranking or token budget is applied. A root script's concept carries `runs: N` in its frontmatter: the agent prepares it with `runs: 0` and `sysop-sudo` increments it after every started apply; `kb check` enforces it. Explanations for the human reader, such as the `sysop` wrapper, are in [Documentation](/documentation/).

None yet. An agent adds a resolution with each script it writes, with a line in this list.
