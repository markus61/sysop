#!/usr/bin/env bash
# Smoke test for the sysop package. Runs in a throw-away HOME, so it never
# touches the real ~/.config, ~/.local/state or any project.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

export OKF_SCANNER="${OKF_SCANNER:-$root/share/sysop/okf/scan.py}"
export OKF_VALIDATOR="${OKF_VALIDATOR:-$root/share/sysop/okf/validate.py}"
if [[ ! -r "$OKF_SCANNER" ]]; then
    echo "Missing OKF scanner: $OKF_SCANNER (install okf-consume or set OKF_SCANNER)" >&2
    exit 1
fi
if [[ ! -r "$OKF_VALIDATOR" ]]; then
    echo "Missing OKF validator: $OKF_VALIDATOR (install the okf-generate skill or set OKF_VALIDATOR)" >&2
    exit 1
fi
real_home="$HOME"
export HOME="$tmp/home"
mkdir -p "$tmp/forbidden"
printf '#!/usr/bin/env bash\necho invoked >> "$OKN_CALL_LOG"\nexit 97\n' > "$tmp/forbidden/okn"
chmod +x "$tmp/forbidden/okn"
export OKN_CALL_LOG="$tmp/okn-calls"
export PATH="$tmp/forbidden:$root/bin:$PATH"
export XDG_CONFIG_HOME="$HOME/.config"
export XDG_STATE_HOME="$HOME/.local/state"
export GIT_CONFIG_GLOBAL="$tmp/gitconfig"
unset LOCALHOST_PROJECT SYSOP_PATH SYSOP_SHARE OKF_BUNDLE SYSOP_STATE_DIR SYSOP_SCRIPTS_DIR SYSOP_SCRIPTS_REPO PI_BIN
mkdir -p "$HOME"
git config --global user.name "sysop test"
git config --global user.email "test@localhost"

failures=0
ok() { printf '  ok    %s\n' "$1"; }
fail() { printf '  FAIL  %s\n' "$1"; failures=$((failures + 1)); }
check() { local name=$1; shift; if "$@" >/dev/null 2>&1; then ok "$name"; else fail "$name"; fi; }

project="$tmp/work/localhost"

echo "package contents"
if grep -rIn -E 'R2D2|[Mm]arkus|/home/[a-z]' "$root/bin" "$root/share" "$root/packaging" "$root/Makefile" >"$tmp/leaks"; then
    cat "$tmp/leaks"; fail "no machine or user specifics in the package"
else
    ok "no machine or user specifics in the package"
fi
check "no findings or resolutions in the package" bash -c "
  ! grep -rlE --exclude=SKILL.md '^type: (Finding|Resolution)' '$root/share' &&
  test \"\$(ls '$root/share/sysop/bundle/findings' '$root/share/sysop/bundle/resolutions' | grep -vc -E '^(index.md|)\$|:')\" = 0 &&
  test -z \"\$(ls '$root/share/sysop/project/scripts' | grep -v '^README.md\$')\""

echo "sysop-init"
"$root/bin/sysop-init" "$project" >"$tmp/init.log" 2>&1 || { cat "$tmp/init.log"; fail "sysop-init exits 0"; }
check "AGENTS.md, bundle, scripts/README.md exist, no bin/kb" test -f "$project/AGENTS.md" -a ! -e "$project/bin/kb" -a -f "$project/bundle/localhost.md" -a -f "$project/scripts/README.md"
check "new projects contain no active OpenCode assets" test ! -e "$project/opencode.jsonc" -a ! -e "$project/opencode.jsonc.in" -a ! -e "$project/bundle/agents/opencode.md"
check "no pages of retired tools" bash -c '! find "$1" "$2/share" | grep -iE "deprecations|okn\.md|opencode"' _ "$project" "$root"
check "the documentation index links each page once" bash -c '
    for page in install kb sysop; do test "$(grep -c "($page.md)" "$1")" = 1 || exit 1; done
