#!/usr/bin/env bash
# Type-check the Pi Roam plugin and run it in a real session worker on Pi Roam's
# test server. Not part of "make test": the first run downloads about 450 MB
# from npm into build/roam. It uses the installed Pi Roam's version and Node.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
version="$("${PI_ROAM_BIN:-pi-roam}" status | awk '$1 == "version" { print $2 }')"
node="$(ls -td "${XDG_DATA_HOME:-$HOME/.local/share}"/pi/install/node/*/bin/node | head -1)"
[[ -n $version && -x $node ]] || { echo 'tests/roam.sh: start Pi Roam first' >&2; exit 1; }
dev="$root/build/roam"
mkdir -p "$dev/home/bin"
cd "$dev"
echo '{"private":true,"type":"module"}' > package.json
[[ "$(cat installed 2>/dev/null)" == "$version" ]] || {
    npm install --ignore-scripts --no-audit --no-fund --no-save \
        "@earendil-works/pi-roam@$version" typescript @types/node@24 @types/react >/dev/null
    echo "$version" > installed
}
printf '#!/bin/sh\necho test\n' > home/bin/pi
chmod +x home/bin/pi
HOME="$dev/home" XDG_CONFIG_HOME='' PI_CODING_AGENT_DIR='' PI_BIN="$dev/home/bin/pi" \
    "$root/bin/sysop-agent-install" --no-pi-update >/dev/null
rm -rf plugin
cp -r home/.config/pi/plugins/sysop-roam plugin
cp "$root"/tests/roam-*.test.ts "$root/tests/roam-sudo.ts" .
cat > tsconfig.json <<'JSON'
{ "extends": "@earendil-works/pi-roam/tsconfig.plugin.json", "include": ["plugin/*.ts", "plugin/*.tsx"],
  "files": ["node_modules/@earendil-works/pi-roam/src/api/v1/web/css.d.ts"] }
JSON
npx tsc -p .
tests=(roam-harness.test.ts)
for browser in "${CHROMIUM_BIN:-}" google-chrome chromium; do
    if browser="$(command -v -- "$browser")"; then
        export CHROMIUM_BIN="$browser" PI_ROAM_BROWSER_TESTS=1
        tests+=(roam-page.test.ts)
        break
    fi
done
[[ ${#tests[@]} == 2 ]] || echo 'skip  page test (no Chrome or Chromium; set CHROMIUM_BIN)'
PATH="$root/bin:$PATH" SYSOP_ROOT="$root" SYSOP_ROAM_PLUGIN="$dev/plugin" "$node" --disable-warning=ExperimentalWarning \
    --import @earendil-works/pi-roam/v1/testing/register --test --test-timeout=120000 "${tests[@]}"
