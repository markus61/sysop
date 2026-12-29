#!/usr/bin/env python3
"""sysop-remote against fake hosts: workspaces, installation, checks."""
import json
import os
from pathlib import Path
import pty
import select
import shutil
import subprocess as sp
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
CLI = str(ROOT / "bin/sysop-remote")
VERSION = (ROOT / "share/sysop/VERSION").read_text().strip()

with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    hosts = base / "hosts"
    home = base / "home"
    tools = base / "tools"
    for path in (hosts, home, tools):
        path.mkdir()
    (tools / "ssh").symlink_to(ROOT / "tests/fake-ssh")
    env = dict(os.environ, HOME=str(home), PATH=f"{tools}:/usr/bin:/bin", FAKE_HOSTS=str(hosts))

    def new_host(alias, hostname):
        sp.run([str(ROOT / "tests/fake-host.sh"), str(hosts / alias), hostname], check=True)
        return hosts / alias

    def run(*args, code=0):
        done = sp.run([CLI, *args], env=env, text=True, stdout=sp.PIPE, stderr=sp.STDOUT, stdin=sp.DEVNULL)
        assert done.returncode == code, (args, done.returncode, done.stdout)
        return done.stdout

    def terminal(*args, answer=b"y\n"):
        pid, fd = pty.fork()
        if pid == 0:
            os.execve(CLI, [CLI, *args], env)
        data, sent, end = b"", False, time.monotonic() + 40
        while time.monotonic() < end:
            if select.select([fd], [], [], 0.2)[0]:
                try:
                    chunk = os.read(fd, 8192)
                except OSError:
                    break
                if not chunk:
                    break
                data += chunk
            if not sent and b"[y/N] " in data:
                os.write(fd, answer)
                sent = True
        code = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
        os.close(fd)
        return code, data.decode(errors="replace").replace("\r", "")

    alpha = new_host("alpha", "alpha-node")
    project = alpha / "srv/sysop"
    workspace = home / ".sysop/alpha"

    # Names that ssh would read as options, or that are ours, are refused.
    for bad in ("-oProxyCommand=x", "a b", "../x", "outbox"):
        assert "expected an SSH alias" in run("add", bad, code=2) or bad.startswith("-")
    assert "cannot connect to nowhere" in run("add", "nowhere", code=1)
    assert not (home / ".sysop/nowhere").exists()

    out = run("add", "alpha", "--path", str(project))
    config = json.loads((workspace / "remote.json").read_text())
    assert config["hostname"] == "alpha-node" and config["cwd"] == str(project), config
    assert config["env"]["SYSOP_PATH"] == str(project)
    rules = (workspace / "AGENTS.md").read_text()
    assert f"ssh -t alpha sysop-sudo --sysop-path {project} <script-name>" in rules
    assert "## Root privileges" in rules and "# INSTRUCTIONS" in rules
    for name in ("sysop-docs", "sysop-root-change"):
        skill = f".agents/skills/{name}/SKILL.md"
        assert (workspace / skill).read_bytes() == (ROOT / "share/sysop-agent/project" / skill).read_bytes()
    assert "@HOST@" not in rules and "configs on localhost" not in rules
    assert (workspace / ".pi/extensions/sysop-remote.ts").read_bytes() == \
        (ROOT / "share/sysop-agent/pi/sysop-remote.ts").read_bytes()
    assert (home / ".sysop").stat().st_mode & 0o777 == 0o700
    assert "wrote" not in run("add", "alpha"), "a second run changes nothing and keeps the path"
    assert run("list") == f"alpha  alpha-node:{project}\n"
    out = run("check", "alpha", code=1)
    assert "PROBLEM  sysop-bundle is not installed -> sysop-remote install alpha" in out, out

    # Installation: needs a terminal and a yes, then does everything.
    assert "needs a terminal" in run("install", "alpha", code=1)
    code, out = terminal("install", "alpha", answer=b"\n")
    assert code == 1 and "nothing was changed" in out and not (alpha / "sudo-calls").exists(), out
    code, out = terminal("install", "alpha")
    assert code == 0 and "PROBLEM" not in out, out
    calls = (alpha / "sudo-calls").read_text().splitlines()
    assert calls[0].startswith("apt-get install --yes /tmp/sysop-install.") and len(calls) == 2, calls
    assert (alpha / "version").read_text().strip() == VERSION
    tracked = sp.check_output(["git", "-C", str(project), "ls-files"], text=True).split()
    assert {name.split("/")[0] for name in tracked} == {"bundle", "scripts"}, tracked
    assert not (project / "AGENTS.md").exists() and not (project / ".agents").exists() and not (project / "bundle/agents").exists()
    directory = calls[0].split()[-1].rsplit("/", 1)[0]
    assert not Path(directory).exists(), "the uploaded package is removed"
    assert "PROBLEM" not in run("check")

    # Uncommitted work on the host is never mixed with an update.
    (project / "scripts/new").write_text("x")
    code, out = terminal("install", "alpha")
    assert code == 1 and "uncommitted changes" in out and len((alpha / "sudo-calls").read_text().splitlines()) == 2, out
    (project / "scripts/new").unlink()
    code, out = terminal("install", "alpha")
    assert code == 0 and "sysop-init --update" in out, out

    # The alias suddenly means another machine.
    uname = alpha / "bin/uname"
    text = uname.read_text()
    uname.write_text(text.replace("alpha-node", "impostor"))
    assert "wrong host: alpha is impostor" in run("check", "alpha", code=1)
    code, out = terminal("install", "alpha")
    assert code == 1 and "wrong host" in out, out
    assert "repeat with --hostname impostor" in run("add", "alpha", code=1)
    uname.write_text(text)
    (alpha / "offline").touch()
    assert "cannot connect to alpha" in run("check", "alpha", code=1)
    (alpha / "offline").unlink()

    # Converting a workspace made by hand keeps its files and settings.
    new_host("beta", "beta")
    hand = home / ".sysop/beta"
    (hand / ".pi/extensions").mkdir(parents=True)
    (hand / ".pi/extensions/beta.ts").write_text("old extension")
    (hand / ".pi/notes.md").write_text("notes")
    (hand / "AGENTS.md").write_text("old rules")
    (hand / "remote.json").write_text(json.dumps({"host": "beta", "cwd": "/home/me", "env": {
        "SYSOP_PATH": "/srv/beta", "PATH": "/custom:/usr/bin", "EVIL": "x"}}))
    assert "beta: made by hand, not changed" in run("refresh") and (hand / "AGENTS.md").read_text() == "old rules"
    run("add", "beta")
    config = json.loads((hand / "remote.json").read_text())
    assert config["cwd"] == "/srv/beta" and config["env"]["PATH"] == "/custom:/usr/bin" and "EVIL" not in config["env"]
    assert [path.name for path in (hand / ".pi/extensions").iterdir()] == ["sysop-remote.ts"]
    backup = next((hand / ".pi").glob("backup-*"))
    assert (backup / ".pi/extensions/beta.ts").read_text() == "old extension"
    assert (backup / "AGENTS.md").read_text() == "old rules" and (backup / ".pi/notes.md").exists()

    # Package updates reach all workspaces without a connection.
    (workspace / "AGENTS.md").write_text("stale")
    (hosts / "alpha/offline").touch()
    calls = (hosts / "calls").read_text()
    assert f"wrote {workspace / 'AGENTS.md'}" in run("refresh")
    assert (workspace / "AGENTS.md").read_text() == rules and (hosts / "calls").read_text() == calls
    # Connections never prompt, forward, or accept unknown hosts.
    for call in calls.splitlines():
        assert "StrictHostKeyChecking=yes" in call and "ClearAllForwardings=yes" in call, call
        assert "BatchMode=yes" in call or " -t " in call, call

print("sysop-remote tests passed")
