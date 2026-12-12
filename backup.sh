#!/bin/bash
# نسخ احتياطي يومي: قاعدة البيانات + الملفات + الإعدادات.  يعمل بصلاحية root (cron).
# متغيرات اختيارية: NCDC_DIR (افتراضي /srv/ncdc/directus)  BACKUP_DIR (افتراضي /srv/ncdc/backups)  KEEP_DAYS (14)
set -euo pipefail
NCDC_DIR="${NCDC_DIR:-/srv/ncdc/directus}"; BACKUP_DIR="${BACKUP_DIR:-/srv/ncdc/backups}"; KEEP_DAYS="${KEEP_DAYS:-14}"
envget() { grep -E "^$1=" "$NCDC_DIR/.env" | head -1 | cut -d= -f2- || true; }
DB="$(envget DB_DATABASE)"; DBU="$(envget DB_USER)"; DBP="$(envget DB_PASSWORD)"; DBH="$(envget DB_HOST)"; DBPORT="$(envget DB_PORT)"
UP="$(envget STORAGE_LOCAL_ROOT)"; UP="${UP:-$NCDC_DIR/uploads}"; case "$UP" in /*) ;; *) UP="$NCDC_DIR/$UP";; esac
STAMP="$(date +%Y%m%d-%H%M%S)"; OUT="$BACKUP_DIR/$STAMP"; install -d -m 700 "$OUT"
CNF="$(mktemp)"; trap 'rm -f "$CNF"' EXIT; chmod 600 "$CNF"
printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n' "$DBU" "$DBP" "${DBH:-127.0.0.1}" "${DBPORT:-3306}" > "$CNF"
mysqldump --defaults-extra-file="$CNF" --single-transaction --no-tablespaces --routines --default-character-set=utf8mb4 "$DB" | gzip -9 > "$OUT/database.sql.gz"
[ -d "$UP" ] && tar -C "$(dirname "$UP")" -czf "$OUT/uploads.tar.gz" "$(basename "$UP")"
tar -C "$NCDC_DIR" -czf "$OUT/config.tar.gz" .env extensions 2>/dev/null || tar -C "$NCDC_DIR" -czf "$OUT/config.tar.gz" extensions
( cd "$OUT" && sha256sum * > SHA256SUMS.txt )
# تشفير اختياري إذا وُجد المفتاح (احفظ نسخة منه خارج الخادم!)
if [ -f /root/.ncdc-backup-key ]; then
  for f in "$OUT"/*.gz; do openssl enc -aes-256-cbc -pbkdf2 -salt -pass file:/root/.ncdc-backup-key -in "$f" -out "$f.enc" && rm -f "$f"; done
  ( cd "$OUT" && rm -f SHA256SUMS.txt && sha256sum *.enc > SHA256SUMS.txt )
fi
chmod -R go-rwx "$OUT"
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +
echo "OK $OUT"
