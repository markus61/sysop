#!/usr/bin/env bash
# fake-host.sh DIR HOSTNAME: a Debian host without sysop for tests/fake-ssh.
set -euo pipefail
mkdir -p "$1"/{home,bin,root}
printf '#!/bin/sh\nif [ "$1" = -n ]; then echo %s.example.net; else exec /usr/bin/uname "$@"; fi\n' "$2" > "$1/bin/uname"
cat > "$1/bin/sudo" <<'S'
#!/bin/sh
echo "$*" >> "$FAKE_HOST/sudo-calls"; exec "$@"
S
cat > "$1/bin/apt-get" <<'S'
#!/bin/sh
for deb; do :; done
dpkg-deb -x "$deb" "$FAKE_HOST/root" && dpkg-deb -f "$deb" Version > "$FAKE_HOST/version"
S
cat > "$1/bin/dpkg-query" <<'S'
#!/bin/sh
for name; do :; done
[ "$name" = sysop-bundle ] && [ -f "$FAKE_HOST/version" ] || exit 1
printf %s "$(cat "$FAKE_HOST/version")"
S
# The tools' "#!/usr/bin/python3" and /usr/bin/kb are the real ones.
printf '#!/bin/sh\nexec "$FAKE_HOST/root/usr/bin/kb" "$@"\n' > "$1/bin/kb"
chmod 755 "$1"/bin/*
