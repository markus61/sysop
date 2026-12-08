#!/usr/bin/env bash
# Smoke test for the sysop package. Runs in a throw-away HOME, so it never
# touches the real ~/.config, ~/.local/state, the okn registry or any project.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

export HOME="$tmp/home"
export XDG_CONFIG_HOME="$HOME/.config"
export XDG_STATE_HOME="$HOME/.local/state"
export GIT_CONFIG_GLOBAL="$tmp/gitconfig"
unset LOCALHOST_PROJECT SYSOP_PATH OKF_BUNDLE SYSOP_STATE_DIR SYSOP_SCRIPTS_DIR SYSOP_SCRIPTS_REPO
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
  ! grep -rlE '^type: (Finding|Resolution)' '$root/share' &&
  test \"\$(ls '$root/share/sysop/bundle/findings' '$root/share/sysop/bundle/resolutions' | grep -vc -E '^(index.md|)\$|:')\" = 0 &&
  test -z \"\$(ls '$root/share/sysop/project/scripts' | grep -v '^README.md\$')\""

echo "sysop-init"
"$root/bin/sysop-init" "$project" >"$tmp/init.log" 2>&1 || { cat "$tmp/init.log"; fail "sysop-init exits 0"; }
check "AGENTS.md, bundle, opencode.jsonc, scripts/README.md exist, no bin/kb" test -f "$project/AGENTS.md" -a ! -e "$project/bin/kb" -a -f "$project/bundle/localhost.md" -a -f "$project/opencode.jsonc" -a -f "$project/scripts/README.md"
check "install.md, getting-started.md, packaging.md, kb.md and okn.md are in the bundle" test -f "$project/bundle/documentation/getting-started.md" -a -f "$project/bundle/documentation/install.md" -a -f "$project/bundle/documentation/packaging.md" -a -f "$project/bundle/documentation/kb.md" -a -f "$project/bundle/documentation/okn.md"
check "no CLAUDE.md (OpenCode reads AGENTS.md)" test ! -e "$project/CLAUDE.md" -a ! -L "$project/CLAUDE.md"
check "initial commit exists" bash -c "git -C '$project' log --oneline | grep -q ."
check "hooks path is set" test "$(git -C "$project" config core.hooksPath)" = .githooks
check "no unreplaced @PLACEHOLDER@ in the project" bash -c "! grep -rI -E '@(SCRIPTS_DIR|SYSOP_BIN|VERSION|DATE|STAMP)@' '$project' --exclude-dir=.git"
check "opencode.jsonc denies sudo and sysop --sudo to agents" bash -c "grep -q '\"sudo \*\", \"effect\": \"deny\"' '$project/opencode.jsonc' && grep -q 'sysop --sudo\*' '$project/opencode.jsonc'"
check "sysop-init writes no per-user project file" test ! -e "$XDG_CONFIG_HOME/sysop/project"
check "sysop-init defaults to /usr/local/share/sysop" bash -c "grep -q 'SYSOP_PATH:-/usr/local/share/sysop' '$root/bin/sysop-init'"

if command -v okn >/dev/null; then
    check "make check passes in the new project" make -C "$project" check
    check "kb context prints the stub" bash -c "cd '$project' && OKF_BUNDLE='$project/bundle' kb context 2>/dev/null | grep -q 'Not documented yet'"
    check "kb findings and resolutions work when empty" bash -c "cd '$project' && export OKF_BUNDLE='$project/bundle' && kb findings open && kb resolutions firewall"
else
    echo "  skip  okn is not installed: make check and kb tests"
fi

