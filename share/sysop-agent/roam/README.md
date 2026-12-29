# sysop

The sysop plugin for Pi Roam. It makes a Roam session work with a sysop project on any machine
Roam reaches. The machine needs `sysop-bundle` and nothing else: the rules and instructions stay on the computer that
runs Pi.

## What it does

- **Results.** While a session is open, it follows `sysop-results` on every machine the session's conversations work on.
  The result of a root step arrives as a message and starts the agent. It leaves the machine's outbox only after Pi has
  stored it.
- **Rules.** In a sysop project the agent gets the sysop rules, the hand-over command for that machine, and
  `$PI_SESSION_ID` in bash. A project is a folder with `bundle/` and `scripts/`, found from the session's working folder
  upwards.
- **Instructions.** `sysop__roam__rules__read` gives agents `sysop-root-change`, `sysop-docs` and `INIT.md` on demand.
  Switch it under Agent tools in a place's Settings.
- **Terminals.** In a sysop project the agents can't open or type into terminals, because `sysop-sudo` takes its
  confirmation from one. This is a guard, not a sandbox: `bash` can still start programs as your user.

## Add a machine

1. In the Settings of a Roam project (or Global), choose New, then SSH host. Pick the alias from your `~/.ssh/config`,
   sign in with this machine's own SSH setup and test the connection.
2. Install `sysop-bundle` there: `sysop-remote install <alias>` in a terminal.
3. Start a session on that machine in its sysop project, by default `/usr/local/share/sysop`.

There is no list of machines in this plugin. Machines without sysop are left alone.

## Limits

- Pi stops a session's worker when nobody has used it for some minutes. Results then wait on the machine and arrive when
  the session is opened again. `sysop-sudo` removes results nobody collected after 30 days; its log stays.
- Pi's store may lose its last moments if this computer loses power. The log on the machine still has the output.
- Roam also reads `AGENTS.md` and skills from the machine a session works on. In a project for other machines, switch
  off AGENTS.md files and Skills in its Settings, so that nothing on a host can instruct the agent.
