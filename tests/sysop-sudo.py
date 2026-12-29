#!/usr/bin/env python3
"""Exercise the terminal protocol and the Git/ledger/outbox path without sudo."""
import errno
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pty
import select
import shlex
import signal
import subprocess as sp
import sys
import tempfile
import threading
import time

RUNNER = Path(__file__).resolve().parents[1] / "bin/sysop-sudo"
RESULTS = RUNNER.with_name("sysop-results")
FIXTURE = Path(__file__).resolve().with_name("sysop-sudo-fixture.py")
CLI = [sys.executable, str(FIXTURE)]


def terminal(env, args=(), answer=b"yes\n", before=None, prefix=()):
    command = list(prefix) + CLI + list(args)
    pid, fd = pty.fork()
    if pid == 0:
        # Background jobs of a shell start with Ctrl-C ignored.
        signal.signal(signal.SIGINT, signal.SIG_DFL)
        os.execvpe(command[0], command, env)
    data = b""
    sent = False
    try:
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline:
            if not select.select([fd], [], [], max(0, deadline - time.monotonic()))[0]:
                break
            try:
                chunk = os.read(fd, 8192)
            except OSError as exc:
                if exc.errno != errno.EIO:
                    raise
                chunk = b""
            if not chunk:
                _, status = os.waitpid(pid, 0)
                pid = None
                return os.waitstatus_to_exitcode(status), data.decode(errors="replace")
            data += chunk
            if not sent and b"[y/N] " in data:
                if before:
                    before()
                os.write(fd, answer)
                sent = True
        raise AssertionError(f"terminal timed out: {data!r}")
    finally:
        os.close(fd)
        if pid:
            os.kill(pid, 9)
            os.waitpid(pid, 0)


def dialog(env, args, *steps, typeahead=b""):
    """Each step waits for terminal text or a file, then sends keys or calls f(pid)."""
    pid, fd = pty.fork()
    if pid == 0:
        # Background jobs of a shell start with Ctrl-C ignored.
        signal.signal(signal.SIGINT, signal.SIG_DFL)
        os.execvpe(CLI[0], CLI + list(args), env)
    data = b""
    position = 0
    steps = list(steps)
    try:
        if typeahead:
            os.write(fd, typeahead)
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline:
            if select.select([fd], [], [], 0.05)[0]:
                try:
                    chunk = os.read(fd, 8192)
                except OSError:
                    chunk = b""
                if not chunk:
                    _, status = os.waitpid(pid, 0)
                    pid = None
                    assert not steps, (steps, data)
                    return os.waitstatus_to_exitcode(status), data.decode(errors="replace").replace("\r", "")
                data += chunk
            if steps:
                wait, act = steps[0]
                found = wait.exists() if isinstance(wait, Path) else data.find(wait, position) >= 0
                if found:
                    if not isinstance(wait, Path):
                        position = data.find(wait, position) + len(wait)
                    steps.pop(0)
                    act(pid) if callable(act) else os.write(fd, act)
        raise AssertionError(f"dialog timed out: {data!r}")
    finally:
        os.close(fd)
        if pid:
            os.kill(pid, 9)
            os.waitpid(pid, 0)


