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
- **Root steps.** An answer that ends with the agent's `Needs root:` line gets a "Run as root…" button, if the line is for
  the project and machine the conversation works on. It starts that machine's own `sysop-sudo`, unchanged, in a terminal
  nobody sees. A dialog shows its summary, and on request the pinned script and changes, then asks for the password when
  sudo does. No model takes part: the button passes on only the script's name, and only the operator's presses and
  typing answer. The project shown is the one used: `OKF_BUNDLE` and `SYSOP_SCRIPTS_DIR` don't count here.
  - It takes a signed-in person with Use on the machine, as a terminal there does. Agents can't reach it.
  - The password goes through Pi Roam's page and server to the terminal. It is not stored or logged, and no agent sees it.
    Away from this computer, open Pi Roam over an encrypted connection only.
  - Closing the dialog at a question runs nothing. After 10 minutes a question is given up. A script that runs
    goes on when the dialog, the connection or Pi Roam ends, and its result arrives as always.
  - A terminal works as before, and stays the way for scripts too long for the dialog.
- **Questions.** The agent asks with Pi Roam's own question buttons, or with a widget for a form. In a shell, `sysop` asks in
  plain text instead. An answer there never confirms a root step.
- **Instructions.** `sysop__roam__rules__read` gives agents `sysop-root-change`, `sysop-docs` and `INIT.md` on demand.
  Switch it under Agent tools in a place's Settings.
- **Knowledge.** A tab in a session's area (its "+" menu) with a search box. The text goes to `kb scan --grep` on the
  machine the conversation works on, which looks for it literally, in any case, in the whole bundle. The bundle's
  types can be picked below it, and findings also by state (open, accepted, resolved), several at once, each adding
  its own. None picked, all count. Types without a text list all of theirs.
  The tab lists the names of the concepts found; a name opens its page, and links between pages work. Under a page's
  title stand its type, its status, who checked it, whether it is out of date and when it changed, as `kb` on that machine judges
  it. A concept that no person has reviewed since its last change, and that isn't deprecated, has a sign-off button at
  the bottom. It adds a `verified` entry by `human:<user>` to the page, with the user Pi Roam works as on that machine.
  It changes nothing else and commits nothing. If the page changed since it was opened, it is shown again first.
  An open finding also has a Fix button. It starts a session beside this one, in the finding's project on its machine,
  sends it the Fix prompt and opens it.
  Searching and signing off take Use on the machine, as a terminal there does. Pages are read through Pi Roam's own file access.
  Nothing else is kept.
- **Fix prompt.** What the Fix button sends: Fix prompt in Global's Settings. Override it in a place's Settings to use
  another one there, or disable it there to have no Fix button. `{finding}` stands for the finding's file, such as
  `bundle/findings/no-swap.md`, and `{title}` for its title. An empty text brings back the built-in one.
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
