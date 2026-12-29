#!/usr/bin/env bash
# Separate artifacts, isolated installs, and per-user Pi setup.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home"
mkdir -p "$HOME" "$tmp/pi tools"
unset SUDO_USER PI_CODING_AGENT_DIR
printf '#!/usr/bin/env bash\ncase $1 in --version) echo "pi test" ;; update) echo "$*" >> "$PI_UPDATES"; exit "${PI_UPDATE_STATUS:-0}" ;; *) exit 2 ;; esac\n' > "$tmp/pi tools/pi"
chmod +x "$tmp/pi tools/pi"
export PI_BIN="$tmp/pi tools/pi" PI_UPDATES="$tmp/updates"
make -s -C "$root" install-bundle install-agent PREFIX="$tmp/prefix" >/dev/null
test -r "$tmp/prefix/share/sysop/okf/scan.py"
test ! -e "$tmp/prefix/share/sysop/pi/sysop-delivery.ts"
test -r "$tmp/prefix/share/sysop-agent/pi/sysop-delivery.ts"
test ! -e "$HOME/.pi"
if PI_BIN="$tmp/missing" "$tmp/prefix/bin/sysop-agent-install" >"$tmp/error" 2>&1; then exit 1; fi
grep -q 'Pi not found' "$tmp/error"
test ! -e "$HOME/.pi"
if SUDO_USER=someone "$tmp/prefix/bin/sysop-agent-install" >"$tmp/error" 2>&1; then exit 1; fi
mkdir -p "$HOME/.pi/agent/extensions"
printf 'old extension\n' > "$tmp/old"
ln -s "$tmp/old" "$HOME/.pi/agent/extensions/sysop-delivery.ts"
"$tmp/prefix/bin/sysop-agent-install" >/dev/null
test "$(<"$tmp/old")" = 'old extension'
test ! -L "$HOME/.pi/agent/extensions/sysop-delivery.ts"
cmp "$HOME/.pi/agent/extensions/sysop-delivery.ts" "$root/share/sysop-agent/pi/sysop-delivery.ts"
printf 'stale\n' > "$HOME/.pi/agent/extensions/sysop-delivery.ts"
"$tmp/prefix/bin/sysop-agent-install" >/dev/null
cmp "$HOME/.pi/agent/extensions/sysop-delivery.ts" "$root/share/sysop-agent/pi/sysop-delivery.ts"
test "$(sort -u "$PI_UPDATES")" = 'update --self'
rm "$PI_UPDATES"
PI_UPDATE_STATUS=1 "$tmp/prefix/bin/sysop-agent-install" >/dev/null 2>"$tmp/error"
grep -q 'could not update Pi' "$tmp/error"
rm "$PI_UPDATES"
"$tmp/prefix/bin/sysop-agent-install" --no-pi-update >/dev/null
test ! -e "$PI_UPDATES"
PI_CODING_AGENT_DIR="$tmp/custom agent" "$tmp/prefix/bin/sysop-agent-install" >/dev/null
test -r "$tmp/custom agent/extensions/sysop-delivery.ts"
make -s -C "$root" uninstall-bundle PREFIX="$tmp/prefix" >/dev/null
test -x "$tmp/prefix/bin/sysop-agent-install"
test -r "$tmp/prefix/share/sysop-agent/pi/sysop-delivery.ts"
make -s -C "$root" uninstall-agent PREFIX="$tmp/prefix" >/dev/null
test -r "$HOME/.pi/agent/extensions/sysop-delivery.ts"

make -s -C "$root" dist >/dev/null
version="$(<"$root/share/sysop/VERSION")"
for distribution in bundle agent; do
    mkdir "$tmp/$distribution"
    tar -xzf "$root/dist/sysop-$distribution-$version.tar.gz" -C "$tmp/$distribution"
    archive="$tmp/$distribution/sysop-$distribution-$version"
    make -s -C "$archive" install PREFIX="$tmp/$distribution-prefix" >/dev/null
    if [[ $distribution == bundle ]]; then
        test -x "$tmp/bundle-prefix/bin/sysop-sudo"
        test ! -e "$archive/bin/sysop-agent-install"
        test ! -e "$archive/bin/sysop"
        test -z "$(find "$archive" -name AGENTS.md -o -name INIT.md -o -name pi -o -name agents)"
        "$tmp/bundle-prefix/bin/sysop-init" --no-git --no-register "$tmp/archive-project" >/dev/null
        env -u OKF_SCANNER -u OKF_VALIDATOR OKF_BUNDLE="$tmp/archive-project/bundle" "$tmp/bundle-prefix/bin/kb" validate >/dev/null
    else
        test ! -e "$archive/bin/sysop-sudo"
        test ! -e "$archive/share/sysop"
        test -x "$archive/bin/sysop" -a -r "$archive/share/sysop-agent/project/AGENTS.md"
        make -s -C "$archive" agent >/dev/null
        "$tmp/agent-prefix/bin/sysop-agent-install" >/dev/null
    fi
    make -s -C "$archive" uninstall PREFIX="$tmp/$distribution-prefix" >/dev/null
done
if command -v dpkg-deb >/dev/null; then
    make -s -C "$root" deb >/dev/null
    for distribution in bundle agent; do
        deb="$root/dist/sysop-${distribution}_${version}_all.deb"
        test "$(dpkg-deb -f "$deb" Package)" = "sysop-$distribution"
        dpkg-deb -x "$deb" "$tmp/deb-$distribution"
    done
    test -r "$tmp/deb-bundle/usr/share/sysop/okf/validate.py"
    # Both are installed together on the workstation: no file in both.
    test -z "$( (cd "$tmp/deb-bundle"; find . -type f; cd "$tmp/deb-agent"; find . -type f) | sort | uniq -d)"
    test ! -e "$tmp/deb-bundle/usr/bin/sysop"
    test ! -e "$tmp/deb-agent/usr/bin/sysop-sudo"
    test -r "$tmp/deb-agent/usr/share/sysop-agent/pi/sysop-delivery.ts"
fi
echo '  ok    separate bundle/agent archives, Debian packages, installs and Pi updates'
