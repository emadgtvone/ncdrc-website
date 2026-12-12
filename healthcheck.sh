#!/bin/bash
# فحص صحة كل 5 دقائق (cron). يكتب في /var/log/ncdc-health.log ويعيد تشغيل Directus مرة إن لم يستجب.
DOMAIN="${1:?النطاق}"; LOG=/var/log/ncdc-health.log; ts() { date '+%F %T'; }
ok=1
curl -fsS -m 10 http://127.0.0.1:8055/server/ping >/dev/null || { echo "$(ts) FAIL directus-ping" >> "$LOG"; systemctl restart directus; ok=0; }
curl -fsS -m 10 "https://cms.$DOMAIN/public/lookups" >/dev/null || { echo "$(ts) FAIL public-api" >> "$LOG"; ok=0; }
curl -fsS -m 10 "https://www.$DOMAIN/" >/dev/null || { echo "$(ts) FAIL website" >> "$LOG"; ok=0; }
[ "$(df --output=pcent /srv | tail -1 | tr -dc 0-9)" -lt 85 ] || { echo "$(ts) WARN disk>85%" >> "$LOG"; ok=0; }
LAST="$(find /srv/ncdc/backups -mindepth 1 -maxdepth 1 -type d -mtime -2 2>/dev/null | wc -l)"; [ "$LAST" -ge 1 ] || { echo "$(ts) WARN no-recent-backup" >> "$LOG"; ok=0; }
[ $ok -eq 1 ] && echo "$(ts) OK" >> "$LOG"; exit $((1-ok))
