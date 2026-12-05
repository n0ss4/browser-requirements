#!/usr/bin/env bash
# Runs inside the composite action (action.yml). Inputs arrive as environment variables, never
# interpolated into the script, so they cannot inject shell code. Contract: contracts/github-action.md.
set -uo pipefail

MARKER='<!-- browser-requirements:comparison -->'
CLI=(node "$ACTION_PATH/dist/bin/cli.js")
OUT="${RUNNER_TEMP:-/tmp}/browser-requirements"
mkdir -p "$OUT"
read -r -a PATHS <<< "$INPUT_PATHS"

analyze() { # analyze <dir> <output.json>
  (
    cd "$1" || exit 1
    if [ -n "$INPUT_BUILD_COMMAND" ]; then bash -c "$INPUT_BUILD_COMMAND" || exit 1; fi
    "${CLI[@]}" analyze "${PATHS[@]}" --kind "$INPUT_KIND" --format json --output "$2"
  )
}

run_check() {
  if [ -z "$INPUT_TARGETS" ]; then return 0; fi
  "${CLI[@]}" check "${PATHS[@]}" --kind "$INPUT_KIND" --targets "$INPUT_TARGETS"
}

if ! analyze "$PWD" "$OUT/head.json"; then
  echo "::error::browser-requirements could not analyse the head revision"
  exit 1
fi
echo "report=$OUT/head.json" >> "$GITHUB_OUTPUT"

if [ "$EVENT_NAME" != "pull_request" ] && [ "$EVENT_NAME" != "pull_request_target" ]; then
  echo "changed=false" >> "$GITHUB_OUTPUT"
  "${CLI[@]}" analyze "${PATHS[@]}" --kind "$INPUT_KIND" || true
  run_check
  exit $?
fi

PR=$(jq -r .pull_request.number "$GITHUB_EVENT_PATH")
BASE_SHA=$(jq -r .pull_request.base.sha "$GITHUB_EVENT_PATH")

find_comment() {
  gh api "repos/$REPO/issues/$PR/comments" --paginate \
    --jq ".[] | select(.body | startswith(\"$MARKER\")) | .id" 2>/dev/null | head -n 1
}

publish() { # publish <markdown file>; empty file deletes the previous comment
  if [ "$INPUT_COMMENT" != "true" ]; then return 0; fi
  local existing
  existing=$(find_comment)
  if [ -s "$1" ]; then
    if [ -n "$existing" ]; then
      gh api -X PATCH "repos/$REPO/issues/comments/$existing" -F "body=@$1" > /dev/null
    else
      gh api "repos/$REPO/issues/$PR/comments" -F "body=@$1" > /dev/null
    fi
  elif [ -n "$existing" ]; then
    gh api -X DELETE "repos/$REPO/issues/comments/$existing" > /dev/null
  fi || echo "::warning::could not update the pull request comment (fork without write permission?)"
}

BASE_DIR="$OUT/base"
rm -rf "$BASE_DIR"
git fetch --no-tags --depth=1 origin "$BASE_SHA" > /dev/null 2>&1 || true
if ! git worktree add --detach "$BASE_DIR" "$BASE_SHA" > /dev/null 2>&1 || ! analyze "$BASE_DIR" "$OUT/base.json"; then
  printf '%s\n### ⚠️ Browser requirements: comparison could not run\n\nThe base revision `%s` could not be analysed, so changes in minimum browser versions are unknown. See the workflow logs.\n' "$MARKER" "$BASE_SHA" > "$OUT/comment.md"
  publish "$OUT/comment.md"
  echo "::error::browser-requirements could not analyse the base revision $BASE_SHA"
  exit 1
fi
git worktree remove --force "$BASE_DIR" > /dev/null 2>&1 || true

"${CLI[@]}" compare "$OUT/base.json" "$OUT/head.json" --format json --output "$OUT/comparison.json" || exit 1
"${CLI[@]}" compare "$OUT/base.json" "$OUT/head.json" --format markdown --output "$OUT/comment.md" || exit 1
echo "comparison=$OUT/comparison.json" >> "$GITHUB_OUTPUT"
echo "changed=$(jq -r .changed "$OUT/comparison.json")" >> "$GITHUB_OUTPUT"
if [ -s "$OUT/comment.md" ]; then cat "$OUT/comment.md" >> "$GITHUB_STEP_SUMMARY"; fi

publish "$OUT/comment.md"
run_check
