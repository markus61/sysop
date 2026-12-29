#!/usr/bin/env python3
"""sysop-remote against fake hosts: installation and checks."""
import os
from pathlib import Path
import pty
import select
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
    at = ("--path", str(project))

    # Names that ssh would read as options are refused, and odd paths.
    for bad in ("-oProxyCommand=x", "a b", "../x"):
        run("check", bad, code=2)
    assert "expected an absolute path" in run("check", "alpha", "--path", "/srv/a b", code=2)
    assert "cannot connect to nowhere" in run("check", "nowhere", code=1)
    out = run("check", "alpha", *at, code=1)
    assert f"PROBLEM  sysop-bundle is not installed -> sysop-remote install alpha --path {project}" in out, out

    # Installation: needs a terminal and a yes, then does everything.
    assert "needs a terminal" in run("install", "alpha", *at, code=1)
    code, out = terminal("install", "alpha", *at, answer=b"\n")
    assert code == 1 and "nothing was changed" in out and not (alpha / "sudo-calls").exists(), out
    code, out = terminal("install", "alpha", *at)
    assert code == 0 and "PROBLEM" not in out and "On alpha, which calls itself alpha-node" in out, out
    calls = (alpha / "sudo-calls").read_text().splitlines()
    assert calls[0].startswith("apt-get install --yes /tmp/sysop-install.") and len(calls) == 2, calls
    assert (alpha / "version").read_text().strip() == VERSION
    tracked = sp.check_output(["git", "-C", str(project), "ls-files"], text=True).split()
    assert {name.split("/")[0] for name in tracked} == {"bundle", "scripts"}, tracked
    assert not (project / "AGENTS.md").exists() and not (project / ".agents").exists() and not (project / "bundle/agents").exists()
    directory = calls[0].split()[-1].rsplit("/", 1)[0]
    assert not Path(directory).exists(), "the uploaded package is removed"
    assert "PROBLEM" not in run("check", "alpha", *at)

    # Uncommitted work on the host is never mixed with an update.
    (project / "scripts/new").write_text("x")
    code, out = terminal("install", "alpha", *at)
    assert code == 1 and "uncommitted changes" in out and len((alpha / "sudo-calls").read_text().splitlines()) == 2, out
    (project / "scripts/new").unlink()
    code, out = terminal("install", "alpha", *at)
    assert code == 0 and "sysop-init --update" in out, out

    # Several hosts: one that is away does not hide the others.
    (new_host("beta", "beta") / "offline").touch()
    out = run("check", "beta", "alpha", *at, code=1)
    assert "cannot connect to beta" in out and "connected to alpha-node" in out, out
    assert not (home / ".sysop").exists(), "nothing is kept on this computer"
    # Connections never prompt, forward, or accept unknown hosts.
    for call in (hosts / "calls").read_text().splitlines():
        assert "StrictHostKeyChecking=yes" in call and "ClearAllForwardings=yes" in call, call
        assert "BatchMode=yes" in call or " -t " in call, call

print("sysop-remote tests passed")
