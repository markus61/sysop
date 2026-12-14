#!/usr/bin/env bash
# Local Pi integration tests: no model, server, sudo, or real user state.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home" PI_CODING_AGENT_DIR="$tmp/agent" SYSOP_PATH="$tmp/project" SYSOP_STATE_DIR="$tmp/state"
export OKF_BUNDLE="$SYSOP_PATH/bundle" PI_BIN="$tmp/pi"
unset SYSOP_SCRIPTS_DIR SYSOP_SCRIPTS_REPO
mkdir -p "$HOME" "$SYSOP_PATH/scripts" "$OKF_BUNDLE"
printf '# Instructions\n' > "$SYSOP_PATH/AGENTS.md"
git -C "$SYSOP_PATH" init -q
mkdir -p "$tmp/bin"
# Permit this fixture suite to run in root-owned CI without root execution.
printf '#!/bin/sh\ncase "$1" in -u) echo "${TEST_UID:-1000}" ;; -un) echo "${TEST_LOGIN:-human}" ;; *) /usr/bin/id "$@" ;; esac\n' > "$tmp/bin/id"
chmod +x "$tmp/bin/id"
export PATH="$tmp/bin:$PATH"
cat > "$PI_BIN" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$@" > "$SYSOP_STATE_DIR/argv"
printf '%s\n' "$(id -un)" "$HOME" > "$SYSOP_STATE_DIR/identity"
sid="${TEST_SID:-pi-test-1}"
dir=""
if [ "${TEST_READ_STDIN:-false}" = true ]; then cat > "$SYSOP_STATE_DIR/stdin"; fi
while [ "$#" -gt 0 ]; do
  case "$1" in
    --session-dir) dir=$2; shift 2 ;;
    --append-system-prompt) printf '%s\n' "$2" > "$SYSOP_STATE_DIR/policy"; shift 2 ;;
    --exclude-tools) printf '%s\n' "$2" > "$SYSOP_STATE_DIR/excluded-tools"; shift 2 ;;
    --) break ;;
    --session-id) sid=$2; shift 2 ;;
    --session)
      file=$2
      [ -f "$file" ] || file="$dir/$2.jsonl"
      sid="$(head -n 1 "$file" 2>/dev/null | jq -r .id || true)"
      [ -n "$sid" ] || sid=$2
      shift 2 ;;
    *) shift ;;
  esac
done
printf '{"type":"session","id":"%s","cwd":"%s"}\n' "$sid" "$SYSOP_PATH" | tee "$dir/$sid.jsonl"
printf '#!/usr/bin/env bash\nSESSION_ID=%s\necho test\n' "$sid" > "$SYSOP_PATH/scripts/demo"
if [ "${TEST_RETRY:-false}" = true ]; then
  printf '{"type":"message_end","message":{"role":"assistant","stopReason":"error","content":[]}}\n'
fi
awk -v n="${TEST_EVENT_COUNT:-0}" 'BEGIN { for (i=0; i<n; i++) print "{\"type\":\"tool_execution_update\",\"payload\":\"discard this\"}" }'
printf '{"type":"message_end","message":{"role":"assistant","stopReason":"%s","content":[{"type":"text","text":"Pi response"}]}}\n' "${TEST_REASON:-stop}"
if [ "${TEST_NO_SETTLED:-false}" != true ]; then
  printf '{"type":"agent_settled","aborted":%s}\n' "${TEST_ABORTED:-false}"
