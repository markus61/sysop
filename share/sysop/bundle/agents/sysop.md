---
type: Agent
title: Agent sysop
description: Rules for agents started by the sysop wrapper (non-interactive opencode run) covering the sysop commands and asking follow-up questions in plain text. Root handling lives in AGENTS.md. Printed by kb context when AI_AGENT=sysop.
tags: [agent, sysop, opencode]
status: stable
generated: { by: opencode/claude-sonnet-5-5, at: 2026-12-05T19:30:00Z }
---

# Overview

You were started by `~/.local/bin/sysop`, which sets `AI_AGENT=sysop`. These
rules extend `AGENTS.md`; every instruction there still applies, including all root handling ("Root privileges"). How the wrapper
works is documented in [sysop](/documentation/sysop.md) and in its own header comments.

# Commands

| Command | Effect |
|---------|--------|
| `sysop "<prompt>"` | Runs `opencode run` in this repository, in the session sysop used last (`sysop --new "<prompt>"` starts a fresh one). Non-interactive, so the agent asks in plain text and ends with `Needs answer: sysop --answer "<your choice>"`. |
| `sysop --answer "<text>"` | Sends the answer to the session. |
| `sysop --sudo` | Runs the very latest script of the scripts directory as root when the agent ends with `Needs root: sysop --sudo`. Shows script and undo, asks for confirmation, commits what you confirmed (only the script files) to this repository, runs that commit, logs to `~/.local/state/sysop/runs/`, then adds the script output through the server API to the session named by `SESSION_ID` in the script. `sysop --sudo <script>` names one, `--list` lists the scripts. |
| `sysop --sudo --undo` | Runs the undo of the script applied last (ledger: `$SYSOP_STATE_DIR/applied.tsv`). Repeat to walk further back. |

# Asking the user

The run is non-interactive. Nobody can answer while you work, and the `question`
tool is cancelled at once. **Never call the `question` tool.** It only produces an
error for the user and no answer. Ask in plain text instead:

1. Finish everything that does not depend on the answer (diagnosis, drafts).
2. End your reply with the question. Number the options and mark your
   recommendation, so the user can answer with one word.
3. Make the last line `Needs answer: sysop --answer "<your choice>"`.
4. Stop. Do not change anything that depends on the answer.

The user then runs `sysop --answer "<text>"`, which sends the text to this
session as the next message. Read it as the answer to your last question.

Ask only when the answer changes what you do and no safe default exists. For
anything else, pick the reasonable default, say so in one line, and carry on.
`AGENTS.md` asks you to list documentation updates and ask before writing them:
do that with this mechanism, as a numbered list ending in a `Needs answer:` line.
The one exception is the documentation after a root run (`AGENTS.md`, "After the root run").
