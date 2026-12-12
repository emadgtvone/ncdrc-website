#!/bin/bash
# استعادة نسخة.  اختبار آمن (لا يمس القاعدة الحية):   sudo ./restore.sh /srv/ncdc/backups/<الطابع> --test-only
# استعادة فعلية (أوقف Directus أولاً):                 sudo ./restore.sh /srv/ncdc/backups/<الطابع> --confirm
set -euo pipefail
B="${1:?مسار النسخة}"; MODE="${2:?--test-only أو --confirm}"
NCDC_DIR="${NCDC_DIR:-/srv/ncdc/directus}"
envget() { grep -E "^$1=" "$NCDC_DIR/.env" | head -1 | cut -d= -f2- || true; }
DB="$(envget DB_DATABASE)"; UP="$(envget STORAGE_LOCAL_ROOT)"; UP="${UP:-$NCDC_DIR/uploads}"; case "$UP" in /*) ;; *) UP="$NCDC_DIR/$UP";; esac
( cd "$B" && sha256sum -c SHA256SUMS.txt ) || { echo "نسخة تالفة"; exit 1; }
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
dec() { local f="$1"; if [ -f "$B/$f.enc" ]; then openssl enc -d -aes-256-cbc -pbkdf2 -pass file:/root/.ncdc-backup-key -in "$B/$f.enc" -out "$TMP/$f"; else cp "$B/$f" "$TMP/$f"; fi; }
dec database.sql.gz
TARGET="$DB"; [ "$MODE" = "--test-only" ] && TARGET="${DB}_restore_test"
mysql -e "DROP DATABASE IF EXISTS \`$TARGET\`; CREATE DATABASE \`$TARGET\` CHARACTER SET utf8mb4;"
gunzip -c "$TMP/database.sql.gz" | mysql --default-character-set=utf8mb4 "$TARGET"
mysql -N -e "SELECT 'مواد',(SELECT COUNT(*) FROM \`$TARGET\`.content_items),'سجل',(SELECT COUNT(*) FROM \`$TARGET\`.workflow_history),'ملفات',(SELECT COUNT(*) FROM \`$TARGET\`.directus_files)"
if [ "$MODE" = "--confirm" ]; then dec uploads.tar.gz; tar -C "$(dirname "$UP")" -xzf "$TMP/uploads.tar.gz"; chown -R ncdc:ncdc "$UP" 2>/dev/null || true; echo "تمت الاستعادة. شغّل: systemctl start directus"
else echo "نجح اختبار الاستعادة على $TARGET. قارن الأعداد ثم احذفها: mysql -e 'DROP DATABASE $TARGET'"; fi