fi
if [ "${TEST_MALFORMED:-false}" = true ]; then printf 'invalid JSON\n'; fi
exit "${TEST_EXIT:-0}"
STUB
chmod +x "$PI_BIN"
run() { "$root/bin/sysop" "$@"; }
check_policy() {
  grep -q 'authorizes you to' "$SYSOP_STATE_DIR/policy"
  grep -q 'PREPARE it on the user' "$SYSOP_STATE_DIR/policy"
  grep -q 'without asking' "$SYSOP_STATE_DIR/policy"
  grep -q 'runs: 0' "$SYSOP_STATE_DIR/policy"
  grep -q 'and no other documentation' "$SYSOP_STATE_DIR/policy"
  grep -q 'risk assessment' "$SYSOP_STATE_DIR/policy"
  grep -qx 'Needs root: sysop --sudo' "$SYSOP_STATE_DIR/policy"
  grep -q 'Never run sudo' "$SYSOP_STATE_DIR/policy"
  grep -q 'Never use ask_user' "$SYSOP_STATE_DIR/policy"
  grep -q 'PI_SESSION_ID' "$SYSOP_STATE_DIR/policy"
  grep -qF "$SYSOP_PATH" "$SYSOP_STATE_DIR/policy"
  grep -qF "$SYSOP_PATH/scripts" "$SYSOP_STATE_DIR/policy"
  grep -q '^ask_user\(,\|$\)' "$SYSOP_STATE_DIR/excluded-tools"
}
run 'first prompt' > "$tmp/out"
check_policy
grep -q '^Pi response$' "$tmp/out"
test "$(<"$SYSOP_STATE_DIR/last-session")" = pi-test-1
grep -qx demo "$SYSOP_STATE_DIR/sessions/pi-test-1"
grep -qx json "$SYSOP_STATE_DIR/argv"
test "$(stat -c %a "$SYSOP_STATE_DIR/last-session")" = 600
run --answer 'second choice' > "$tmp/out"
check_policy
grep -qx -- --session "$SYSOP_STATE_DIR/argv"
grep -qx "$SYSOP_STATE_DIR/pi-sessions/pi-test-1.jsonl" "$SYSOP_STATE_DIR/argv"
TEST_SID=pi-test-2 run --new 'fresh prompt' > "$tmp/out"
test "$(<"$SYSOP_STATE_DIR/last-session")" = pi-test-2
! grep -qx -- --new "$SYSOP_STATE_DIR/argv"
! grep -qx -- --session "$SYSOP_STATE_DIR/argv"
run --session pi-test-1 'explicit prompt' > "$tmp/out"
test "$(<"$SYSOP_STATE_DIR/last-session")" = pi-test-1
for reason in error aborted length; do
  if TEST_REASON="$reason" run --new failure > "$tmp/out"; then
    echo "FAIL: $reason returned success" >&2; exit 1
  fi
done
if TEST_EXIT=7 run failure > "$tmp/out"; then exit 1; else test "$?" = 7; fi
for flag in --no-session --resume --session-dir --mode; do
  if run "$flag" > "$tmp/out" 2>&1; then echo "FAIL: accepted $flag"; exit 1; fi
done
# Exercise the real feedback route without executing any root script.
(
  source <(awk '/^# --- main / {exit} {print}' "$root/bin/sysop")
  test "$(session_id_of_text $'#!/bin/bash\nSESSION_ID="pi-test-1"')" = pi-test-1
  ! session_exists missing-session
  run_action=apply run_script=demo script_kind=readonly root_status=0 script_rel=demo run_stamp=20260101T000000Z
  log_file="$tmp/root.log"
  printf 'root output\n' > "$log_file"
  post_to_session pi-test-1 "$(feedback_message)" > "$tmp/feedback"
  check_policy
  grep -q 'Pi response' "$tmp/feedback"
  grep -q 'root output' "$SYSOP_STATE_DIR/argv"
)
run --sudo --list > "$tmp/out" 2>&1
grep -q demo "$tmp/out"
PI_BIN=missing-pi run --sudo --list > "$tmp/out" 2>&1
PI_BIN=missing-pi TEST_LOGIN=human run --version > "$tmp/out"
grep -q '^sysop [0-9]' "$tmp/out"
PI_BIN=missing-pi TEST_LOGIN=human run --help > "$tmp/out"
grep -q '^usage:' "$tmp/out"
# Normal prompts, answers, and feedback never use sudo or look up an account.
export TEST_SWITCH_LOG="$tmp/switch.log"
cat > "$tmp/bin/sudo" <<'SUDO'
#!/usr/bin/env bash
printf 'unexpected sudo\n' >> "$TEST_SWITCH_LOG"
exit 99
SUDO
cat > "$tmp/bin/getent" <<'GETENT'
#!/usr/bin/env bash
printf 'unexpected account lookup\n' >> "$TEST_SWITCH_LOG"
exit 99
GETENT
chmod +x "$tmp/bin/sudo" "$tmp/bin/getent"
export SUDO_BIN="$tmp/bin/sudo"
run --new 'same account' > "$tmp/out"
test "$(head -n 1 "$SYSOP_STATE_DIR/identity")" = human
test "$(tail -n 1 "$SYSOP_STATE_DIR/identity")" = "$HOME"
run --answer 'same account answer' > "$tmp/out"
run --sudo --list > "$tmp/out" 2>&1
(
  source <(awk '/^# --- main / {exit} {print}' "$root/bin/sysop")
  post_to_session pi-test-1 'root follow-up' > "$tmp/out"
)
test "$(head -n 1 "$SYSOP_STATE_DIR/identity")" = human
test "$(tail -n 1 "$SYSOP_STATE_DIR/identity")" = "$HOME"
test ! -e "$TEST_SWITCH_LOG"

