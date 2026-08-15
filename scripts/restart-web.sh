#!/usr/bin/env bash
# Restart the live dsh web GUI on 3080 with the same argv/env, so a newly
# installed profile plugin (e.g. @zhenhuanglab/dsh-sync) is composed in.
# Usage: restart-web.sh [delay-seconds]   (delay lets an in-flight reply flush)
set -euo pipefail

DELAY="${1:-0}"
[ "$DELAY" -gt 0 ] 2>/dev/null && sleep "$DELAY"

export DSH_HOME=/var/lib/deepseek-harness
export DSH_PERMISSION_MODE=danger-full-access
export DSH_TELEMETRY_DISABLED=1
export NODE_ENV=production
export PATH=/opt/deepseek-harness/node_modules/.bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin

LOG=/var/lib/deepseek-harness/dsh-web-restart.log
PIDFILE=/tmp/dsh-web.pid

OLD="$(pgrep -f '^node /opt/deepseek-harness/node_modules/.bin/dsh --profile web' | head -1 || true)"
if [ -n "$OLD" ]; then
  echo "$(date -Is) restarting: killing $OLD" >>"$LOG"
  kill "$OLD" || true
  for _ in $(seq 1 50); do
    kill -0 "$OLD" 2>/dev/null || break
    sleep 0.2
  done
fi

nohup setsid dsh --profile web --patch /etc/deepseek-harness/policy.cordis.yml \
  --host 127.0.0.1 --port 3080 --trusted-host jupiter-oracle.tailbb3e63.ts.net \
  >>"$LOG" 2>&1 &
NEW=$!
echo "$NEW" >"$PIDFILE"

for _ in $(seq 1 120); do
  if curl -fsS -o /dev/null http://127.0.0.1:3080/ 2>/dev/null; then
    echo "$(date -Is) web up on 3080 (pid $NEW)" >>"$LOG"
    exit 0
  fi
  sleep 0.5
done
echo "$(date -Is) web FAILED to come up; see $LOG" >>"$LOG"
exit 1
