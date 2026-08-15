#!/usr/bin/env bash
# Restart the live dsh web GUI so a newly installed profile plugin is composed in.
# Delegates to systemd — a detached nohup re-exec races deepseek-harness.service,
# holds :3080, and trips StartLimitBurst (502 until reset-failed).
# Usage: restart-web.sh [delay-seconds]   (delay lets an in-flight reply flush)
set -euo pipefail

DELAY="${1:-0}"
[ "$DELAY" -gt 0 ] 2>/dev/null && sleep "$DELAY"

UNIT=deepseek-harness.service
LOG=/var/lib/deepseek-harness/dsh-web-restart.log

if ! systemctl cat "$UNIT" >/dev/null 2>&1; then
  echo "$(date -Is) web FAILED: $UNIT is not installed" >>"$LOG"
  exit 1
fi

echo "$(date -Is) restarting via $UNIT" >>"$LOG"
systemctl reset-failed "$UNIT" || true
systemctl restart "$UNIT"

for _ in $(seq 1 120); do
  if systemctl is-active --quiet "$UNIT" && curl -fsS -o /dev/null http://127.0.0.1:3080/ 2>/dev/null; then
    echo "$(date -Is) web up on 3080 ($UNIT)" >>"$LOG"
    exit 0
  fi
  sleep 0.5
done
echo "$(date -Is) web FAILED to come up; journalctl -u $UNIT" >>"$LOG"
exit 1