# Default grep is additive, including on root-result follow-ups.
grep -Fxq -- '+grep' "$SYSOP_STATE_DIR/argv"
run --new -- --no-tools > "$tmp/out"
grep -Fxq -- '+grep' "$SYSOP_STATE_DIR/argv"
for args in '--tools read' '-t read' '--tools=read' '--no-tools' '-nt' '--no-builtin-tools' '-nbt'; do
  read -ra tool_args <<< "$args"
  run --new "${tool_args[@]}" 'explicit tool selection' > "$tmp/out"
  if grep -Fxq -- '+grep' "$SYSOP_STATE_DIR/argv"; then
    echo "FAIL: added grep despite explicit tool selection: $args" >&2; exit 1
  fi
done

# User tool exclusions retain the non-interactive dialog exclusion.
for flag in --exclude-tools -xt; do
  run --new "$flag" write 'custom tools' > "$tmp/out"
  test "$(<"$SYSOP_STATE_DIR/excluded-tools")" = ask_user,write
done
run --new --exclude-tools=grep 'custom tools equals' > "$tmp/out"
test "$(<"$SYSOP_STATE_DIR/excluded-tools")" = ask_user,grep
grep -Fxq -- '+grep' "$SYSOP_STATE_DIR/argv"

# Protocol completion, retries, parser boundaries, piped input and concurrency.
TEST_RETRY=true TEST_EVENT_COUNT=10000 run --new 'retry recovery' > "$tmp/out"
for failure in TEST_NO_SETTLED TEST_ABORTED TEST_MALFORMED; do
  if env "$failure=true" "$root/bin/sysop" --new failure > "$tmp/out" 2>&1; then
    echo "FAIL: accepted $failure"; exit 1
  fi
done
run --new -- --sudo --new --mode --sysop-path > "$tmp/out"
test "$(grep -cx -- --new "$SYSOP_STATE_DIR/argv")" = 1
grep -qx -- --sudo "$SYSOP_STATE_DIR/argv"
run --new --name --sudo 'literal name' > "$tmp/out"
grep -qx -- --sudo "$SYSOP_STATE_DIR/argv"
run --session-id=custom-session 'explicit ID' > "$tmp/out"
test "$(<"$SYSOP_STATE_DIR/last-session")" = custom-session
run --continue 'Pi continuation' > "$tmp/out"
grep -qx -- --continue "$SYSOP_STATE_DIR/argv"
TEST_SID=forked-session run --fork=custom-session 'fork' > "$tmp/out"
test "$(<"$SYSOP_STATE_DIR/last-session")" = forked-session
for args in '--session' '--model' '--new --continue' '--new --answer'; do
  read -ra invalid_args <<< "$args"
  if run "${invalid_args[@]}" > "$tmp/out" 2>&1; then echo "FAIL: accepted $args"; exit 1; fi
