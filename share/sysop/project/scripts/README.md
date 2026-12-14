# scripts

Scripts that configure the localhost machine. They sit in `scripts/` of the
localhost repository, outside the documentation bundle (`../bundle`). Each
script is documented by a `type: Resolution` concept in the bundle under
`resolutions/`, which links it to its runbook.

- Flat layout: scripts, their `<script>.undo`, and data files a script reads
  from its own directory (`BASH_SOURCE`) all sit in this directory.
- Root scripts are idempotent, commit `/etc` with etckeeper themselves, and have
  a `<script>.undo` (or declare `# sysop: read-only`).
- Use the local Pi `sysop_approval` tool to review and approve a named script
  on the target. `sysop --sudo` requires a live signed approval, commits the
  reviewed inputs and runs the approved snapshot. It increments `runs:` in
  the script concept and returns the output to the approving session.
