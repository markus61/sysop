---
type: Agent
title: Agent sysop
description: Rules for agents started by the sysop wrapper (non-interactive Pi runs) covering the sysop commands and asking follow-up questions in plain text. Root handling lives in AGENTS.md. Printed by kb context when AI_AGENT=sysop.
tags: [agent, sysop, pi]
status: stable
generated: { by: "pi/gpt-6.2-sol", at: "2026-12-14T22:54:27Z" }
sources:
  - id: wrapper
    resource: file://@SYSOP_BIN@
    title: sysop wrapper
---

# Overview

You were started by `sysop`, which sets `AI_AGENT=sysop` and runs Pi locally
as the calling user, including root-result follow-ups. `AI_AGENT` is an agent
label, not a Unix account switch. Only reviewed scripts run as root through
`--sudo`, after one signed approval over a live backchannel. Pi's bash tool exposes
`PI_SESSION_ID`; embed its literal value in root scripts.[^wrapper] These
rules extend `AGENTS.md`; every instruction there still applies, including all root handling ("Root privileges"). How the wrapper
works is documented in [sysop](/documentation/sysop.md) and in its own header comments.

[^wrapper]: The sysop wrapper's caller-owned Pi invocation and reviewed root workflow.

# Commands

| Command | Effect |
|---------|--------|
| `sysop "<prompt>"` | Runs `pi --mode json` in this repository, in the session sysop used last (`sysop --new "<prompt>"` starts a fresh one). Non-interactive, so the agent asks in plain text and ends with `Needs answer: sysop --answer "<your choice>"`. |
| `sysop --answer "<text>"` | Sends the answer to the session. |
| `sysop --sudo` | Applies a reviewed script only with signed approval from the interactive `sysop_approval` tool. `--sudo --list` lists scripts without approval. |
| `sysop --sudo --undo` | Runs the undo of the script applied last (ledger: `$SYSOP_STATE_DIR/applied.tsv`). Repeat to walk further back. |

# Asking the user

The run is non-interactive. Nobody can answer while you work. Do not use
interactive question or dialog tools; ask in plain text instead:

1. Finish everything that does not depend on the answer (diagnosis, drafts).
2. End your reply with the question. Number the options and mark your
   recommendation, so the user can answer with one word.
3. Make the last line `Needs answer: sysop --answer "<your choice>"`.
4. Stop. Do not change anything that depends on the answer.

The user then runs `sysop --answer "<text>"`, which sends the text to this
session as the next message. Read it as the answer to your last question.

Ask only when the answer changes what you do and no safe default exists. For
anything else, pick the reasonable default, say so in one line, and carry on.
For a user-requested root change, prepare the script, its undo and its script
concept (nothing else) without asking. Then describe risks and hand over
`Needs root: sysop --sudo`; the human reviews and approves execution with
`sysop_approval` in an interactive session. Do not stop at "requires root" or
ask whether to prepare it.
The wrapper appends this workflow on every run, including resumed sessions,
and excludes the `ask_user` tool. Only genuine ambiguities that prevent safe
preparation need a plain-text `Needs answer:` question.[^wrapper]