' _ "$project/bundle/documentation/index.md"
mkdir -p "$tmp/pi tools"
cp /bin/true "$tmp/pi tools/pi"
PI_BIN="$tmp/pi tools/pi" make -C "$root" doctor >"$tmp/doctor.log"
check "doctor checks the configured Pi executable" grep -Fx "  ok       $tmp/pi tools/pi" "$tmp/doctor.log"
PI_BIN="$tmp/missing-pi" "$root/bin/sysop-init" --no-register --no-git "$tmp/requirements" >"$tmp/requirements.log"
check "sysop-init reports a missing configured Pi executable" grep -F "missing Pi executable: $tmp/missing-pi" "$tmp/requirements.log"
check "install.md and kb.md are in the bundle" test -f "$project/bundle/documentation/install.md" -a -f "$project/bundle/documentation/kb.md"
skill=.agents/skills/sysop-root-change/SKILL.md
check "the skills are installed unchanged" diff -r "$root/share/sysop-agent/project/.agents" "$project/.agents"
check "AGENTS.md keeps the root safety rules and points at the skill" bash -c '
    for text in "An agent never invokes" "Do not trigger a reboot" "Needs root: sysop-sudo <script-name>" \
        "never paste secrets" "Read the \`sysop-root-change\` skill in full" "'"$skill"'"; do
        grep -qF "$text" "$1/AGENTS.md" || exit 1
    done' _ "$project"
check "AGENTS.md points at the docs skill, which has the finding and commit rules" bash -c '
    grep -qF ".agents/skills/sysop-docs/SKILL.md" "$1/AGENTS.md" &&
    for text in "name: sysop-docs" "kb check" "both directions" "Pi-Session" "kb scan --type Finding"; do
        grep -qF "$text" "$1/.agents/skills/sysop-docs/SKILL.md" || exit 1
    done' _ "$project"
cp -a "$project/bundle" "$tmp/templates"
python3 - "$project/.agents/skills" "$tmp/templates" <<'PY'
import re, sys
from pathlib import Path
skills, bundle = map(Path, sys.argv[1:])
for skill, target in (("sysop-docs", "findings/demo.md"), ("sysop-root-change", "resolutions/demo.md")):
    text = re.search(r"```markdown\n(.*?)```", (skills / skill / "SKILL.md").read_text(), re.S).group(1)
    text = text.replace("<UTC time, 2026-01-31T12:00:00Z>", "2026-01-31T12:00:00Z").replace("<open|accepted|resolved>", "resolved")
    text = text.replace("/findings/<finding>.md", "/findings/demo.md").replace("/resolutions/<script>.md", "/resolutions/demo.md")
    (bundle / target).write_text(re.sub(r"<[^<>]*>", lambda m: " ".join(["demo", *re.findall(r"\[title\]\([^)]*\)", m[0])]), text))
PY
check "the templates in the skills pass kb check, linked both ways" bash -c 'OKF_BUNDLE="$1" kb check 2>&1 | tee "$1.log" | grep -F " 0 warnings" && grep -q "are linked" "$1.log"' _ "$tmp/templates"
check "the root skill has the script, etckeeper and result rules" bash -c '
    head -n 2 "$1" | grep -qx "name: sysop-root-change" &&
    for text in PI_SESSION_ID "etckeeper unclean" "# sysop: read-only" "runs: 0" "## etckeeper" "## After the root run"; do
        grep -qF "$text" "$1" || exit 1
    done' _ "$project/$skill"
check "initial commit exists" bash -c "git -C '$project' log --oneline | grep -q ."
check "hooks path is set" test "$(git -C "$project" config core.hooksPath)" = .githooks
check "no unreplaced @PLACEHOLDER@ in the project" bash -c "! grep -rI -E '@(SCRIPTS_DIR|SYSOP_BIN|VERSION|DATE|STAMP)@' '$project' --exclude-dir=.git"
check "agent rules reserve execution and confirmation for the operator" bash -c "grep -q 'An agent never invokes.*sysop-sudo' '$project/AGENTS.md' && grep -q 'confirms there' '$project/AGENTS.md'"
check "no per-user registration" test ! -e "$XDG_CONFIG_HOME/sysop"
tracked() { git -C "$1" ls-files | cut -d/ -f1 | sort -u | tr '\n' ' '; }
check "the repository tracks only bundle/ and scripts/" test "$(tracked "$project")" = 'bundle scripts '
check "untracked project files are ignored" test -z "$(git -C "$project" status --porcelain)"

session_of() { git -C "$project" log -1 --format='%(trailers:key=Pi-Session,valueonly)'; }
commit() { git -C "$project" commit -q --allow-empty "$@"; }
PI_SESSION_ID=session-1 commit -m 'agent commit' -m 'With a body.' >/dev/null
check "an agent commit names its Pi session" test "$(session_of)" = session-1
PI_SESSION_ID=session-1 commit --amend --no-edit >/dev/null
check "amending does not repeat the session" test "$(session_of)" = session-1
env -u PI_SESSION_ID git -C "$project" commit -q --allow-empty -m 'manual commit' >/dev/null
check "a manual commit names no session" test -z "$(session_of)"
PI_SESSION_ID=$'x\nForged: yes' commit -m 'invalid session' >/dev/null
check "an invalid session ID is not recorded" bash -c '! git -C "$1" log -1 --format=%B | grep -q Forged' _ "$project"

