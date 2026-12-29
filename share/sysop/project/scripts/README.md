# scripts

Scripts that configure the localhost machine. They sit in `scripts/` of the
localhost repository, outside the documentation bundle (`../bundle`). Each
script is documented by a `type: Resolution` concept in the bundle under
`resolutions/`, which links it to its runbook.

- Flat layout: scripts, their `<script>.undo`, and data files a script reads
  from its own directory (`BASH_SOURCE`) all sit in this directory. Commit data
  files before the run; `sysop-sudo` refuses uncommitted ones.
- Root scripts are idempotent, commit `/etc` with etckeeper themselves, and have
  a `<script>.undo` (or declare `# sysop: read-only`).
- Review the script separately, then run `sysop-sudo <script-name>` as your
  normal user in a terminal on the target and confirm there. The runner
  commits and executes the pinned snapshot through `sudo`, counts applies in
  the resolution, and keeps a local log. It also queues the
  result for the Pi session in `SESSION_ID`, unless you use `--no-result`.
