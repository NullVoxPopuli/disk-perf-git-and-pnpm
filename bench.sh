#!/usr/bin/env bash
# Usage: ./bench.sh [runs]
set -e
TIMEFORMAT=%1R

if [ -n "$(git status --porcelain)" ]; then
  echo "Commit or stash your changes first: git clean deletes untracked files." >&2
  exit 1
fi

# Fill the store so the timed installs do not hit the network.
( git clean -Xfd; git clean -fd ) > /dev/null
pnpm install > /dev/null

# fd 3 keeps command errors visible while $( ) captures only the time.
exec 3>&2
for i in $(seq "${1:-1}"); do
  clean=$( { time { git clean -Xfd; git clean -fd; } > /dev/null 2>&3; } 2>&1 )
  install=$( { time pnpm install > /dev/null 2>&3; } 2>&1 )
  echo "Clean (s): $clean  Install (s): $install"
done
