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
- **Knowledge.** A tab in a session's area (its "+" menu) with a search box. The text goes to `kb scan --grep` on the
  machine the conversation works on, which looks for it literally, in any case, in the whole bundle. The bundle's
  types can be picked below it, several at once; none picked, all count, and types without a text list all of theirs.
  The tab lists the names of the concepts found; a name opens its page, and links between pages work. Under a page's
  title stand its status, who checked it, whether it is out of date and when it changed, as `kb` on that machine judges
  it. Searching takes Use on the machine, as a terminal there does. Pages are read through Pi Roam's own file access.
  Nothing is kept.
- **Markdown files.** In a session that works in a sysop project, the project's `.md` files open in the Knowledge tab
  wherever they are pressed: a file's chip in the chat, a path in a step, a row of the Files pane. All other files open
  in Pi Roam's File pane. Pi Roam has no setting for this, so the plugin puts itself before the session's opener
  (`open-pages.tsx`); if that ever stops working, the files show in the File pane again.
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
