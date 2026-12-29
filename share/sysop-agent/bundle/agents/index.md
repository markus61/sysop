# Agents

One file per agent, named `<agent>.md`. An agent selects its file by setting the
`AI_AGENT` environment variable; `kb context` prints it after the machine and
user files. Agent files extend `AGENTS.md`, never replace it. A missing file is
normal and silently skipped.

The `sysop` wrapper sets `AI_AGENT=sysop` when starting Pi. Direct Pi sessions
can use the same rules by setting that variable. `sysop-sudo` does not start Pi.

* [sysop](sysop.md) - Rules for agents started by the sysop wrapper (non-interactive Pi runs) covering the sysop commands and asking follow-up questions in plain text. Root handling lives in AGENTS.md and the sysop-root-change skill. Printed by kb context when AI_AGENT=sysop.
