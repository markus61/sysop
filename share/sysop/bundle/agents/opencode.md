---
type: Agent
title: Agent opencode
description: Rules for OpenCode sessions started from the UI or TUI (AI_AGENT=opencode) covering root steps that run through the opencode-polkit plugin with a desktop password dialog, and the project permission rules. Printed by bin/kb context when AI_AGENT=opencode.
tags: [agent, opencode, sudo, polkit, permissions]
status: stable
generated: { by: opencode/claude-sonnet-5-5, at: 2026-12-05T22:40:00Z }
---

# Overview

You run in an interactive OpenCode session (`AI_AGENT=opencode`, the default when
nobody sets it). The user is at the screen and can answer questions with the
`question` tool. These rules extend `AGENTS.md`; every instruction there still
applies. Agents started by the `sysop` wrapper follow [Agent sysop](/agents/sysop.md)
instead: they never run `sudo`.

# Root steps

You may run `sudo` yourself. The `opencode-polkit` plugin (loaded by
`opencode.jsonc` in the repository root)
rewrites `sudo`, `doas` and `su -c` into `pkexec`. The desktop's polkit agent
then shows a password dialog. You never see or type the password. `sudo -n`
fails unless polkit still has a cached authorization, and never opens a dialog.
`sudo -i`, `-S`, `-A`, `sudoedit` and `visudo` are refused by the plugin.

Permission rules (which `sudo` commands ask, run or are denied) are in
`opencode.jsonc`, the source of truth; the last matching rule wins. The polkit
dialog still asks for the password even when OpenCode does not.

The script-first rule of `AGENTS.md` still holds: root work, including one-off
steps, is a reviewed script with an `.undo` in `scripts/`, not a loose
command. Only the way it runs differs from sysop.

1. Diagnose without root first, then search for an existing script
   (`bin/kb resolutions "<query>"`).
2. Write the script and its `.undo` into `scripts/` (path in your
   user file), following the script rules in `AGENTS.md`. Do not commit them
   until the user has verified the result.
3. The polkit dialog shows only "run a program as another user", not the script.
   So before you run it, say in your reply what the script and its undo change.
   Run it only when the user asked for that change. Otherwise ask first.
4. Run it with `sudo bash <project>/scripts/<script>`. The undo
   is `sudo bash <project>/scripts/<script>.undo`. Do not use
   `sysop --sudo`: that is the hand-over for non-interactive runs.
5. If the dialog is dismissed or fails, do not retry in a loop. Tell the user and
   ask. On a failed password attempt the system may lock the account. If no
   dialog can appear, fall back to asking the user to run `sudo bash <script>`.
6. Verify the result without root. Document the script as a `type: Resolution`
   concept with a row in its `# Runs` section for this run (and the finding it
   resolved), update the runbook and `bundle/log.md`, and per `AGENTS.md` list the
   documentation updates and ask before writing them.