# A remote: bundle package only, no agent files, no global git identity.
make -s -C "$root" install-bundle PREFIX="$tmp/remote" >/dev/null
remote="$tmp/machine/project"
env -u OKF_SCANNER -u OKF_VALIDATOR SYSOP_PATH="$remote" GIT_CONFIG_GLOBAL=/dev/null PATH="$tmp/remote/bin:/usr/bin:/bin" \
    "$tmp/remote/bin/sysop-init" >"$tmp/remote.log" 2>&1 || cat "$tmp/remote.log"
check "a remote project defaults to SYSOP_PATH with its own repository" test "$(git -C "$remote" rev-parse --show-toplevel)" = "$remote" -a "$(tracked "$remote")" = 'bundle scripts '
check "a remote gets a local git identity and a first commit" bash -c 'git -C "$1" config --local user.email && git -C "$1" rev-parse HEAD' _ "$remote"
check "a remote has no agent instructions" bash -c '! ls -d "$1"/{AGENTS.md,INIT.md,.agents,Makefile,bundle/agents,bundle/documentation/install.md,bundle/documentation/sysop.md} 2>/dev/null | grep . && ! grep -rF "](agents/" "$1/bundle"' _ "$remote"
check "a remote bundle has no broken links" bash -c 'OKF_BUNDLE="$1/bundle" kb check 2>&1 | grep -F " 0 warnings"' _ "$remote"

# Before 0.3.0 the project tracked its package files too.
old="$tmp/old-project"
mkdir -p "$old/bundle" "$old/scripts" "$old/compose"
cp -a "$project/bundle/." "$old/bundle/"
echo old > "$old/Makefile"; echo stack > "$old/compose/app.yaml"; echo /www/ > "$old/.gitignore"
git init -q "$old"; git -C "$old" add -A; git -C "$old" commit -qm old
"$root/bin/sysop-init" --update "$old" >"$tmp/old.log" 2>&1
check "--update stops tracking other files and lists them" bash -c 'test "$1" = "bundle " && grep -q "  compose/app.yaml" "$2"' _ "$(tracked "$old")" "$tmp/old.log"
check "--update keeps those files and custom ignore rules" test "$(<"$old/compose/app.yaml")" = stack -a "$(tail -n 1 "$old/.gitignore")" = /www/
check "--update leaves the commit to the owner" test "$(git -C "$old" log --format=%s)" = old

check "new bundle declares OKF 0.3" grep -qx 'okf_version: "0.3"' "$project/bundle/index.md"
check "kb validate accepts the new bundle by path" env OKF_BUNDLE="$project/bundle" kb validate
cp -a "$project/bundle" "$tmp/invalid bundle"
printf '%s\n' '## not-a-date' >> "$tmp/invalid bundle/log.md"
check "kb check rejects invalid OKF" bash -c '
    ! OKF_BUNDLE="$1" kb check >"$2" 2>&1 && grep -q "E005" "$2"
' _ "$tmp/invalid bundle" "$tmp/invalid.log"
check "kb validate rejects invalid OKF" bash -c '
    ! OKF_BUNDLE="$1" kb validate >"$2" 2>&1 && grep -q "E005" "$2"
' _ "$tmp/invalid bundle" "$tmp/invalid.log"

check "the commit hook passes in the new project" "$project/.githooks/pre-commit"
check "kb context prints the stub" bash -c "cd '$project' && OKF_BUNDLE='$project/bundle' kb context 2>/dev/null | grep -q 'Not documented yet'"
check "kb findings and resolutions work when empty" bash -c "cd '$project' && export OKF_BUNDLE='$project/bundle' && kb findings open && kb resolutions firewall"
check "filesystem and scanner command contracts" bash "$root/tests/kb.sh"

