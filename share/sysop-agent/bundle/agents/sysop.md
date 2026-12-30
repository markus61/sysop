---
type: Agent
title: Agent sysop
description: Rules for agents started by the sysop wrapper (non-interactive Pi runs) covering the sysop commands and asking follow-up questions in plain text. Root handling lives in AGENTS.md and the sysop-root-change skill. Printed by kb context when AI_AGENT=sysop.
tags: [agent, sysop, pi]
status: stable
generated: { by: "pi/claude", at: "2026-12-30T15:49:28Z" }
sources:
  - id: wrapper
    resource: file://@SYSOP_BIN@
    title: sysop wrapper
  - id: runner
    resource: file://@SYSOP_BIN@-sudo
    title: sysop-sudo
---

# Overview

You were started by `sysop`, which sets `AI_AGENT=sysop` and runs Pi locally
as the calling user. `AI_AGENT` is an agent label, not a Unix account switch.
Pi's bash tool exposes `PI_SESSION_ID`; embed its literal value in root
scripts.[^wrapper] The user runs `sysop-sudo` in a terminal on the target, and
confirms there.[^runner] Follow `AGENTS.md` and the
`sysop-root-change` skill, and see [sysop](../documentation/sysop.md)
for the command reference.

[^wrapper]: The sysop wrapper's caller-owned Pi invocation and handoff policy.
[^runner]: The sysop-sudo terminal prompt and root execution workflow.

# Commands

| Command | Effect |
|---------|--------|
| `sysop "<prompt>"` | Runs `pi --mode json` in this repository, in the session sysop used last (`sysop --new "<prompt>"` starts a fresh one). Non-interactive, so the agent asks in plain text and ends with `Needs answer: sysop --answer "<your choice>"`. |
| `sysop --answer "<text>"` | Sends the answer to the session. |
| `sysop-sudo <script-name>` | User command: confirms and runs the named script on the target. `sysop-sudo --list` lists scripts without confirming. |
| `sysop-sudo --undo` | Runs the undo of the script applied last (ledger: `$SYSOP_STATE_DIR/applied.tsv`). Repeat to walk further back. |

# Asking the user

`sysop` is the shell mode of "Asking the user" in `AGENTS.md`: nobody can
answer while you work, and the wrapper excludes `ask_user`.[^wrapper]

1. Finish everything that does not depend on the answer (diagnosis, drafts).
2. End your reply with the question in plain text. Number the options and mark
   your recommendation, so the user can answer with one word.
3. Make the last line `Needs answer: sysop --answer "<your choice>"`.
4. Stop. Do not change anything that depends on the answer.

`sysop --answer "<text>"` sends the text to this session as the next message.
Read it as the answer to your last question. Where a safe default exists, use
it, say so in one line, and carry on.

# Root results

The runner logs the result on the target and queues it for the session named in
the script. A one-shot `sysop` run does not receive it. Wait for the user or a
delivered result before claiming that anything ran.[^runner]
