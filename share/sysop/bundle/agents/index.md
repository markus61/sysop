# Agents

One file per agent, named `<agent>.md`. An agent selects its file by setting the `AI_AGENT` environment variable; `bin/kb context` prints it after the machine and user files. Agent files extend `AGENTS.md`. They never replace it. A missing file is normal and silently skipped.

Why `AI_AGENT` and not `AGENT`: OpenCode overwrites `AGENT` with `1` in every shell command it runs. It keeps an `AI_AGENT` that is already set, and defaults it to `opencode` otherwise (so `agents/opencode.md` would apply to plain OpenCode runs).

* [opencode](opencode.md) - Interactive OpenCode sessions (the default when `AI_AGENT` is unset): root steps run by the agent through the `opencode-polkit` plugin and a desktop password dialog, with the permission rules of `opencode.jsonc`.
* [sysop](sysop.md) - Agents started by the `sysop` wrapper: non-interactive follow-ups (`--answer`) and root steps through reviewed scripts in `scripts/`, each with an undo script (`--sudo`, `--sudo --undo`).
