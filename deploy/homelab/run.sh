#!/usr/bin/env bash
# Runs Job Hunter on a home server.
#   run.sh nightly   full run (systemd timer, once a night)
#   run.sh poll      checks the private ntfy topic for the dashboard's Run now button
#   run.sh now       full run right away (by hand)
# Needs: docker compose, nvidia-smi (for the GPU heat guard), .env and cv/base-cv.json next to compose.yml.
set -uo pipefail
cd "$(dirname "$(readlink -f "$0")")"
DIR="${JOB_HUNTER_DIR:-$PWD}"; cd "$DIR"
MODE="${1:-nightly}"
LOG="$DIR/logs/run.log"; mkdir -p "$DIR/logs"
GPU_MAX="${GPU_MAX_C:-80}"; GPU_OK="${GPU_RESUME_C:-70}"
say() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }
envval() { grep -E "^$1=" .env 2>/dev/null | head -1 | cut -d= -f2-; }
dc() { docker compose --profile run "$@"; }
job() { dc run --rm -T job "$@"; }

# Poll mode: only go on when a "run" message arrived on the private topic since last time.
if [ "$MODE" = poll ]; then
  url="$(envval RUN_NOW_NTFY_URL)"; [ -n "$url" ] || exit 0
  state="$DIR/logs/ntfy-since"; since="$(cat "$state" 2>/dev/null || echo 10m)"
  out="$(curl -fsS --max-time 20 "$url/json?poll=1&since=$since")" || exit 0
  last="$(printf '%s\n' "$out" | grep -o '"id":"[^"]*"' | tail -1 | cut -d'"' -f4)"
  [ -n "$last" ] && echo "$last" > "$state"
  printf '%s\n' "$out" | grep -q '"message":"run"' || exit 0
fi

exec 9>"$DIR/logs/run.lock"
flock -n 9 || { say "another run is going, skipping ($MODE)"; exit 0; }

# GPU heat guard: pause the AI while the GPU is too hot, resume when it cooled down.
guard() {
  local paused=0 t
  while sleep 15; do
    t="$(nvidia-smi --query-gpu=temperature.gpu --format=csv,noheader,nounits 2>/dev/null | head -1)"
    [ -n "$t" ] || continue
    if [ "$paused" = 0 ] && [ "$t" -ge "$GPU_MAX" ]; then docker pause jobhunter_ollama >/dev/null && paused=1 && say "GPU ${t}°C – AI paused"; fi
    if [ "$paused" = 1 ] && [ "$t" -le "$GPU_OK" ]; then docker unpause jobhunter_ollama >/dev/null && paused=0 && say "GPU ${t}°C – AI resumed"; fi
  done
}

# Problems go to ntfy and/or Telegram, whichever is set up in .env.
alert() {
  local token chat ntfy; token="$(envval TELEGRAM_BOT_TOKEN)"; chat="$(envval TELEGRAM_CHAT_ID)"; ntfy="$(envval NTFY_URL)"
  [ -n "$token" ] && [ -n "$chat" ] && curl -fsS --max-time 20 "https://api.telegram.org/bot$token/sendMessage" \
    --data-urlencode "chat_id=$chat" --data-urlencode "text=$1" >/dev/null
  [ -n "$ntfy" ] && curl -fsS --max-time 20 -H "Title: Job Hunter problem" -H "Priority: 4" -d "$1" "$ntfy" >/dev/null
  return 0
}

docker compose up -d ollama db >/dev/null 2>&1
dc build -q job web >>"$LOG" 2>&1 || { say "build failed"; alert "⚠️ Job Hunter (homelab): the build failed. See logs/run.log."; exit 1; }
# New code: the dashboard and API restart only if their image changed.
[ "$MODE" = nightly ] && docker compose up -d api web >>"$LOG" 2>&1
job sh -c 'npm run db:upgrade >/dev/null && npx prisma db push --skip-generate >/dev/null' >>"$LOG" 2>&1 \
  || { say "database check failed"; alert "⚠️ Job Hunter (homelab): could not reach the database."; exit 1; }

case "$MODE" in
  nightly|now) id="$(job node dist/pipeline/run-requests.js claim --nightly 2>>"$LOG")" ;;
  poll) id="$(job node dist/pipeline/run-requests.js claim 2>>"$LOG")" ;;
  *) echo "usage: run.sh nightly|poll|now"; exit 2 ;;
esac
[ -n "${id:-}" ] || { say "nothing to run ($MODE)"; exit 0; }

say "run $id started ($MODE)"
guard & G=$!
trap 'kill $G 2>/dev/null; docker unpause jobhunter_ollama >/dev/null 2>&1' EXIT
if job node dist/pipeline/run.js "--only=${STEPS:-collect,score,tailor,leads,events}" >>"$LOG" 2>&1; then
  ok=ok; say "run $id finished"
else
  ok=failed; say "run $id FAILED"
  alert "⚠️ Job Hunter (homelab) run failed. See logs/run.log on the homelab."
fi
job node dist/pipeline/run-requests.js finish "$id" "$ok" >>"$LOG" 2>&1
[ -n "${KUMA_PUSH_URL:-$(envval KUMA_PUSH_URL)}" ] && curl -fsS --max-time 15 "${KUMA_PUSH_URL:-$(envval KUMA_PUSH_URL)}?status=$([ $ok = ok ] && echo up || echo down)&msg=run%20$ok" >/dev/null || true
[ "$ok" = ok ]
