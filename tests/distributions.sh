#!/usr/bin/env bash
# Separate artifacts, isolated installs, and per-user Pi setup.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home"
mkdir -p "$HOME" "$tmp/pi tools"
unset SUDO_USER PI_CODING_AGENT_DIR XDG_CONFIG_HOME
printf '#!/usr/bin/env bash\ncase $1 in --version) echo "pi test" ;; update) echo "$*" >> "$PI_UPDATES"; exit "${PI_UPDATE_STATUS:-0}" ;; *) exit 2 ;; esac\n' > "$tmp/pi tools/pi"
printf '#!/bin/sh\necho "${ROAM_VERSION:-1.12.0}"\n' > "$tmp/pi tools/pi-roam"
chmod +x "$tmp/pi tools/"*
export PI_BIN="$tmp/pi tools/pi" PI_ROAM_BIN="$tmp/pi tools/pi-roam" PI_UPDATES="$tmp/updates"

# The agent needs Pi Roam: on the PATH, or in the home of some user. Without
# it nothing is installed. The bundle never asks.
mkdir -p "$tmp/no-roam" "$tmp/user/.local/bin"
printf '#!/bin/sh\necho "someone:x:1000:1000::$FAKE_USER_HOME:/bin/sh"\n' > "$tmp/no-roam/getent"
chmod +x "$tmp/no-roam/getent"
without_roam() { env PATH="$tmp/no-roam:$PATH" PI_ROAM_BIN=no-such-roam FAKE_USER_HOME="$tmp/user" "$@"; }
if without_roam make -s -C "$root" install-agent PREFIX="$tmp/refused" >"$tmp/error" 2>&1; then exit 1; fi
grep -q 'sysop-agent needs Pi Roam' "$tmp/error"
test ! -e "$tmp/refused"
without_roam make -s -C "$root" install-bundle PREFIX="$tmp/refused" >/dev/null
without_roam sh "$root/packaging/preinst-agent" abort-upgrade
cp "$tmp/pi tools/pi-roam" "$tmp/user/.local/bin/"
without_roam sh "$root/packaging/preinst-agent" install

make -s -C "$root" install-bundle install-agent PREFIX="$tmp/prefix" >/dev/null
test -r "$tmp/prefix/share/sysop-package/okf/scan.py"
test ! -e "$tmp/prefix/share/sysop-agent/pi"
installer="$tmp/prefix/bin/sysop-agent-install"
refused() { if "$@" >"$tmp/error" 2>&1; then exit 1; fi; test ! -e "$HOME/.config"; }
refused env PI_ROAM_BIN="$tmp/missing" "$installer"
grep -q 'Pi Roam not found' "$tmp/error"
refused env ROAM_VERSION=1.9.3 "$installer"
grep -q 'needs 1.12.0 or later' "$tmp/error"
refused env ROAM_VERSION=unknown "$installer"
refused env SUDO_USER=someone "$installer"
test ! -e "$PI_UPDATES"

# The plugin has the package's instructions, is replaced as a whole, and
# nothing else in the plugin folder changes.
plugins="$HOME/.config/pi/plugins"
mkdir -p "$plugins/other" "$plugins/sysop-roam"; touch "$plugins/sysop-roam/stale.ts"
"$installer" | grep 'pi-roam apply' >/dev/null
test "$(ls -A "$plugins" | tr '\n' ' ')" = 'other sysop-roam '
test -z "$(find "$HOME/.config/pi" -maxdepth 1 -name '.sysop-roam*')"
test ! -e "$plugins/sysop-roam/stale.ts" -a -r "$plugins/sysop-roam/worker.ts"
for file in plugin.json package.json; do
    test "$(jq -r .version "$plugins/sysop-roam/$file")" = "$(<"$root/share/sysop/VERSION")"
done
ROAM_VERSION=1.13.0 "$installer" --no-pi-update | grep 'up to date' >/dev/null
if command -v node >/dev/null && node -e 'if (!process.features.typescript) process.exit(1)'; then
    node --disable-warning=ExperimentalWarning "$root/tests/roam-delivery.mjs" "$plugins/sysop-roam"
fi

# The Pi CLI is optional and updated; its former extension is left alone.
test "$(<"$PI_UPDATES")" = 'update --self'
PI_BIN="$tmp/missing" "$installer" | grep 'only the "sysop" command needs it' >/dev/null
PI_UPDATE_STATUS=1 "$installer" >/dev/null 2>"$tmp/error"
grep -q 'could not update Pi' "$tmp/error"
mkdir -p "$HOME/.pi/agent/extensions"
echo old > "$HOME/.pi/agent/extensions/sysop-delivery.ts"
"$installer" --no-pi-update | grep 'sysop-delivery.ts is no longer updated' >/dev/null
test "$(<"$HOME/.pi/agent/extensions/sysop-delivery.ts")" = old
make -s -C "$root" uninstall-bundle PREFIX="$tmp/prefix" >/dev/null
test -x "$tmp/prefix/bin/sysop-agent-install"
test -r "$tmp/prefix/share/sysop-agent/roam/plugin.json"
make -s -C "$root" uninstall-agent PREFIX="$tmp/prefix" >/dev/null
test -r "$plugins/sysop-roam/plugin.json"