echo "idempotence and update"
"$root/bin/sysop-init" "$project" >"$tmp/again.log" 2>&1
check "second run creates nothing" grep -q ' 0 created, 0 refreshed' "$tmp/again.log"
check "second run leaves git clean" test -z "$(git -C "$project" status --porcelain)"
echo "local edit" >> "$project/AGENTS.md"
echo "local edit" >> "$project/$skill"
echo "local edit" >> "$project/bundle/index.md"
sed -i '/(install\.md)/d; s@^\* \[sysop\](sysop\.md).*@* [sysop](sysop.md) - Legacy handoff: sysop --sudo.@' "$project/bundle/documentation/index.md"
printf '\n%s\n' 'local edit' '* [Local machine](../localhost.md) - Keep this link.' >> "$project/bundle/documentation/index.md"
sed -i 's@^\* \[sysop\](sysop\.md).*@* [sysop](sysop.md) - Legacy approval: sysop --sudo.@' "$project/bundle/agents/index.md"
"$root/bin/sysop-init" --update "$project" >"$tmp/update.log" 2>&1
check "--update restores managed files" bash -c "! grep -q 'local edit' '$project/AGENTS.md' '$project/$skill'"
check "--update keeps seeded bundle files" bash -c "grep -q 'local edit' '$project/bundle/index.md' && grep -q 'local edit' '$project/bundle/documentation/index.md'"
check "--update refreshes shipped index links and keeps local entries" bash -c '
    grep -Fq "* [Local machine](../localhost.md)" "$1/documentation/index.md" &&
    grep -Fq "(install.md)" "$1/documentation/index.md" &&
    grep -Fq "with sysop-sudo" "$1/documentation/index.md" &&
    grep -Fq "non-interactive Pi runs" "$1/agents/index.md" &&
    ! grep -Fq "sysop --sudo" "$1/documentation/index.md" "$1/agents/index.md"
' _ "$project/bundle"

# Locked files are kept, reported, and do not stop the rest of the update.
if [[ $EUID -ne 0 ]]; then
    locked="$project/bundle/agents/index.md" locked_managed="$project/bundle/agents/sysop.md"
    cp -p "$locked" "$tmp/index.keep"
    echo 'locked edit' > "$locked"; echo 'locked edit' > "$locked_managed"
    echo 'unlocked edit' >> "$project/INIT.md"
    chmod 444 "$locked" "$locked_managed"
    check "--update succeeds with write-protected files" bash -c '"$1" --update "$2" > "$3" 2>&1' _ "$root/bin/sysop-init" "$project" "$tmp/locked.log"
    check "--update keeps and reports write-protected files" bash -c '
        [[ $(cat "$1") == "locked edit" && $(cat "$2") == "locked edit" ]] &&
        ! grep -q "unlocked edit" "$3/INIT.md" &&
        grep -Fq "protected $1" "$4" && grep -Fq "protected $2" "$4" && grep -Fq "2 protected" "$4"
    ' _ "$locked" "$locked_managed" "$project" "$tmp/locked.log"
    chmod 644 "$locked" "$locked_managed"
    cp -p "$tmp/index.keep" "$locked"
    "$root/bin/sysop-init" --update "$project" >/dev/null 2>&1
fi

echo "sysop wrapper"
check "--version" bash -c "'$root/bin/sysop' --version | grep -q '^sysop '"
printf '#!/usr/bin/env bash\n# sysop: read-only\necho hi\n' > "$project/scripts/demo-scan"
printf '#!/usr/bin/env bash\necho change\n' > "$project/scripts/demo-fix"
printf '#!/usr/bin/env bash\necho undo\n' > "$project/scripts/demo-fix.undo"
list="$(PI_BIN=/bin/true SYSOP_PATH="$project" "$root/bin/sysop-sudo" --list 2>&1 || true)"
check "sysop-sudo --list shows undo and read-only status" bash -c "grep -q 'demo-fix  \[undo: demo-fix.undo' <<<'$list' && grep -q 'demo-scan  \[read-only' <<<'$list'"

echo "Pi session integration"
check "Pi wrapper sessions and failures" bash "$root/tests/pi-wrapper.sh"
check "sysop-sudo terminal workflow" python3 "$root/tests/sysop-sudo.py"
if command -v node >/dev/null && node -e 'if (!process.features.typescript) process.exit(1)'; then
    check "live Pi result delivery" node "$root/tests/pi-delivery.mjs"
    # Pi itself is not a dependency of the tests; use an installed one.
    loader="${SYSOP_TEST_PI_LOADER:-$(find "$real_home/.pi/agent/install/releases" -path '*pi-coding-agent/dist/core/extensions/loader.js' 2>/dev/null | sort -V | tail -n 1)}"
    if [[ -n $loader ]]; then
        check "Pi tools run on the remote host only" node "$root/tests/remote-router.mjs" "$loader"
    else
        echo "  skip  remote tool routing (no Pi found; set SYSOP_TEST_PI_LOADER)"
    fi
else
    echo "Skipping live Pi delivery test (requires Node with TypeScript stripping)"
fi

