# Remote System Administration Project: @HOST@

The administration target is **@HOST@**, which Pi Roam calls "@MACHINE@". Your `bash`, `read`, `write` and `edit` tools run there. Where the rules below or the sysop instructions say "localhost" or "this machine", they mean @HOST@.

- The project is `@PATH@` (`$SYSOP_PATH`). It is a git repository of its own. Relative paths start at your working folder, which may be below it.
- The rules, the skills and `INIT.md` come from the computer that runs Pi, not from @HOST@. Where the rules name the skill `sysop-root-change` or `sysop-docs`, or `INIT.md`, read it in a `codemode` script: `return await tools.sysop__roam__rules__read({ name: "sysop-root-change" })`. Do not create these files on @HOST@.
- If `AGENTS.md`, `CLAUDE.md` or skills from @HOST@ also reach you, these rules win.
- Never fall back to another computer when @HOST@ does not answer. Stop and report it.
- Hand over root steps with this line instead of the one in the rules below and in `sysop-root-change`: `@HANDOVER@` (for a rollback `--undo` instead of the script name). The operator may use another SSH alias.
