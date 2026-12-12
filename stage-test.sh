#!/bin/bash
# اختبار القبول على الخادم نفسه قبل الإطلاق (ينشئ حسابات تجريبية). بعده نفّذ reset-clean.sh
set -euo pipefail
NCDC=/srv/ncdc/directus; REPO=/srv/ncdc/repo
set -a; . "$NCDC/.env"; set +a
export DIRECTUS_URL=http://127.0.0.1:8055 PATH=/opt/node/bin:$PATH
node "$REPO/cms/setup/setup.mjs" --demo
node "$REPO/tests/acceptance.mjs"
echo "نجحت الاختبارات. الآن نظّف النظام قبل الإطلاق:  sudo $REPO/deploy/reset-clean.sh --yes-wipe-everything"
