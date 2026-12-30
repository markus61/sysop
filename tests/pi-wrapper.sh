#!/usr/bin/env bash
# Local Pi integration tests: no model, server, sudo, or real user state.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home" PI_CODING_AGENT_DIR="$tmp/agent" SYSOP_PATH="$tmp/project" SYSOP_STATE_DIR="$tmp/state"
export OKF_BUNDLE="$SYSOP_PATH/bundle" PI_BIN="$tmp/pi"
unset SYSOP_SCRIPTS_DIR SYSOP_SCRIPTS_REPO SYSOP_SHARE
mkdir -p "$HOME" "$SYSOP_PATH/scripts" "$OKF_BUNDLE"
printf '# Instructions\n\n## Root privileges\n\nUse the retired sysop --sudo workflow.\n' > "$SYSOP_PATH/AGENTS.md"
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
if [ "${TEST_PRIVILEGE_GUARDS:-false}" = true ]; then
  awk '$1 == "NoNewPrivs:" { found = ($2 == 1) } END { exit !found }' /proc/self/status
  for tool in sudo sudoedit doas su pkexec sysop-sudo sysop-remote; do
    status=0
    "$tool" </dev/null > "$SYSOP_STATE_DIR/guard-$tool" 2>&1 || status=$?
    test "$status" -eq 126
    grep -Fq 'blocked in a sysop agent run' "$SYSOP_STATE_DIR/guard-$tool"
  done
fi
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
skill="$root/share/sysop-agent/project/.agents/skills/sysop-root-change/SKILL.md"
check_policy() {
  # The runtime policy must contain the whole packaged section, including
  # the pointer to the packaged skill, but not neighboring sections or stale project text.
  local packaged supplied
  packaged="$(awk '/^## Root privileges$/ { show=1; next } show && /^## / { exit } show' "$root/share/sysop-agent/project/AGENTS.md")"
  supplied="$(awk 'show { print } /^Path of the sysop-root-change skill/ { show=1 }' "$SYSOP_STATE_DIR/policy")"
  test -n "$packaged"
  test "$supplied" = "$packaged"
  grep -Fq 'Needs root: sysop-sudo <script-name>' "$SYSOP_STATE_DIR/policy"
  if grep -Fq 'sysop --sudo' "$SYSOP_STATE_DIR/policy"; then return 1; fi
  grep -q '^Launcher: sysop, shell mode' "$SYSOP_STATE_DIR/policy"
  grep -q 'Never use ask_user' "$SYSOP_STATE_DIR/policy"
  grep -Fq 'Needs answer: sysop --answer' "$SYSOP_STATE_DIR/policy"
  grep -Fq "project copy: $skill" "$SYSOP_STATE_DIR/policy"
  # The long workflow is loaded on demand.
  if grep -q 'PI_SESSION_ID' "$SYSOP_STATE_DIR/policy"; then return 1; fi
  grep -qF "$SYSOP_PATH" "$SYSOP_STATE_DIR/policy"
  grep -qF "$SYSOP_PATH/scripts" "$SYSOP_STATE_DIR/policy"
  grep -Fxq "Bundle directory: $OKF_BUNDLE" "$SYSOP_STATE_DIR/policy"
  grep -Fxq "KB command (shell-escaped): $(printf '%q' "$root/bin/kb")" "$SYSOP_STATE_DIR/policy"
  grep -Fq "Use Pi's read tool for bundle Markdown" "$SYSOP_STATE_DIR/policy"
  grep -Fq 'Do not shell out to kb index or kb read.' "$SYSOP_STATE_DIR/policy"
  grep -q '^ask_user\(,\|$\)' "$SYSOP_STATE_DIR/excluded-tools"
}
# A launcher symlink and a shadowing kb on PATH must not change which kb
# the agent is told to use.
printf '#!/bin/sh\nexit 99\n' > "$tmp/bin/kb"
chmod +x "$tmp/bin/kb"
ln -s "$root/bin/sysop" "$tmp/bin/sysop"
sysop 'first prompt' > "$tmp/out" 2> "$tmp/err"
grep -Fq 'root instructions' "$tmp/err"
grep -Fq 'sysop-init --update' "$tmp/err"
grep -Fq 'Use the retired sysop --sudo workflow.' "$SYSOP_PATH/AGENTS.md"
check_policy
grep -q '^Pi response$' "$tmp/out"
test "$(<"$SYSOP_STATE_DIR/last-session")" = pi-test-1
grep -qx demo "$SYSOP_STATE_DIR/sessions/pi-test-1"
grep -qx json "$SYSOP_STATE_DIR/argv"
test "$(stat -c %a "$SYSOP_STATE_DIR/last-session")" = 600
cp "$root/share/sysop-agent/project/AGENTS.md" "$SYSOP_PATH/AGENTS.md"
# A current AGENTS.md with an outdated skill still warns.
mkdir -p "$SYSOP_PATH/.agents/skills/sysop-root-change"
echo stale > "$SYSOP_PATH/.agents/skills/sysop-root-change/SKILL.md"
run --new 'stale skill' > "$tmp/out" 2> "$tmp/err"
grep -Fq 'sysop-init --update' "$tmp/err"
check_policy
cp "$skill" "$SYSOP_PATH/.agents/skills/sysop-root-change/SKILL.md"
printf '\nLocal repository rules.\n' >> "$SYSOP_PATH/AGENTS.md"
run --answer 'second choice' > "$tmp/out" 2> "$tmp/err"
test ! -s "$tmp/err"
check_policy
mkdir -p "$tmp/bad-payload/project"
printf '# Incomplete instructions\n' > "$tmp/bad-payload/project/AGENTS.md"
if SYSOP_SHARE="$tmp/bad-payload" run 'missing packaged policy' > "$tmp/blocked" 2> "$tmp/error"; then exit 1; fi
grep -Fq 'packaged root instructions missing' "$tmp/error"
cp "$root/share/sysop-agent/project/AGENTS.md" "$tmp/bad-payload/project/AGENTS.md"
if SYSOP_SHARE="$tmp/bad-payload" run 'missing packaged skill' > "$tmp/blocked" 2> "$tmp/error"; then exit 1; fi
grep -Fq 'packaged root instructions missing' "$tmp/error"
test ! -s "$tmp/blocked"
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
if run --sudo --list > "$tmp/out" 2>&1; then exit 1; fi
grep -q 'moved to sysop-sudo' "$tmp/out"
PI_BIN=missing-pi TEST_LOGIN=human run --version > "$tmp/out"
grep -q '^sysop [0-9]' "$tmp/out"
PI_BIN=missing-pi TEST_LOGIN=human run --help > "$tmp/out"
grep -q '^usage:' "$tmp/out"
# Normal prompts and answers never use sudo or look up an account.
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
for tool in sudoedit doas su pkexec sysop-sudo sysop-remote; do ln -s sudo "$tmp/bin/$tool"; done
TEST_PRIVILEGE_GUARDS=true run --new 'same account' > "$tmp/out"
test "$(head -n 1 "$SYSOP_STATE_DIR/identity")" = human
test "$(tail -n 1 "$SYSOP_STATE_DIR/identity")" = "$HOME"
run --answer 'same account answer' > "$tmp/out"
test ! -e "$TEST_SWITCH_LOG"

# Default grep is additive.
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

printf 'Pi wrapper tests passed\n'
