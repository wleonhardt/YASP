#!/usr/bin/env bash
# Keep the tool's status even if tee succeeds. The workflow controls advisory policy.
set -euo pipefail
title=$1
shift
: "${GITHUB_STEP_SUMMARY:?Missing GitHub step summary}"
capture=$(mktemp)
trap 'rm -f "$capture"' EXIT
printf '## %s (advisory)\n\n' "$title" >> "$GITHUB_STEP_SUMMARY"

set +e
"$@" 2>&1 | tee "$capture"
status=("${PIPESTATUS[@]}")
set -e

if (( status[1] != 0 )); then
    printf 'Output capture failed (tee %d, check %d). See the step log.\n' \
        "${status[1]}" "${status[0]}" >> "$GITHUB_STEP_SUMMARY"
    exit "$(( status[0] != 0 ? status[0] : status[1] ))"
fi

{
    printf '```\n'
    tail -c 60000 "$capture"
    printf '\n```\n\n'
    if (( status[0] != 0 )); then
        printf 'Check returned %d. Review the log for findings or an execution error.\n' "${status[0]}"
    else
        printf '_Clean._\n'
    fi
} >> "$GITHUB_STEP_SUMMARY"
exit "${status[0]}"
