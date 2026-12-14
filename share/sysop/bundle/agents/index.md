# Agents

One file per agent, named `<agent>.md`. An agent selects its file by setting the
`AI_AGENT` environment variable; `kb context` prints it after the machine and
user files. Agent files extend `AGENTS.md`, never replace it. A missing file is
normal and silently skipped.

The `sysop` wrapper sets `AI_AGENT=sysop` when starting Pi, including root-result
follow-ups. Direct Pi sessions can use the same rules by setting that variable.

* [sysop](sysop.md) - Agents started by the Pi-based `sysop` wrapper: non-interactive follow-ups (`--answer`) and root steps through reviewed scripts in `scripts/`, each with an undo script (`--sudo`, `--sudo --undo`).
