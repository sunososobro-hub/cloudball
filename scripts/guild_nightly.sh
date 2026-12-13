#!/usr/bin/env bash
# One nightly 公會賽 (#1060): run by the `guild-night` job of .github/workflows/ci.yml (cron, 19:40 Asia/Taipei) on a checkout of dev.
# No model call, no paid API (rule 17): our own GET /api/guilds/export, the engine, 2-3 free drand relays.
#
#   1. fetch the export (league/tools/guild_nightly.mjs fetch), pick date / season / night / kickoff round (`when`; SKIP when dev already has the night)
#   2. write the lock alone (guild_night.mjs --round, no game played) and push it on branch fix/1060-s<UTC yyyymmddHHMM>: public before kickoff
#   3. sleep to kickoff, fetch the beacon of that round (beacon.mjs), play the night (--round --beacon; refuses a lock that changed)
#   3b. 預測 hits of the day before (league/tools/pred_hits.mjs, #1208), committed with the night
#   4. write .deploy-stamp (#817: Cloudflare builds dev only when it changes), push, open the PR into dev, auto-merge on
# No beacon after BEACON_TRIES: the PR carries the lock alone (the page says 延播) and the next night plays the same night number.
#
# GH_TOKEN must be the owner's token (secret NIGHT_TOKEN): a PR from GITHUB_TOKEN starts no `test` run and fails `gate` (author not the owner).
# Hand run on a dev checkout: GH_TOKEN=<token> bash scripts/guild_nightly.sh ; DRY=1 = everything but push / PR (no token needed).
set -euo pipefail
R=${GITHUB_REPOSITORY:-sunososobro-hub/cloudball}
SITE=${SITE:-https://dev.cloudball-3uy.pages.dev}
BEACON_TRIES=${BEACON_TRIES:-10}
BEACON_GAP_SEC=30
DRY=${DRY:-0}
EXP=$(mktemp)
DEV=$(git rev-parse HEAD)
git config user.name sunososobro-hub
git config user.email 243713070+sunososobro-hub@users.noreply.github.com

node league/tools/guild_nightly.mjs fetch --base "$SITE" --out "$EXP"
eval "$(node league/tools/guild_nightly.mjs when)"
if [ "${SKIP:-0}" = 1 ]; then echo "guild night $DATE is already on dev"; exit 0; fi
TITLE="guild night $DATE (season $SEASON night $NIGHT)"
if [ "$DRY" != 1 ] && gh api "repos/$R/pulls?state=open&base=dev&per_page=100" --jq '.[].title' | grep -qxF "$TITLE"; then echo "open PR already: $TITLE"; exit 0; fi

# 預測 recompute (#1208): replay yesterday's (UTC+8) locked picks on this checkout's engine -> league/site/preds/hits-<date>.json.
# A lock made on another engine commit is void, never replayed here. A failure here never stops the night.
git fetch -q --unshallow origin 2>/dev/null || true
ENG=$(git log -1 --format=%H -- engine)
PDATE=$(date -u -d "$DATE -1 day" +%F)
node league/tools/pred_hits.mjs --export "$EXP" --date "$PDATE" --commit "$ENG" --write || echo "preds: hits-$PDATE not written"

B="fix/1060-s$(date -u +%Y%m%d%H%M)"
ARGS=(--export "$EXP" --date "$DATE" --season "$SEASON" --night "$NIGHT" --commit "$DEV" --round "$ROUND" --plan --write)
push() { if [ "$DRY" = 1 ]; then echo "DRY: would push $B"; else git push origin "HEAD:refs/heads/$B"; fi; }

git checkout -q -B "$B"
node league/tools/guild_night.mjs "${ARGS[@]}"
git add league/site/guilds
git commit -q -m "guild night $DATE: lock, kickoff round $ROUND (#1060)"
push

WAIT=$(( KICKOFF - $(date +%s) + 5 ))
if [ "$WAIT" -gt 0 ]; then echo "kickoff in ${WAIT}s"; sleep "$WAIT"; fi
BEACON=""
for _ in $(seq 1 "$BEACON_TRIES"); do
  if BEACON=$(node league/tools/beacon.mjs --round "$ROUND"); then break; fi
  BEACON=""; sleep "$BEACON_GAP_SEC"
done
if [ -n "$BEACON" ]; then
  node league/tools/guild_night.mjs "${ARGS[@]}" --beacon "$BEACON"
  STATE="played"
else
  STATE="延播 (no beacon for round $ROUND)"
fi
echo "$(date -u +%Y-%m-%dT%H:%MZ) $DEV" > .deploy-stamp
git add league/site/guilds .deploy-stamp
git add league/site/preds 2>/dev/null || true
git commit -q -m "guild night $DATE: $STATE, deploy stamp (#1060)"
push
if [ "$DRY" = 1 ]; then git show --stat --format=%s HEAD~1 HEAD; exit 0; fi

BODY="公會賽 $DATE 自動跑完（$STATE），合併後 dev 會重新部署，不用你做事。
Nightly guild run: export of $SITE, engine $DEV, kickoff round $ROUND, season $SEASON night $NIGHT; files under league/site/guilds/ + .deploy-stamp.
Refs #817
cb-usage: window=guild-night model=none minutes=0"
PR=$(gh api -X POST "repos/$R/pulls" -f base=dev -f head="$B" -f title="$TITLE" -f body="$BODY" --jq .number)
gh pr merge "$PR" --auto --merge -R "$R"
echo "PR #$PR: $TITLE"
