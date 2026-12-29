// The shell part that finds a sysop project: `$dir` is the project's folder, from the working folder upwards, or empty.
export const FIND_PROJECT = `
dir=$(pwd -P) || exit 1
until [ -f "$dir/bundle/index.md" ] && [ -f "$dir/bundle/localhost.md" ] && [ -d "$dir/scripts" ]; do
	if [ "$dir" = / ]; then dir=; break; fi
	dir=$(dirname "$dir")
done`;
