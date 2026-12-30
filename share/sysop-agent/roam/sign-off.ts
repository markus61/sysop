// How a person's sign-off gets into a page of the bundle, on its machine: one more `verified` entry in its frontmatter,
// by `human:<the account the machine is reached as>`. Everything else in the file stays as it was written.
import { FIND_PROJECT } from "./project-probe.ts";

/** The Python function that reads a time from frontmatter; None for what is none. A time without an offset is UTC. */
const MOMENT = `def moment(value):
    try:
        at = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)
`;

/**
 * Prints who signed page `$1` of the bundle in `$dir` off since its last change, as a JSON list of names on one line:
 * kb tells only that a person did. Empty where that can't be read.
 */
export const REVIEWERS = `python3 - "$dir/bundle" "$1" <<'PYTHON' 2>/dev/null || echo '[]'
import json, os, sys
from datetime import datetime, timezone
import yaml

${MOMENT}
root = os.path.realpath(sys.argv[1])
file = os.path.realpath(os.path.join(root, sys.argv[2]))
if not file.startswith(root + os.sep):
    sys.exit(1)
with open(file, encoding="utf-8-sig") as page:
    lines = page.read().splitlines()
meta = yaml.safe_load("\\n".join(lines[1:lines.index("---", 1)]))
generated = meta.get("generated")
changed = moment((generated.get("at") if isinstance(generated, dict) else None) or meta.get("timestamp"))
events = meta.get("verified") or []
names = []
for event in events if isinstance(events, list) else [events]:
    if not isinstance(event, dict):
        continue
    by, at = str(event.get("by")), moment(event.get("at"))
    name = by[len("human:"):]
    if by.startswith("human:") and name and name not in names and at and (changed is None or at >= changed):
        names.append(name)
print(json.dumps(names))
PYTHON`;

/**
 * Signs page `$1` below the bundle around the working folder, if its text still has the SHA-256 `$2` (without a byte
 * order mark). Prints a `SignedOff`; writes only for `signed`. Exit 3: no project. The file is written in place, so its
 * owner, mode and ACLs stay.
 */
export const SIGN_OFF = `${FIND_PROJECT}
[ -n "$dir" ] || exit 3
user=$(id -un) || exit 1
exec python3 - "$dir/bundle" "$1" "$2" "$user" <<'PYTHON'
import hashlib, json, os, sys
from datetime import datetime, timezone
import yaml

root, path, seen, user = sys.argv[1:]
root = os.path.realpath(root)
file = os.path.realpath(os.path.join(root, path))
if not file.startswith(root + os.sep) or not file.endswith(".md"):
    sys.exit("not a page of the bundle: " + path)

def answer(kind):
    print(kind)
    sys.exit(0)

${MOMENT}
def signed(front, entry):
    """The frontmatter with the entry added; None where it is written in a way this doesn't know."""
    top = yaml.compose(front, yaml.SafeLoader)
    if not isinstance(top, yaml.MappingNode) or top.flow_style:
        return None
    nl = "\\r\\n" if "\\r\\n" in front else "\\n"
    found = [(key, value) for key, value in top.value if key.value == "verified"]
    if not found:
        return front + "verified:" + nl + "  - " + entry + nl
    key, value = found[0]
    start, end = value.start_mark.index, value.end_mark.index
    old = front[start:end]
    if isinstance(value, yaml.ScalarNode) and value.tag.endswith(":null"):
        return front[:key.end_mark.index] + ": [" + entry + "]" + front[end:]
    if isinstance(value, yaml.ScalarNode):
        return None
    if value.flow_style:
        if isinstance(value, yaml.MappingNode):
            new = "[" + old + ", " + entry + "]"
        else:
            items = old[:-1].rstrip()
            new = items + ("" if items.endswith(("[", ",")) else ",") + ("" if items.endswith("[") else " ") + entry + "]"
        return front[:start] + new + front[end:]
    # A block: its end is the next key's start, so the entry goes after its last line.
    kept = old.rstrip()
    if isinstance(value, yaml.MappingNode):
        kept = "- " + kept.replace("\\n", "\\n  ")
    return front[:start] + kept + nl + " " * value.start_mark.column + "- " + entry + old[len(old.rstrip()):] + front[end:]

with open(file, "r+b") as page:
    data = page.read()
    mark = b"\\xef\\xbb\\xbf" if data.startswith(b"\\xef\\xbb\\xbf") else b""
    data = data[len(mark):]
    if hashlib.sha256(data).hexdigest() != seen:
        answer("changed")
    lines = data.decode("utf-8").splitlines(keepends=True)
    ends = [i for i, line in enumerate(lines) if line.rstrip("\\r\\n") == "---"]
    if len(ends) < 2 or ends[0] != 0:
        answer("unsupported")
    front, rest = "".join(lines[1:ends[1]]), "".join(lines[ends[1]:])
    try:
        meta = yaml.safe_load(front)
        if not isinstance(meta, dict) or not meta.get("type"):
            answer("unsupported")
        now = datetime.now(timezone.utc)
        generated = meta.get("generated")
        changed = moment((generated.get("at") if isinstance(generated, dict) else None) or meta.get("timestamp"))
        # kb counts no sign-off that is older than the page's last change.
        if changed is not None and changed > now:
            answer("future")
        by, at = "human:" + user, now.strftime("%Y-%m-%dT%H:%M:%S.%fZ")
        new = signed(front, "{ by: %s, at: %s }" % (json.dumps(by), json.dumps(at)))
        before = meta.get("verified") or []
        before = before if isinstance(before, list) else [before]
        # Nothing but the entry may differ in what the file says.
        if new is None or yaml.safe_load(new) != {**meta, "verified": [*before, {"by": by, "at": at}]}:
            answer("unsupported")
    except yaml.YAMLError:
        answer("unsupported")
    page.seek(0)
    page.write(mark + (lines[0] + new + rest).encode("utf-8"))
    page.truncate()
answer("signed")
PYTHON`;