make -s -C "$root" dist >/dev/null
version="$(<"$root/share/sysop/VERSION")"
for distribution in bundle agent; do
    mkdir "$tmp/$distribution"
    tar -xzf "$root/dist/sysop-$distribution-$version.tar.gz" -C "$tmp/$distribution"
    archive="$tmp/$distribution/sysop-$distribution-$version"
    if [[ $distribution == agent ]]; then
        rm "$tmp/user/.local/bin/pi-roam"
        if without_roam make -s -C "$archive" install PREFIX="$tmp/refused" >/dev/null 2>&1; then exit 1; fi
        test ! -e "$tmp/refused/share/sysop-agent"
    fi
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
        test ! -e "$archive/share/sysop-package"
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
    test -r "$tmp/deb-bundle/usr/share/sysop-package/okf/validate.py"
    # Both are installed together on the workstation: no file in both.
    test -z "$( (cd "$tmp/deb-bundle"; find . -type f; cd "$tmp/deb-agent"; find . -type f) | sort | uniq -d)"
    test ! -e "$tmp/deb-bundle/usr/bin/sysop"
    test ! -e "$tmp/deb-agent/usr/bin/sysop-sudo"
    test ! -e "$tmp/deb-agent/usr/share/sysop-agent/pi"
    dpkg-deb --ctrl-tarfile "$root/dist/sysop-agent_${version}_all.deb" | tar -tf - | grep -x ./preinst >/dev/null
    if dpkg-deb --ctrl-tarfile "$root/dist/sysop-bundle_${version}_all.deb" | tar -tf - | grep -x ./preinst >/dev/null; then exit 1; fi
    test -r "$tmp/deb-agent/usr/share/sysop-agent/roam/plugin.json"
    test -z "$(find "$tmp/deb-bundle" -iname '*roam*')"
    # The agent package can set up other hosts with the matching version.
    cmp "$root/dist/sysop-bundle_${version}_all.deb" "$tmp/deb-agent/usr/share/sysop-agent/sysop-bundle_${version}_all.deb"
    python3 "$root/tests/sysop-remote.py" | sed 's/^/  ok    /'
fi
# A project survives install, uninstall and package removal, also at the
# default location and under other prefixes. Its git history does too.
snapshot() { (cd "$1" && find . -printf '%y %m %p %l\n' | sort; cd "$1" && find . -type f -print0 | sort -z | xargs -0 sha256sum); }
new_project() { "$root/bin/sysop-init" "$1" >/dev/null 2>&1; test -d "$1/.git"; }
export GIT_CONFIG_GLOBAL=/dev/null PATH="$root/bin:$PATH"
new_project "$tmp/other/share/sysop"
snapshot "$tmp/other/share/sysop" > "$tmp/before"
make -s -C "$root" install-bundle install-agent PREFIX="$tmp/other" >/dev/null
make -s -C "$root" uninstall-agent uninstall-bundle PREFIX="$tmp/other" >/dev/null
for distribution in bundle agent; do
    make -s -C "$tmp/$distribution/sysop-$distribution-$version" install uninstall PREFIX="$tmp/other" >/dev/null
done
snapshot "$tmp/other/share/sysop" | cmp - "$tmp/before"
make -s -C "$root" install-bundle PREFIX="$tmp/other" >/dev/null
if "$tmp/other/bin/sysop-init" "$tmp/other/share/sysop-package/project" >/dev/null 2>"$tmp/error"; then exit 1; fi
grep -q 'belongs to the package' "$tmp/error"
if command -v dpkg >/dev/null; then
    system="$tmp/system"
    apt=(dpkg --root="$system" --log="$tmp/dpkg.log" --force-not-root --force-depends --force-script-chrootless)
    mkdir -p "$system/var/lib/dpkg/info" "$system/var/lib/dpkg/updates"
    touch "$system/var/lib/dpkg/status" "$system/var/lib/dpkg/available"
    for project in "$system/usr/local/share/sysop" "$system/usr/share/sysop"; do new_project "$project"; done
    state="$system/var/lib/sysop-state"
    mkdir -p "$state"
    echo ledger > "$state/applied.tsv"
    snapshot "$system/usr" > "$tmp/before"
    if without_roam "${apt[@]}" --install "$root/dist/sysop-agent_${version}_all.deb" >"$tmp/error" 2>&1; then exit 1; fi
    grep -q 'sysop-agent needs Pi Roam' "$tmp/error"
    test ! -e "$system/usr/share/sysop-agent"
    for action in --remove --purge; do
        "${apt[@]}" --install "$root/dist/sysop-bundle_${version}_all.deb" "$root/dist/sysop-agent_${version}_all.deb" >/dev/null 2>&1
        test -x "$system/usr/bin/sysop-sudo"
        "${apt[@]}" "$action" sysop-agent sysop-bundle >/dev/null 2>&1
        snapshot "$system/usr" | cmp - "$tmp/before"
        test "$(<"$state/applied.tsv")" = ledger
    done
    # Commits still work without the package.
    mkdir "$tmp/tools"
    for tool in bash dirname git; do ln -s "$(command -v "$tool")" "$tmp/tools/$tool"; done
    project="$system/usr/local/share/sysop"
    echo note >> "$project/bundle/log.md"
    PATH="$tmp/tools" git -C "$project" commit -qam 'after removal' 2>"$tmp/error"
    grep -q 'kb is not installed' "$tmp/error"
    test -z "$(git -C "$project" status --porcelain)"
    echo '  ok    removing the packages leaves projects, git history and state untouched'
fi
echo '  ok    separate bundle/agent archives, Debian packages, installs and Pi updates'
