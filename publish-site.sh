#!/bin/bash
# نشر الواجهة الثابتة إلى /var/www/ncdc وضبط عنوان الـ API للإنتاج.  الاستخدام:  sudo ./deploy/publish-site.sh example.sd
set -euo pipefail
DOMAIN="${1:?اكتب النطاق الأساسي مثل example.sd}"
SRC="$(cd "$(dirname "$0")/.." && pwd)"; DEST=/var/www/ncdc
install -d -m 755 "$DEST"
rsync -a --delete --exclude '.git' --exclude 'cms' --exclude 'deploy' --exclude 'docs' --exclude 'tests' --exclude 'node_modules' --exclude '.gitignore' --exclude 'README.md' "$SRC/" "$DEST/"
sed -i "s#var PROD_API_BASE = \"\";#var PROD_API_BASE = \"https://cms.${DOMAIN}\";#" "$DEST/assets/config.js"
grep -q "https://cms.${DOMAIN}" "$DEST/assets/config.js" || { echo "فشل ضبط PROD_API_BASE"; exit 1; }
chown -R root:root "$DEST"; find "$DEST" -type d -exec chmod 755 {} +; find "$DEST" -type f -exec chmod 644 {} +
echo "تم النشر إلى $DEST (API: https://cms.${DOMAIN})"