done
printf 'piped answer\n' | TEST_READ_STDIN=true run --answer > "$tmp/out"
grep -qx 'piped answer' "$SYSOP_STATE_DIR/stdin"
printf 'stale-agent-session\n' > "$SYSOP_STATE_DIR/last-session"
if run prompt > "$tmp/out" 2>&1; then exit 1; fi
grep -q 'start with sysop --new' "$tmp/out"
run --new recover > "$tmp/out"
(
  exec 9>"$SYSOP_STATE_DIR/agent.lock"
  flock -n 9
  if run --new concurrent > "$tmp/out" 2>&1; then exit 1; fi
  grep -q 'another sysop agent run is active' "$tmp/out"
)
# Relative configuration survives directory changes.
(
  cd "$tmp"
  SYSOP_PATH=project SYSOP_STATE_DIR=relative-state PI_BIN=./pi \
    "$root/bin/sysop" --new 'relative paths' > "$tmp/out"
)
grep -qx "$tmp/relative-state/pi-sessions" "$tmp/relative-state/argv"
test "$(<"$tmp/relative-state/last-session")" = pi-test-1
# Session lookup accepts Pi's canonical timestamp filenames and rejects links.
(
  source <(awk '/^# --- main / {exit} {print}' "$root/bin/sysop")
  mv "$PI_SESSIONS_DIR/pi-test-1.jsonl" "$PI_SESSIONS_DIR/2026-01-01_pi-test-1.jsonl"
  test "$(session_file pi-test-1)" = "$PI_SESSIONS_DIR/2026-01-01_pi-test-1.jsonl"
  ln -s "$PI_SESSIONS_DIR/2026-01-01_pi-test-1.jsonl" "$PI_SESSIONS_DIR/link.jsonl"
  ! session_file "$PI_SESSIONS_DIR/link.jsonl"
)

