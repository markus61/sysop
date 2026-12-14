#!/usr/bin/env bash
# Scanner integration and filesystem boundary regression tests.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
export OKF_SCANNER="${OKF_SCANNER:-$HOME/.agents/skills/okf-consume/scripts/scan.py}"
export OKF_VALIDATOR="${OKF_VALIDATOR:-$HOME/.agents/skills/okf-generate/scripts/validate.py}"
export PATH="$root/bin:$PATH"
export SYSOP_PATH="$tmp/machine project"
unset OKF_BUNDLE
sysop-init --no-register --no-git "$SYSOP_PATH" >/dev/null
git init -q "$SYSOP_PATH"
bundle="$SYSOP_PATH/bundle"

reject() {
    local expected=$1
    shift
    if "$@" >"$tmp/reject.log" 2>&1; then
        echo "unexpected success: $*" >&2; exit 1
    fi
    grep -q "$expected" "$tmp/reject.log"
}

# Resolution of paths, including a single-component relative directory.
(cd "$tmp" && kb index) > "$tmp/index"
cmp "$bundle/index.md" "$tmp/index"
(cd "$SYSOP_PATH" && unset SYSOP_PATH && kb index) > "$tmp/index"
cmp "$bundle/index.md" "$tmp/index"
(cd "$SYSOP_PATH" && OKF_BUNDLE=bundle kb index) > "$tmp/index"
cmp "$bundle/index.md" "$tmp/index"
(cd "$SYSOP_PATH" && OKF_BUNDLE=bundle kb validate) >/dev/null
kb read /documentation/kb.md > "$tmp/read"
cmp "$bundle/documentation/kb.md" "$tmp/read"
printf 'outside secret\n' > "$tmp/outside.md"
ln -s "$tmp/outside.md" "$bundle/escape.md"
reject 'inside the bundle' kb read ../../outside.md
reject 'inside the bundle' kb read escape.md
reject 'registry keys' env OKF_BUNDLE=not-a-directory kb index
reject 'registry keys' env OKF_BUNDLE=not-a-directory PI_BIN=/bin/true sysop "test"
# sysop must normalize a relative directory before changing cwd.
(cd "$SYSOP_PATH" && OKF_BUNDLE=bundle sysop --sudo --list) >/dev/null

# Direct reads/checks work without either skill script.
OKF_SCANNER="$tmp/missing" kb index >/dev/null
OKF_SCANNER="$tmp/missing" kb check >/dev/null
reject 'OKF_SCANNER' env OKF_SCANNER="$tmp/missing" kb scan
reject 'OKF_VALIDATOR' env OKF_VALIDATOR="$tmp/missing" kb validate
for cmd in find explore sources json text; do
    reject 'retired' kb "$cmd" firewall
done
reject 'no token budget' kb resolutions firewall 600

# Use real YAML parsing: block tags, scalar tags, mixed case, and tags in bodies.
cat > "$bundle/findings/open.md" <<'EOF'
---
type: Finding
title: Open test
description: A live firewall finding.
tags:
  - finding
  - OPEN
  - high
---
Body only needle.
EOF
cat > "$bundle/findings/closed.md" <<'EOF'
---
type: Finding
title: Closed test
tags: [finding, resolved, high]
status: stable
---
A resolved firewall finding.
EOF
cat > "$bundle/findings/scalar.md" <<'EOF'
---
type: Finding
title: Scalar tags
tags: "open,high"
status: draft
---
EOF
cat > "$bundle/resolutions/firewall.md" <<'EOF'
---
type: Resolution
title: Firewall fix
tags: [root]
runs: 0
---
A literal search target.
EOF
kb findings open high > "$tmp/findings"
grep -q 'findings/open.md' "$tmp/findings"
! grep -q 'closed.md\|scalar.md' "$tmp/findings"
kb findings resolved > "$tmp/findings"
grep -q 'closed.md' "$tmp/findings"
kb scan --type Finding --current --json > "$tmp/scan"
jq -e '.concepts | length == 3' "$tmp/scan" >/dev/null
kb scan --grep 'body ONLY needle' --json | jq -e '.concepts | length == 1' >/dev/null
kb scan --deprecated --json | jq -e '.concepts | length >= 3' >/dev/null
kb resolutions 'literal search' > "$tmp/resolutions"
grep -q 'resolutions/firewall' "$tmp/resolutions"
! grep -q 'findings/open' "$tmp/resolutions"

# Scanner override is honored, including spaces in its executable path.
mkdir "$tmp/skill scripts"
cp "$OKF_SCANNER" "$tmp/skill scripts/scan.py"
OKF_SCANNER="$tmp/skill scripts/scan.py" kb scan --type Finding --json | jq -e '.concepts | length == 3' >/dev/null
mkdir -p "$bundle/users" "$bundle/agents"
printf 'USER CONTEXT\n' > "$bundle/users/$(id -un).md"
printf 'AGENT CONTEXT\n' > "$bundle/agents/test.md"
AI_AGENT=test kb context --full > "$tmp/context"
grep -q '^type: Machine' "$tmp/context"
grep -q 'USER CONTEXT' "$tmp/context"
grep -q 'AGENT CONTEXT' "$tmp/context"
AI_AGENT=../../outside kb context > "$tmp/context" 2> "$tmp/error"
grep -q 'invalid AI_AGENT' "$tmp/error"
! grep -q 'outside secret' "$tmp/context"
echo 'kb filesystem and scanner tests passed'
