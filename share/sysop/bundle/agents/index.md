# Agents

One file per agent, named `<agent>.md`. An agent selects its file by setting the `AI_AGENT` environment variable; `kb context` prints it after the machine and user files. Agent files extend `AGENTS.md`. They never replace it. A missing file is normal and silently skipped.

Why `AI_AGENT` and not `AGENT`: OpenCode overwrites `AGENT` with `1` in every shell command it runs. It keeps an `AI_AGENT` that is already set, and defaults it to `opencode` otherwise (so `agents/opencode.md` would apply to plain OpenCode runs).

* [opencode](opencode.md) - Interactive OpenCode sessions (the default when `AI_AGENT` is unset): the user can answer with the `question` tool.
* [sysop](sysop.md) - Agents started by the `sysop` wrapper: non-interactive, so questions go through plain text and `sysop --answer`.

All root and sudo handling (scripts, undo, hand-over, after the root run) is defined only in `AGENTS.md`, "Root privileges".