# Root workflow end to end: the user's newest script, its script concept, a
# mocked sudo, the run count and feedback into a session of Pi's default store
# (as written by pi or pi-gui). The client signs real challenges using a test key.
export TEST_UID="$(/usr/bin/id -u)" SYSOP_PATH="$tmp/rootproj" SYSOP_STATE_DIR="$tmp/rootstate"
export OKF_BUNDLE="$SYSOP_PATH/bundle" SYSOP_ETC_DIR="$tmp/etc"
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@localhost GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@localhost
mkdir -p "$SYSOP_PATH/scripts" "$OKF_BUNDLE/resolutions" "$SYSOP_ETC_DIR"
printf '# Instructions\n' > "$SYSOP_PATH/AGENTS.md"
git -C "$SYSOP_PATH" init -q
git -C "$SYSOP_PATH" add AGENTS.md
git -C "$SYSOP_PATH" commit -qm init
export TEST_REAL_SSH_KEYGEN="$(command -v ssh-keygen)" TEST_APPROVAL_DIR="$tmp" TEST_SUDO_CALLS="$tmp/sudo.calls"
"$TEST_REAL_SSH_KEYGEN" -q -t ed25519 -N '' -f "$tmp/approval-key"
printf 'sysop-approver %s\n' "$(<"$tmp/approval-key.pub")" > "$tmp/approvers"
# Redirect ONLY the fixed trust file into the test fixture, using real verification.
printf '#!/usr/bin/env bash\n[[ $1 == -Y && $2 == verify && $3 == -f && $4 == /etc/sysop/approvers ]] || exit 99\nshift 4\nexec "$TEST_REAL_SSH_KEYGEN" -Y verify -f "$TEST_APPROVAL_DIR/approvers" "$@"\n' > "$tmp/bin/ssh-keygen"
printf '#!/usr/bin/env bash\n[[ $1 == -n ]] || exit 99\necho sudo >> "$TEST_SUDO_CALLS"\nshift\nexec "$@"\n' > "$tmp/bin/fake-sudo"
chmod +x "$tmp/bin/ssh-keygen" "$tmp/bin/fake-sudo"
export SUDO_BIN="$tmp/bin/fake-sudo"
gui_dir="$PI_CODING_AGENT_DIR/sessions/--rootproj--"
mkdir -p "$gui_dir"
printf '{"type":"session","id":"gui-session-1"}\n' > "$gui_dir/2026-01-01T00-00-00_gui-session-1.jsonl"
write_script() {
  printf '#!/usr/bin/env bash\nset -euo pipefail\nSESSION_ID=gui-session-1\necho "root says %s"\nexit %s\n' "$1" "$2" > "$SYSOP_PATH/scripts/$1"
  printf '#!/usr/bin/env bash\nSESSION_ID=gui-session-1\necho undo %s\n' "$1" > "$SYSOP_PATH/scripts/$1.undo"
  chmod 755 "$SYSOP_PATH/scripts/$1" "$SYSOP_PATH/scripts/$1.undo"
}
concept() {
  printf -- '---\ntype: Resolution\ntitle: %s\ndescription: Test script.\ntags: [resolution, root]\nruns: 0\n---\n\n# Overview\n\nTest.\n' "$1" > "$OKF_BUNDLE/resolutions/$1.md"
}
sudo_run() {
  python3 - "$root/bin/sysop" --sudo "$@" > "$tmp/sudo.out" 2>&1 <<'PY'
import base64, json, os, pathlib, subprocess, sys

folder = pathlib.Path(os.environ['TEST_APPROVAL_DIR'])
p = subprocess.Popen(sys.argv[1:], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
line = p.stdout.readline()
if line:
    request = json.loads(line)
    assert request['protocol'] == 'sysop-approval-v1' and len(request['sha256']) == 64
    mode = os.environ.get('TEST_APPROVAL_MODE', 'sign')
    if mode == 'replay':
        p.stdin.write((folder / 'last-signature').read_bytes())
    elif mode == 'plain-y':
        p.stdin.write(b'y\n')
    elif mode != 'deny':
        if mode == 'mutate':
            target = pathlib.Path(request['project']) / 'scripts' / request['script']
            target.write_text('#!/bin/bash\necho WRONG-SNAPSHOT\n')
        signed = subprocess.check_output([
            os.environ['TEST_REAL_SSH_KEYGEN'], '-Y', 'sign', '-f', str(folder / 'approval-key'),
            '-n', 'sysop-approval-v1', '-'], input=line)
        wire = base64.b64encode(signed) + b'\n'
        (folder / 'last-signature').write_bytes(wire)
        p.stdin.write(wire)
    p.stdin.flush()
    if mode in ('deny', 'plain-y', 'replay', 'disconnect'):
        p.stdin.close()
    else:
        ready = p.stdout.readline()
        prefix = b'sysop-ready-v1 '
        if ready.startswith(prefix):
            p.stdin.write(ready.removeprefix(prefix))
            p.stdin.flush()
        elif ready:
            sys.stdout.buffer.write(ready)
for chunk in p.stdout:
    sys.stdout.buffer.write(chunk)
sys.exit(p.wait())
PY
}
write_script older-fix 0
concept older-fix
sleep 0.05
write_script fix-one 0
# The newest script of this user has no concept yet: nothing runs.
if sudo_run; then cat "$tmp/sudo.out"; echo "FAIL: ran without a script concept"; exit 1; fi
grep -q 'no script concept' "$tmp/sudo.out"
! grep -q 'root says' "$tmp/sudo.out"
# Another user's scripts are never picked without a name.
if TEST_UID=99999 sudo_run; then echo "FAIL: ran another user's script"; exit 1; fi
grep -q 'no script of yours' "$tmp/sudo.out"
concept fix-one
for mode in deny plain-y; do
  if TEST_APPROVAL_MODE="$mode" sudo_run; then echo "FAIL: ran without signed approval"; exit 1; fi
  grep -Eq 'no valid approval|invalid approval signature|untrusted approval' "$tmp/sudo.out" || { cat "$tmp/sudo.out"; exit 1; }
  test ! -e "$TEST_SUDO_CALLS"
  git -C "$SYSOP_PATH" diff --cached --quiet
  grep -qx 'runs: 0' "$OKF_BUNDLE/resolutions/fix-one.md"
done
sudo_run || { cat "$tmp/sudo.out"; exit 1; }
grep -qx 'root says fix-one' "$tmp/sudo.out"
if TEST_APPROVAL_MODE=replay sudo_run --no-continue fix-one; then echo 'FAIL: accepted a replay'; exit 1; fi
grep -q 'untrusted approval' "$tmp/sudo.out" || { cat "$tmp/sudo.out"; exit 1; }
test "$(wc -l < "$TEST_SUDO_CALLS")" = 1
if TEST_APPROVAL_MODE=disconnect sudo_run --no-continue fix-one; then echo 'FAIL: ran after disconnect'; exit 1; fi
grep -q 'backchannel closed before sudo' "$tmp/sudo.out" || { cat "$tmp/sudo.out"; exit 1; }
test "$(wc -l < "$TEST_SUDO_CALLS")" = 1
grep -qx 'runs: 1' "$OKF_BUNDLE/resolutions/fix-one.md"
grep -qx 'runs: 0' "$OKF_BUNDLE/resolutions/older-fix.md"
test -z "$(git -C "$SYSOP_PATH" status --porcelain -- bundle/resolutions/fix-one.md scripts/fix-one scripts/fix-one.undo)"
git -C "$SYSOP_PATH" log --format=%s | grep -q '^sysop: fix-one run 1 (exit 0'
git -C "$SYSOP_PATH" log --format=%s | grep -q '^sysop: fix-one (approved via Pi;'
# The result went into the pi/pi-gui session that wrote the script.
grep -qx "$gui_dir/2026-01-01T00-00-00_gui-session-1.jsonl" "$SYSOP_STATE_DIR/argv"
grep -q 'Exit status: 0' "$SYSOP_STATE_DIR/argv"
grep -q 'runs: 1' "$SYSOP_STATE_DIR/argv"
grep -q 'root says fix-one' "$SYSOP_STATE_DIR/argv"
# A failing run is counted too and its exit status reaches the session.
write_script fix-two 3
concept fix-two
if sudo_run fix-two; then echo "FAIL: failure status lost"; exit 1; fi
grep -qx 'runs: 1' "$OKF_BUNDLE/resolutions/fix-two.md"
grep -q 'Exit status: 3' "$SYSOP_STATE_DIR/argv"
grep -q 'FAILED' "$SYSOP_STATE_DIR/argv"
sudo_run fix-one || { cat "$tmp/sudo.out"; exit 1; }
grep -qx 'runs: 2' "$OKF_BUNDLE/resolutions/fix-one.md"
write_script fix-pinned 0
concept fix-pinned
printf 'helper visible in archive\n' > "$SYSOP_PATH/scripts/helper"
git -C "$SYSOP_PATH" add scripts/helper
git -C "$SYSOP_PATH" commit -qm helper
TEST_APPROVAL_MODE=mutate sudo_run --no-continue fix-pinned || { cat "$tmp/sudo.out"; exit 1; }
grep -qx 'root says fix-pinned' "$tmp/sudo.out"
! grep -q WRONG-SNAPSHOT "$tmp/sudo.out"
git -C "$SYSOP_PATH" show HEAD:scripts/fix-pinned | grep -q 'root says fix-pinned'
if TEST_APPROVAL_MODE=deny sudo_run --no-continue --undo; then echo 'FAIL: undid without approval'; exit 1; fi
sudo_run --no-continue --undo || { cat "$tmp/sudo.out"; exit 1; }
grep -qx 'undo fix-pinned' "$tmp/sudo.out"
# Older concepts without runs: start from their dated "# Runs" rows.
(
  source <(awk '/^# --- main / {exit} {print}' "$root/bin/sysop")
  printf -- '---\ntype: Resolution\n---\n\n# Runs\n\n| Run | x |\n|---|---|\n| 2026-01-01 | a |\n| 2026-01-02 | b |\n' > "$tmp/legacy.md"
  test "$(bump_concept_runs "$tmp/legacy.md")" = 3
  sed -n 3p "$tmp/legacy.md" | grep -qx 'runs: 3'
)
printf 'Pi wrapper tests passed\n'