with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    home = base / "home"
    home.mkdir()
    project = base / "project with spaces"
    scripts = project / "scripts"
    scripts.mkdir(parents=True)
    resolution = project / "bundle/resolutions/demo.md"
    resolution.parent.mkdir(parents=True)
    state = base / "state"
    fixture_sudo = base / "fake-sudo"
    calls = base / "calls"
    etc = base / "etc"
    etc.mkdir()
    fixture_sudo.write_text(f'''#!/usr/bin/env bash
set -eu
printf '%s\\n' "$1 $2" >> {shlex.quote(str(calls))}
[[ ${{DENY_SUDO:-}} != 1 ]] || exit 1
[[ $1 == -k ]] || exit 98
shift
if [[ $1 == -n ]]; then shift; fi
[[ $1 == -- && $2 == /bin/bash && $3 == -c ]] || exit 99
# Run only our fixture scripts, as the test user.
runner=$(printf '%s\\n' "$4" | grep -v 'EUID')
exec "$2" -c "$runner" "${{@:5}}"
''')
    fixture_sudo.chmod(0o755)
    env = dict(os.environ, HOME=str(home), SYSOP_PATH=str(project), SYSOP_STATE_DIR=str(state),
               FIXTURE_ETC=str(etc), FIXTURE_SUDO=str(fixture_sudo), PI_BIN="nonexistent-pi",
               OKF_BUNDLE=str(project / "bundle"), SYSOP_SCRIPTS_DIR=str(scripts),
               GIT_AUTHOR_NAME="Fixture", GIT_AUTHOR_EMAIL="fixture@example.net",
               GIT_COMMITTER_NAME="Fixture", GIT_COMMITTER_EMAIL="fixture@example.net")

    def git(*args):
        return sp.check_output(["git", "-C", str(project), *args], env=env, text=True)

    git("init", "-q")
    git("commit", "--allow-empty", "-qm", "init")
    head = git("rev-parse", "HEAD")
    main = scripts / "demo"
    undo = scripts / "demo.undo"
    main.write_text("#!/bin/bash\nSESSION_ID=pi-one\necho UNIQUE-SCRIPT-TEXT\nexit 3\n")
    undo.write_text("#!/bin/bash\nSESSION_ID=other-session\necho ORIGINAL-UNDO\n")
    resolution.write_text("---\ntype: Resolution\nruns: 0\n---\n")
    shared = home / ".sysop"
    events = shared / "outbox"

    # Root output must not land in a directory others can read or redirect.
    shared.mkdir(mode=0o775)
    shared.chmod(0o775)
    status, summary = terminal(env, ("demo",), answer=b"\n")
    assert status and "log only (must be a directory only you can access" in summary, summary
    shared.rmdir()
    other = base / "other-directory"
    other.mkdir(mode=0o700)
    shared.symlink_to(other, target_is_directory=True)
    status, summary = terminal(env, ("demo",), answer=b"\n")
    assert status and "Result to:  log only (must be" in summary and not list(other.iterdir()), summary
    shared.unlink()
    assert not calls.exists()
    listed = sp.check_output(CLI + ["--list"], env=env, text=True)
    assert "demo  [undo: demo.undo]" in listed, listed
    no_tty = sp.run(CLI + ["demo"], input="yes\n", env=env, text=True, capture_output=True)
    assert no_tty.returncode and "requires terminal" in no_tty.stderr and not calls.exists(), no_tty
    status, summary = terminal(dict(env, FIXTURE_CHECK_PRIVILEGES="1"), ("demo",), prefix=("setpriv", "--no-new-privs", "--"))
    assert status and "privilege gain is disabled" in summary and "[y/N]" not in summary, summary
    assert git("rev-parse", "HEAD") == head and not calls.exists()
    status, summary = terminal(env, answer=b"\n")
    assert status and "declined" in summary and "Result to:  Pi session pi-one (not open here; waits until it is)" in summary, summary
    assert "Run count:  0" in summary and "UNIQUE-SCRIPT-TEXT" not in summary, summary
    assert git("rev-parse", "HEAD") == head and not git("diff", "--cached", "--name-only")
    assert "runs: 0" in resolution.read_text() and not calls.exists()
    (project / "unrelated").write_text("leave staged\n")
    git("add", "unrelated")

    def change_after_pinning():
        assert not calls.exists()
        main.write_text("#!/bin/bash\nSESSION_ID=pi-one\necho NOT-THE-PINNED-SCRIPT\n")

    status, summary = terminal(env, ("demo", "--non-interactive"), before=change_after_pinning)
    assert status == 3 and "result queued" in summary and "UNIQUE-SCRIPT-TEXT" not in summary, (status, summary)
    assert "Machine:" in summary and "Script:     demo" in summary and "Run count:  0" in summary, summary
    assert calls.read_text() == "-k -n\n" and "runs: 1" in resolution.read_text()
    assert git("diff", "--cached", "--name-only") == "unrelated\n"
    event = json.loads(next(events.glob("*.json")).read_text())
    assert event["version"] == 2 and event["session_id"] == "pi-one"
    assert event["started"] and event["exit_status"] == 3 and event["run_count"] == 1, event
    assert "UNIQUE-SCRIPT-TEXT" in event["output"] and "NOT-THE-PINNED-SCRIPT" not in event["output"], event
    undo.write_text("#!/bin/bash\necho NOT-THE-APPLIED-UNDO\n")
    status, summary = terminal(env, ("--undo",))
    assert status == 0 and "Run count:  1" in summary and "Script:     demo.undo" in summary, summary
    event = next(e for p in events.glob("*.json") if (e := json.loads(p.read_text()))["action"] == "undo")
    assert event["session_id"] == "pi-one" and "ORIGINAL-UNDO" in event["output"], event
    assert "NOT-THE-APPLIED-UNDO" not in event["output"] and "runs: 1" in resolution.read_text()
    assert events.stat().st_mode & 0o777 == 0o700
    assert all(path.stat().st_mode & 0o777 == 0o600 for path in events.iterdir())

    bodies = git("log", "-3", "--format=%s|%(trailers:key=Pi-Session,valueonly)").split("\n")
    assert "sysop-sudo: demo run 1 (exit 3)|pi-one" in bodies, bodies
    assert "sysop-sudo: demo (confirmed on target)|pi-one" in bodies, bodies

    # A follower gets exactly its own session's results, including those that
    # were waiting, and only an acknowledgement removes one.
    foreign = json.loads(next(events.glob("*.json")).read_text()) | {"run_id": "foreign", "session_id": "pi-two"}
    (events / "foreign.json").write_text(json.dumps(foreign))
    (events / "foreign.json").chmod(0o600)
    (events / "broken.json").write_text("{")
    (events / "broken.json").chmod(0o600)

    def follow(session="pi-one"):
        return sp.Popen([str(RESULTS), "--follow", session], env=env, bufsize=0,  # select() must see every line
                        stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.PIPE)

    def receive(client, kind):
        assert select.select([client.stdout], [], [], 10)[0], f"no {kind}"
        message = json.loads(client.stdout.readline())
        assert message["type"] == kind, message
        return message

    def ack(client, run):
        client.stdin.write(json.dumps({"ack": run}).encode() + b"\n")

    def wait_for(condition):
        deadline = time.monotonic() + 10
        while not condition():
            assert time.monotonic() < deadline, "timed out"
            time.sleep(0.05)

    # Results are handed over in the order they were queued, not by run ID.
    for index, name in enumerate(("zz-early", "aa-late")):
        early = foreign | {"run_id": name, "session_id": "pi-order"}
        (events / f"{name}.json").write_text(json.dumps(early))
        (events / f"{name}.json").chmod(0o600)
        os.utime(events / f"{name}.json", ns=(0, 10**18 + index))
    ordered = follow("pi-order")
    receive(ordered, "hello")
    receive(ordered, "listening")
    assert [receive(ordered, "result")["event"]["run_id"] for _ in range(2)] == ["zz-early", "aa-late"]
    for name in ("zz-early", "aa-late"):
        ack(ordered, name)
    wait_for(lambda: not (events / "aa-late.json").exists())
    ordered.communicate()

    listed = sp.check_output([str(RESULTS), "--list"], env=env, text=True, stderr=sp.DEVNULL)
    assert len(listed.splitlines()) == 3 and "session pi-two" in listed, listed
    first = follow()
    assert receive(first, "hello")["protocol"] == 1
    receive(first, "listening")
    waiting = [receive(first, "result")["event"] for _ in range(2)]
    assert [event["action"] for event in waiting] == ["apply", "undo"], waiting
    ack(first, waiting[0]["run_id"])
    ack(first, "foreign")
    ack(first, "../../escape")
    wait_for(lambda: not (events / (waiting[0]["run_id"] + ".json")).exists())
    assert (events / "foreign.json").exists() and (events / (waiting[1]["run_id"] + ".json")).exists()

    # A second window waits. When the first is killed it takes over and gets
    # the result that was never acknowledged.
    second = follow()
    receive(second, "hello")
    receive(second, "waiting")
    first.kill()
    first.communicate()
    receive(second, "listening")
    assert receive(second, "result")["event"] == waiting[1]
    ack(second, waiting[1]["run_id"])

    # A live session gets the result while the operator watches, also when
    # sudo was refused.
    def answer():
        delivered.append(receive(second, "result")["event"])
        ack(second, delivered[-1]["run_id"])

    delivered = []
    worker = threading.Thread(target=answer)
    status, summary = terminal(dict(env, DENY_SUDO="1"), ("demo",), before=worker.start)
    worker.join()
    assert status == 1 and "no run counted" in summary, summary
    assert "Pi session pi-one (listening)" in summary and "result delivered to Pi session pi-one" in summary, summary
    assert not delivered[0]["started"] and delivered[0]["exit_status"] == 1, delivered
    second.stdin.close()
    assert second.wait(10) == 0, "closing stdin ends the follower"
    second.stdout.close()
    second.stderr.close()
    assert sorted(path.name for path in events.iterdir()) == ["broken.json", "foreign.json"]
    assert "runs: 1" in resolution.read_text() and len((state / "applied.tsv").read_text().splitlines()) == 2

    # A connection that died silently frees the session; pings keep it.
    quiet = sp.Popen([str(RESULTS), "--follow", "pi-idle", "--idle-exit", "2"], env=env, bufsize=0,
                     stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.PIPE)
    receive(quiet, "hello")
    receive(quiet, "listening")
    for _ in range(4):
        time.sleep(1)
        quiet.stdin.write(b'{"ping": true}\n')
    assert quiet.poll() is None, "pings keep the connection"
    assert quiet.wait(10) == 1 and b"stopped responding" in quiet.stderr.read()
    quiet.communicate()

    # The operator can keep a result local. Uncollected ones expire.
    os.utime(events / "foreign.json", (0, 0))
    status, summary = terminal(env, ("demo", "--no-result"))
    assert status == 0 and "Result to:  log only (--no-result)" in summary and "queued" not in summary, summary
    assert "runs: 2" in resolution.read_text() and (events / "foreign.json").exists()
    status, summary = terminal(env, ("demo",))
    assert status == 0 and "result queued for Pi session pi-one" in summary, summary
    assert not (events / "foreign.json").exists() and len(list(events.glob("2*.json"))) == 1
    with (state / "sudo.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        status, summary = terminal(env, ("demo",))
        assert status and "another privileged run is active" in summary and "[y/N]" not in summary, summary

    # The shipped runner takes neither modules nor root-relevant paths from
    # the environment.
    source = RUNNER.read_text()
    assert source.startswith("#!/usr/bin/python3 -I\n")
    assert '\nSUDO = "/usr/bin/sudo"\n' in source and '\nETC = "/etc"\n' in source
    assert RESULTS.read_text().startswith("#!/usr/bin/python3 -I\n") and "sudo\"" not in RESULTS.read_text()
    assert "SUDO_BIN" not in source and "SYSOP_ETC_DIR" not in source
    planted = base / "planted"
    planted.mkdir()
    (planted / "argparse.py").write_text("raise SystemExit('PLANTED MODULE')\n")
    (planted / "python3").write_text("#!/bin/sh\necho PLANTED PYTHON\n")
    (planted / "python3").chmod(0o755)
    listed = sp.run([str(RUNNER), "--list"], text=True, capture_output=True,
                    env=dict(env, PYTHONPATH=str(planted), PATH=f"{planted}:{env['PATH']}"))
    assert listed.returncode == 0 and "PLANTED" not in listed.stdout + listed.stderr, listed

    # --- reviewed snapshot, interruption and undo safety ---
    PROMPT = b"[y/N] "
    ledger = state / "applied.tsv"
    pending = state / "pending-run.json"

    def rows():
        return [line.split("\t") for line in ledger.read_text().splitlines()]

    def script(name, body, shebang="#!/bin/bash", undo=True):
        (scripts / name).write_text(f"{shebang}\nSESSION_ID=pi-one\n{body}\n")
        if undo:
            (scripts / (name + ".undo")).write_text(f"#!/bin/bash\necho UNDO-{name}\n")
        (resolution.parent / (name + ".md")).write_text("---\ntype: Resolution\nruns: 0\n---\n")

    def last_log():
        return max((state / "runs").iterdir(), key=lambda path: path.stat().st_mtime_ns).read_text()

    # Ctrl-C: the apply is recorded and is what --undo selects next.
    script("interrupted", f"touch {shlex.quote(str(base / 'started'))}\nsleep 5\necho NOT-REACHED")
    status, summary = dialog(env, ("interrupted",), (PROMPT, b"y\n"), (base / "started", b"\x03"))
    assert status == 130 and "script exit status: 130" in summary, (status, summary)
    assert rows()[-1][1:3] == ["apply", "interrupted"] and rows()[-1][5] == "130", rows()[-1]
    assert not pending.exists() and "NOT-REACHED" not in last_log() and "sysop-sudo record" in last_log()
    assert "runs: 1" in (resolution.parent / "interrupted.md").read_text()
    status, summary = dialog(env, ("--undo",), (PROMPT, b"y\n"))
    assert status == 0 and "interrupted.undo" in summary and "Undoes run: " + rows()[-2][0] in summary, summary

    # SIGTERM to the recorder must not lose a run that sudo continues.
    script("terminated", f"touch {shlex.quote(str(base / 'term'))}\nsleep 1\necho COMPLETED")
    status, summary = dialog(env, ("terminated",), (PROMPT, b"y\n"),
                             (base / "term", lambda pid: os.kill(pid, signal.SIGTERM)))
    assert "waiting for the root run" in summary and rows()[-1][2] == "terminated", summary
    assert "COMPLETED" in last_log() and rows()[-1][5] == "0" and status == 0

    # A killed recorder blocks apply and undo until the operator records it.
    script("killed", f"trap '' HUP\ntouch {shlex.quote(str(base / 'kill'))}\nsleep 2")
    before = len(rows())
    status, summary = dialog(env, ("killed",), (PROMPT, b"y\n"),
                             (base / "kill", lambda pid: os.kill(pid, signal.SIGKILL)))
    assert status == -9 and pending.exists() and len(rows()) == before
    for args in (("--undo",), ("demo",)):
        status, summary = dialog(env, args)
        assert status == 1 and "--record-interrupted" in summary and "[y/N]" not in summary, summary

    def record():
        return sp.run(CLI + ["--record-interrupted"], env=env, text=True, capture_output=True)

    result = record()
    assert result.returncode == 1 and "still active" in result.stderr and pending.exists(), result.stderr
    deadline = time.monotonic() + 10
    while (result := record()).returncode and time.monotonic() < deadline:
        time.sleep(0.1)
    assert result.returncode == 0 and not pending.exists(), result.stderr
    assert len(rows()) == before + 1 and rows()[-1][2] == "killed" and rows()[-1][7] == "undoable"
    assert "runs: 1" in (resolution.parent / "killed.md").read_text()
    lost = [event for path in events.glob("2*.json") if (event := json.loads(path.read_text()))["script"] == "killed"]
    assert len(lost) == 1 and lost[0]["exit_status"] == int(rows()[-1][5]) and lost[0]["run_count"] == 1, lost
    assert "no interrupted run" in record().stderr and len(rows()) == before + 1
    status, summary = dialog(env, ("--undo",), (PROMPT, b"y\n"))
    assert status == 0 and "killed.undo" in summary, summary

    # Shebang options apply; ones we cannot honour are refused before a prompt.
    for name, shebang in (("strict", "#!/bin/bash -e"), ("strict-env", "#!/usr/bin/env -S bash -eu -o pipefail")):
        script(name, "false\necho CONTINUED", shebang=shebang)
        status, summary = dialog(env, (name,), (PROMPT, b"y\n"))
        assert status == 1 and "CONTINUED" not in last_log(), last_log()
    script("odd", "echo x", shebang="#!/bin/bash -c")
    status, summary = dialog(env, ("odd",))
    assert status == 1 and "unsupported Bash option" in summary, summary

    # Changed data files block; other pending scripts are only reported.
    (scripts / "data").write_text("OLD\n")
    git("add", "scripts/data")
    git("commit", "-qm", "data", "--", "scripts/data")
    (scripts / "data").write_text("NEW\n")
    script("reader", "cat data")
    status, summary = dialog(env, ("reader",))
    assert status == 1 and "not in the snapshot: 'data'" in summary and "[y/N]" not in summary, summary
    git("add", "scripts/data")
    git("commit", "-qm", "data", "--", "scripts/data")
    status, summary = dialog(env, ("reader",), (PROMPT, b"y\n"))
    assert status == 0 and "NEW" in last_log() and "Not included (uncommitted): 'odd'" in summary, summary
    script("caller", "bash odd")
    status, summary = dialog(env, ("caller",))
    assert status == 1 and "not in the snapshot: 'odd'" in summary, summary

    # A change script needs an undo; a declared read-only script does not.
    script("no-undo", "echo x", undo=False)
    status, summary = dialog(env, ("no-undo",))
    assert status == 1 and "missing no-undo.undo" in summary and "[y/N]" not in summary, summary
    script("scan", "# sysop: read-only\necho x", undo=False)
    status, summary = dialog(env, ("scan",), (PROMPT, b"y\n"))
    assert status == 0 and "declared read-only" in summary and rows()[-1][7] == "readonly", summary

    # Typeahead is discarded. "d" shows the pinned content without letting it
    # control the terminal, and does not count as consent.
    script("shown", "echo REVIEW-ME # \x1b[2K\u202e")
    (scripts / ".gitattributes").write_text("* -diff\n")
    git("add", "scripts/.gitattributes")
    git("commit", "-qm", "attributes", "--", "scripts/.gitattributes")
    count = len(rows())
    status, summary = dialog(env, ("shown",), (PROMPT, b"d\ny\n"), (PROMPT, b"n\n"), typeahead=b"y\n")
    assert status == 1 and "declined" in summary and len(rows()) == count, summary
    assert "+echo REVIEW-ME" in summary and "\\x1b[2K\\u202e" in summary and "\x1b" not in summary, summary
    assert hashlib.sha256((scripts / "shown").read_bytes()).hexdigest() in summary
    assert "scripts/shown.undo" in summary, summary

print("sysop-sudo terminal tests passed")
