# Remote System Administration Project: @HOST@

This local folder is a launcher, not the administration target. The target is **@HOST@**. Paths such as `/etc`, `@PATH@` and `bundle/localhost.md` refer to that host, not to the computer running Pi. Where the rules below or the sysop skills say "localhost" or "this machine", they mean @HOST@.

Your `bash`, `read`, `write` and `edit` tools run on @HOST@ over SSH; their descriptions say so. If they do not name **@HOST@**, stop and ask the operator to reload the workspace and to run `sysop-remote check @HOST@`. The host name is checked before every operation. On a connection or host name failure, stop and report it. **Never fall back to the local computer**, even for read-only checks.

- Relative paths start at the project, `@PATH@` (`$SYSOP_PATH`). It is a git repository of its own on @HOST@.
- `AGENTS.md` and `INIT.md` do not exist on @HOST@. You are reading the first; your read tool returns the second for the path `INIT.md`.
- Hand over root steps with this line instead of the one in the rules below and in the `sysop-root-change` skill, so the operator can paste it on their own computer: `Needs root: ssh -t @HOST@ sysop-sudo --sysop-path @PATH@ <script-name>` (for a rollback `... --undo`).
- The result of the run arrives in this session by itself while it is open.
