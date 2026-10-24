#!/usr/bin/env bash
# Publishes the GitHub releases v0.3, v0.4 and v0.5 (tags already created locally; see AGENT.md).
# Run it yourself from the project folder: auto mode blocks agents from pushing tags or releasing.
# Each release ships the one-file download as it was committed at that tag. Oldest first, so v0.5
# ends up "Latest". Safe to re-run: tags/releases that already exist are skipped.
set -euo pipefail
cd "$(dirname "$0")/.."

declare -A COMMIT=([v0.3]=33554e5 [v0.4]=d0f842c [v0.5]=4440018)
declare -A NOTES=(
  [v0.3]="Bigger racks and a job per rack (contracts, crypto mining, own hosting, bot farm, DDoS Shield, Science Grid, AI Training, HFT Trading), client types with partial service, DDoS attacks and Firewalls, and a detailed art redo."
  [v0.4]="Quality of life (fill rack, repair all, two-step sell), history charts and PUE in Stats, and 16 achievements."
  [v0.5]="Server builds (CPU, memory, GPU/ASIC, PSU per rack), the Founder Skill Tree, rebirth animations, and slower pacing (\$1M in about 3 hours for a first company)."
)
DL='Download **ServerFarmTycoon.zip**, unzip, and double-click ServerFarmTycoon.html. Works offline in Chrome, Edge, Firefox or Safari.'
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

for v in v0.3 v0.4 v0.5; do
  c="${COMMIT[$v]}"
  git rev-parse -q --verify "refs/tags/$v" >/dev/null || git tag -a "$v" "$c" -m "Server Farm Tycoon $v"
  git push origin "$v" 2>/dev/null || true
  if gh release view "$v" >/dev/null 2>&1; then echo "$v already released, skipping"; continue; fi
  mkdir -p "$TMP/$v"
  git show "$c:ServerFarmTycoon.html" > "$TMP/$v/ServerFarmTycoon.html"
  git show "$c:ServerFarmTycoon.zip" > "$TMP/$v/ServerFarmTycoon.zip"
  latest=(); [ "$v" = v0.5 ] && latest=(--latest)
  gh release create "$v" "$TMP/$v/ServerFarmTycoon.html" "$TMP/$v/ServerFarmTycoon.zip" --title "Server Farm Tycoon $v" "${latest[@]}" --notes "${NOTES[$v]}

$DL"
done
gh release list
