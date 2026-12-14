# scripts

Scripts that configure the localhost machine. They sit in `scripts/` of the
localhost repository, outside the documentation bundle (`../bundle`). Each
script is documented by a `type: Resolution` concept in the bundle under
`resolutions/`, which links it to its runbook.

- Flat layout: scripts, their `<script>.undo`, and data files a script reads
  from its own directory (`BASH_SOURCE`) all sit in this directory.
- Root scripts are idempotent, commit `/etc` with etckeeper themselves, and have
  a `<script>.undo` (or declare `# sysop: read-only`).
- `sysop --sudo` runs the calling user's newest script: it commits what the
  user confirms (script, undo and script concept), runs that commit as root,
  increments `runs:` in the script concept and feeds the output back to the
  session that wrote the script.
