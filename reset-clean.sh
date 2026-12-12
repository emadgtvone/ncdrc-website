#!/bin/bash
# يمسح كل بيانات النظام (قاعدة + ملفات) ويعيد تهيئته نظيفاً بدون حسابات تجريبية. استخدمه قبل الإطلاق فقط!
set -euo pipefail
[ "${1:-}" = "--yes-wipe-everything" ] || { echo "يمسح كل البيانات. للتأكيد: $0 --yes-wipe-everything"; exit 1; }
NCDC=/srv/ncdc/directus; REPO=/srv/ncdc/repo
[ -d /srv/ncdc/backups ] && [ "$(ls /srv/ncdc/backups | wc -l)" -ge 0 ] || true
systemctl stop directus
mysql -e "DROP DATABASE IF EXISTS ncdc_cms; CREATE DATABASE ncdc_cms CHARACTER SET utf8mb4;"
rm -rf /srv/ncdc/uploads/* "$REPO/cms/.demo-accounts.json"
sudo -u ncdc env PATH=/opt/node/bin:$PATH bash -c "cd $NCDC && node node_modules/directus/cli.js bootstrap"
systemctl start directus
for i in $(seq 1 60); do curl -fsS http://127.0.0.1:8055/server/ping >/dev/null 2>&1 && break; sleep 2; done
set -a; . "$NCDC/.env"; set +a
DIRECTUS_URL=http://127.0.0.1:8055 /opt/node/bin/node "$REPO/cms/setup/setup.mjs"
mysql ncdc_cms < "$REPO/cms/sql/indexes.sql"
echo "النظام نظيف. أنشئ الجهات والمستخدمين من لوحة المدير التقني ثم ابدأ إدخال المحتوى."