echo "idempotence and update"
"$root/bin/sysop-init" "$project" >"$tmp/again.log" 2>&1
check "second run creates nothing" grep -q ' 0 created, 0 refreshed' "$tmp/again.log"
check "second run leaves git clean" test -z "$(git -C "$project" status --porcelain)"
echo "local edit" >> "$project/AGENTS.md"
echo "local edit" >> "$project/bundle/index.md"
echo "local edit" >> "$project/bundle/documentation/index.md"
echo "local edit" >> "$project/bundle/documentation/install.md"
check "--update refuses uncommitted changes" bash -c "! '$root/bin/sysop-init' --update '$project' && grep -q 'local edit' '$project/AGENTS.md'"
printf '# local pages\nbundle/documentation/install.md  # adapted\n' > "$project/.sysop-keep"
echo "local edit" >> "$project/INIT.md"; chmod a-w "$project/INIT.md"
git -C "$project" add -A && git -C "$project" commit -q --no-verify -m "local edits"
if "$root/bin/sysop-init" --update "$project" >"$tmp/update.log" 2>&1; then ok "--update succeeds with a write-protected managed file"; else cat "$tmp/update.log"; fail "--update succeeds with a write-protected managed file"; fi
check "--update leaves write-protected managed files alone" grep -q 'local edit' "$project/INIT.md"
chmod u+w "$project/INIT.md"
check "--update restores managed files" bash -c "! grep -q 'local edit' '$project/AGENTS.md'"
check "--update backs up replaced files" bash -c "grep -q 'local edit' '$project'/.sysop-update/*/AGENTS.md"
check "--update keeps seeded bundle files" bash -c "grep -q 'local edit' '$project/bundle/index.md' && grep -q 'local edit' '$project/bundle/documentation/index.md'"
check "--update keeps files listed in .sysop-keep" grep -q 'local edit' "$project/bundle/documentation/install.md"
check "backups are ignored by git" bash -c "test -z \"\$(git -C '$project' status --porcelain -- .sysop-update)\""
git -C "$project" add -A && git -C "$project" commit -q --no-verify -m "update"

echo "sysop wrapper"
check "--version" bash -c "'$root/bin/sysop' --version | grep -q '^sysop '"
printf '#!/usr/bin/env bash\n# sysop: read-only\necho hi\n' > "$project/scripts/demo-scan"
printf '#!/usr/bin/env bash\necho change\n' > "$project/scripts/demo-fix"
printf '#!/usr/bin/env bash\necho undo\n' > "$project/scripts/demo-fix.undo"
list="$(OPENCODE_BIN=/bin/true SYSOP_PATH="$project" "$root/bin/sysop" --sudo --list 2>&1 || true)"
check "--sudo --list shows undo and read-only status" bash -c "grep -q 'demo-fix  \[undo: demo-fix.undo' <<<'$list' && grep -q 'demo-scan  \[read-only' <<<'$list'"
git -C "$project" add -A && git -C "$project" commit -q --no-verify -m "demo scripts"

echo "install and uninstall"
make -C "$root" install PREFIX="$tmp/prefix" >/dev/null
check "install puts kb and the OpenCode unit in place" test -x "$tmp/prefix/bin/kb" -a -f "$tmp/prefix/share/sysop/systemd/sysop-opencode.service"
check "installed payload: dirs 755 without setgid, files 644 (hook 755), no ACLs" bash -c "test -z \"\$(find '$tmp/prefix/share/sysop' \( -type d ! -perm 755 \) -o \( -type f ! -perm 644 ! -name pre-commit \))\" && ! getfacl -Rsp '$tmp/prefix/share/sysop' 2>/dev/null | grep -q ."
check "okn view unit is in place, loopback only" bash -c "grep -q -- '--host 127.0.0.1' '$tmp/prefix/share/sysop/systemd/sysop-okn-view.service'"
check "unit runs as sysop, loopback only, no new privileges" bash -c "grep -q '^User=sysop' '$tmp/prefix/share/sysop/systemd/sysop-opencode.service' && grep -q -- '--hostname 127.0.0.1' '$tmp/prefix/share/sysop/systemd/sysop-opencode.service' && grep -q '^NoNewPrivileges=yes' '$tmp/prefix/share/sysop/systemd/sysop-opencode.service'"
check "installed sysop-init finds its data" bash -c "'$tmp/prefix/bin/sysop-init' --update '$project' >/dev/null 2>&1"
check "installed sysop reports its version" bash -c "'$tmp/prefix/bin/sysop' --version | grep -q '^sysop [0-9]'"
make -C "$root" uninstall PREFIX="$tmp/prefix" >/dev/null
check "uninstall removes everything" test ! -e "$tmp/prefix/bin/sysop" -a ! -e "$tmp/prefix/bin/kb" -a ! -e "$tmp/prefix/share/sysop"

if (( failures )); then echo "$failures check(s) failed"; exit 1; fi
echo "all checks passed"
