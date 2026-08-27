#!/usr/bin/env bash
set -euo pipefail

TARGET="${1:-}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -z "$TARGET" ]; then
  echo "Usage: $0 /path/to/beltrip-git-worktree"
  exit 2
fi
TARGET="$(cd "$TARGET" && pwd)"
if [ ! -d "$TARGET/.git" ]; then
  echo "REFUSED: target is not a Git worktree with .git: $TARGET"
  exit 3
fi
if [ ! -f "$TARGET/AGENTS.md" ] || [ ! -d "$TARGET/client" ] || [ ! -d "$TARGET/server" ]; then
  echo "REFUSED: target does not look like the BELTRIP repository: $TARGET"
  exit 3
fi

BRANCH="$(git -C "$TARGET" branch --show-current)"
if [ "$BRANCH" != "deploy" ] && [ "${ALLOW_NON_DEPLOY_BRANCH:-0}" != "1" ]; then
  echo "REFUSED: current branch is '$BRANCH', expected 'deploy'."
  echo "Checkout deploy first, or set ALLOW_NON_DEPLOY_BRANCH=1 intentionally."
  exit 4
fi

if [ -n "$(git -C "$TARGET" status --porcelain)" ] && [ "${ALLOW_DIRTY_WORKTREE:-0}" != "1" ]; then
  echo "REFUSED: target worktree has uncommitted changes. Commit/stash them first."
  echo "Set ALLOW_DIRTY_WORKTREE=1 only if you intentionally want to overlay onto local changes."
  exit 5
fi

if command -v rsync >/dev/null 2>&1; then
  rsync -a "$HERE/payload/" "$TARGET/"
else
  (cd "$HERE/payload" && tar -cf - .) | (cd "$TARGET" && tar -xf -)
fi

while IFS= read -r rel; do
  case "$rel" in
    ''|'#'*) continue ;;
  esac
  case "$rel" in
    /*|*'..'*) echo "REFUSED unsafe delete path: $rel"; exit 6 ;;
  esac
  rm -rf -- "$TARGET/$rel"
done < "$HERE/RELEASE_DELETE_PATHS_2026-08-24.txt"

echo "Overlay applied to: $TARGET"
echo "Next: cd '$TARGET' && EVENT_DOCX_PATH=/absolute/path/to/source.docx ./scripts/pre-push-release-check.sh"
echo "Then review: git status --short && git diff --check && git diff"