echo "install and uninstall"
# Simulate an older installed payload: remove retired assets on upgrade.
mkdir -p "$tmp/prefix/share/sysop-package/"{systemd,project,bundle/agents,pi}
touch "$tmp/prefix/share/sysop-package/systemd/sysop-opencode.service" \
      "$tmp/prefix/share/sysop-package/project/opencode.jsonc.in" \
      "$tmp/prefix/share/sysop-package/bundle/agents/opencode.md" \
      "$tmp/prefix/share/sysop-package/pi/sysop-approval.ts"
make -C "$root" install install-agent PREFIX="$tmp/prefix" >"$tmp/install.log"
check "install requests an owner-run project update" grep -Fq 'sysop-init" --update' "$tmp/install.log"
check "Debian configure requests an owner-run project update" bash -o pipefail -c 'sh "$1" configure | grep -F "/usr/bin/sysop-init --update"' _ "$root/packaging/postinst-bundle"
check "install puts kb in place" test -x "$tmp/prefix/bin/kb"
check "install puts sysop-sudo and sysop-results in place" test -x "$tmp/prefix/bin/sysop-sudo" -a -x "$tmp/prefix/bin/sysop-results"
check "bundle install excludes the Pi delivery extension" test ! -e "$tmp/prefix/share/sysop-package/pi/sysop-delivery.ts"
check "installed OKF tools work without skill installs or overrides" env -u OKF_SCANNER -u OKF_VALIDATOR OKF_BUNDLE="$project/bundle" "$tmp/prefix/bin/kb" validate
check "installed scanner works without skill installs or overrides" env -u OKF_SCANNER -u OKF_VALIDATOR OKF_BUNDLE="$project/bundle" "$tmp/prefix/bin/kb" scan --json
check "install removes the retired Pi approval extension" test ! -e "$tmp/prefix/share/sysop-package/pi/sysop-approval.ts"
check "install removes retired OpenCode payloads and empty service directory" bash -c '
    test ! -e "$1/systemd" &&
    test ! -e "$1/project/opencode.jsonc.in" &&
    test ! -e "$1/bundle/agents/opencode.md"
' _ "$tmp/prefix/share/sysop-package"
check "installed sysop-init finds its data" bash -c "'$tmp/prefix/bin/sysop-init' --update '$project' >/dev/null 2>&1"
check "installed sysop reports its version" bash -c "'$tmp/prefix/bin/sysop' --version | grep -q '^sysop [0-9]'"
make -C "$root" uninstall uninstall-agent PREFIX="$tmp/prefix" >/dev/null
check "uninstall removes everything" test ! -e "$tmp/prefix/bin/sysop" -a ! -e "$tmp/prefix/bin/sysop-sudo" -a ! -e "$tmp/prefix/bin/sysop-results" -a ! -e "$tmp/prefix/bin/kb" -a ! -e "$tmp/prefix/share/sysop-package"

# A default /usr/local installation must not overwrite the default machine project.
local_prefix="$tmp/staging/usr/local"
mkdir -p "$local_prefix/share/sysop" "$local_prefix/bin"
printf '%s\n' 'local machine' >"$local_prefix/share/sysop/AGENTS.md"
printf '%s\n' 'legacy launcher' >"$tmp/legacy-sysop"
ln -s "$tmp/legacy-sysop" "$local_prefix/bin/sysop"
make -C "$root" install install-agent PREFIX=/usr/local DESTDIR="$tmp/staging" >/dev/null
check "local install puts both commands in /usr/local/bin" test -x "$local_prefix/bin/sysop" -a -x "$local_prefix/bin/sysop-sudo"
check "local install replaces a stale launcher symlink without touching its target" test ! -L "$local_prefix/bin/sysop" -a "$(<"$tmp/legacy-sysop")" = 'legacy launcher'
check "local install has separate templates and machine files" test -f "$local_prefix/share/sysop-package/VERSION" -a "$(<"$local_prefix/share/sysop/AGENTS.md")" = 'local machine'
check "local sysop loads its VERSION from the package payload" test "$("$local_prefix/bin/sysop" --version)" = "sysop $(<"$root/share/sysop/VERSION")"
check "local sysop-init finds its templates" bash -c '"$1" --update --no-register --no-git "$2" >/dev/null' _ "$local_prefix/bin/sysop-init" "$project"
make -C "$root" uninstall PREFIX=/usr/local DESTDIR="$tmp/staging" >/dev/null
check "local uninstall preserves machine project" test -f "$local_prefix/share/sysop/AGENTS.md" -a ! -e "$local_prefix/share/sysop-package"

check "nothing invokes legacy okn" test ! -e "$OKN_CALL_LOG"

if (( failures )); then echo "$failures check(s) failed"; exit 1; fi
echo "all checks passed"
