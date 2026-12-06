# scripts

Scripts that configure this machine. They sit in `scripts/` of the project
repository, outside the documentation bundle (`../bundle`). Each script is
documented by a `type: Resolution` concept in the bundle under `resolutions/`,
which links it to its runbook and records its runs.

- Flat layout: scripts, their `<script>.undo`, and data files a script reads
  from its own directory (`BASH_SOURCE`) all sit in this directory.
- Root scripts are idempotent, commit `/etc` with etckeeper themselves, and have
  a `<script>.undo` (or declare `# sysop: read-only`).
- `sysop --sudo` commits what the user confirms and runs that commit as root
  (only the script files go into the commit).
