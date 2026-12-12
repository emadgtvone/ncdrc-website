#!/bin/bash
# تثبيت كامل على Ubuntu Server 24.04 LTS (أو أحدث LTS).   الاستخدام:
#   sudo bash /srv/ncdc/repo/deploy/install-server.sh example.sd admin@example.sd
# المتطلب: المستودع في /srv/ncdc/repo، والخادم يصل للإنترنت (apt, npm, nodejs.org)، و DNS يشير لعنوان الخادم قبل خطوة الشهادة.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "شغّله بصلاحية root (sudo)"; exit 1; }
DOMAIN="${1:?النطاق الأساسي مثل example.sd}"; ADMIN_EMAIL="${2:?بريد المدير التقني}"
NODE_VER=26.15.0; DIRECTUS_VER=12.7.0
REPO=/srv/ncdc/repo; NCDC=/srv/ncdc/directus
[ -f "$REPO/cms/setup/setup.mjs" ] || { echo "ضع المستودع في $REPO أولاً"; exit 1; }
export DEBIAN_FRONTEND=noninteractive
log() { echo -e "\n=== $* ==="; }

log "1/9 الحزم الأساسية"
apt-get update -y
apt-get install -y build-essential python3 nginx ufw fail2ban unattended-upgrades curl ca-certificates xz-utils rsync openssl mysql-server certbot
systemctl enable --now mysql nginx

log "2/9 Node.js $NODE_VER"
case "$(uname -m)" in x86_64) A=x64;; aarch64) A=arm64;; *) echo "معمارية غير مدعومة"; exit 1;; esac
if ! /opt/node/bin/node -v 2>/dev/null | grep -q "v$NODE_VER"; then
  T="$(mktemp -d)"; B="https://nodejs.org/dist/v$NODE_VER"; F="node-v$NODE_VER-linux-$A.tar.xz"
  curl -fsSL "$B/$F" -o "$T/$F"; curl -fsSL "$B/SHASUMS256.txt" -o "$T/SUMS"
  ( cd "$T" && grep " $F\$" SUMS | sha256sum -c - )
  tar -C /opt -xJf "$T/$F"; ln -sfn "/opt/node-v$NODE_VER-linux-$A" /opt/node; rm -rf "$T"
fi
/opt/node/bin/node -v

log "3/9 المستخدم والمجلدات"
id ncdc >/dev/null 2>&1 || useradd --system --create-home --home-dir /srv/ncdc --shell /usr/sbin/nologin ncdc
install -d -o ncdc -g ncdc "$NCDC" /srv/ncdc/uploads
install -d -m 700 /srv/ncdc/backups
chown -R ncdc:ncdc "$NCDC" /srv/ncdc/uploads

log "4/9 قاعدة البيانات وملف .env (أسرار عشوائية)"
mysql -N -e "select version()"
if [ ! -f "$NCDC/.env" ]; then
  DBP="$(openssl rand -base64 30 | tr -dc 'A-Za-z0-9' | head -c 28)"; SEC="$(openssl rand -hex 32)"; ADP="$(openssl rand -base64 30 | tr -dc 'A-Za-z0-9' | head -c 20)Aa1!"
  mysql -e "CREATE DATABASE IF NOT EXISTS ncdc_cms CHARACTER SET utf8mb4;
    CREATE USER IF NOT EXISTS 'ncdc_cms'@'localhost' IDENTIFIED BY '$DBP'; CREATE USER IF NOT EXISTS 'ncdc_cms'@'127.0.0.1' IDENTIFIED BY '$DBP';
    GRANT ALL ON ncdc_cms.* TO 'ncdc_cms'@'localhost'; GRANT ALL ON ncdc_cms.* TO 'ncdc_cms'@'127.0.0.1';"
  sed -e "s|__DOMAIN__|$DOMAIN|g" -e "s|__ADMIN_EMAIL__|$ADMIN_EMAIL|" -e "s|^DB_PASSWORD=.*|DB_PASSWORD=$DBP|" -e "s|^SECRET=.*|SECRET=$SEC|" -e "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=$ADP|" "$REPO/deploy/env.production.example" > "$NCDC/.env"
  chown ncdc:ncdc "$NCDC/.env"; chmod 600 "$NCDC/.env"
  printf 'مدير النظام التقني\nالبريد: %s\nكلمة المرور: %s\n(احفظها في مكان آمن ثم احذف هذا الملف)\n' "$ADMIN_EMAIL" "$ADP" > /root/ncdc-first-credentials.txt; chmod 600 /root/ncdc-first-credentials.txt
  echo "حُفظت بيانات المدير التقني في /root/ncdc-first-credentials.txt"
else echo ".env موجود — لم يُغيَّر"; fi

log "5/9 تثبيت Directus $DIRECTUS_VER والملحقات"
sudo -u ncdc env PATH=/opt/node/bin:$PATH bash -c "cd $NCDC && [ -f package.json ] || npm init -y >/dev/null; npm install --no-fund --no-audit directus@$DIRECTUS_VER"
rsync -a --delete "$REPO/cms/extensions/" "$NCDC/extensions/"; chown -R ncdc:ncdc "$NCDC/extensions"
sudo -u ncdc env PATH=/opt/node/bin:$PATH bash -c "cd $NCDC && node node_modules/directus/cli.js bootstrap"

log "6/9 تشغيل الخدمة"
cp "$REPO/deploy/directus.service" /etc/systemd/system/directus.service
systemctl daemon-reload; systemctl enable --now directus
for i in $(seq 1 60); do curl -fsS http://127.0.0.1:8055/server/ping >/dev/null 2>&1 && break; sleep 2; done
curl -fsS http://127.0.0.1:8055/server/ping; echo
set -a; . "$NCDC/.env"; set +a
DIRECTUS_URL=http://127.0.0.1:8055 /opt/node/bin/node "$REPO/cms/setup/setup.mjs"
if [ "$(mysql -N -e "select count(*) from information_schema.statistics where table_schema='ncdc_cms' and index_name='idx_ci_public'")" = 0 ]; then mysql ncdc_cms < "$REPO/cms/sql/indexes.sql"; fi

log "7/9 nginx والموقع"
install -d /var/www/certbot /var/cache/nginx/ncdc
[ -f /etc/nginx/ncdc-admin-allow.conf ] || printf '# عناوين المقر المسموح لها بلوحة الإدارة (لوحة Directus). عدّل ثم: nginx -s reload\nallow 127.0.0.1;\n# allow 203.0.113.10;   # مثال: عنوان المقر\n' > /etc/nginx/ncdc-admin-allow.conf
cp "$REPO/deploy/nginx/ncdc-http.conf" /etc/nginx/conf.d/ncdc-http.conf
for s in www cms; do sed "s|__DOMAIN__|$DOMAIN|g" "$REPO/deploy/nginx/snippet-$s-security.conf" > "/etc/nginx/snippets/ncdc-$s-security.conf"; done
for s in www cms; do sed "s|__DOMAIN__|$DOMAIN|g" "$REPO/deploy/nginx/ncdc-$s.conf" > "/etc/nginx/sites-available/ncdc-$s.conf"; ln -sf "/etc/nginx/sites-available/ncdc-$s.conf" "/etc/nginx/sites-enabled/ncdc-$s.conf"; done
rm -f /etc/nginx/sites-enabled/default
bash "$REPO/deploy/publish-site.sh" "$DOMAIN"

log "8/9 شهادة HTTPS"
if [ "${SKIP_TLS:-0}" != 1 ] && [ ! -d "/etc/letsencrypt/live/www.$DOMAIN" ]; then
  printf 'server { listen 80 default_server; location /.well-known/acme-challenge/ { root /var/www/certbot; } location / { return 200 "ncdc setup"; } }\n' > /etc/nginx/conf.d/00-acme-temp.conf
  mv /etc/nginx/sites-enabled/ncdc-www.conf /tmp/; mv /etc/nginx/sites-enabled/ncdc-cms.conf /tmp/; nginx -t && systemctl reload nginx
  if certbot certonly --webroot -w /var/www/certbot --non-interactive --agree-tos -m "$ADMIN_EMAIL" -d "www.$DOMAIN" -d "$DOMAIN" --cert-name "www.$DOMAIN" \
     && certbot certonly --webroot -w /var/www/certbot --non-interactive --agree-tos -m "$ADMIN_EMAIL" -d "cms.$DOMAIN" --cert-name "cms.$DOMAIN"; then echo "تم إصدار الشهادتين"
  else echo "!! فشل إصدار الشهادة: تحقق أن DNS يشير لهذا الخادم والمنفذ 80 مفتوح. أو استخدم شهادة من مزود محلي ضعها في /etc/letsencrypt/live/<الاسم>/ ثم أعد: systemctl reload nginx"; fi
  rm -f /etc/nginx/conf.d/00-acme-temp.conf; mv /tmp/ncdc-www.conf /tmp/ncdc-cms.conf /etc/nginx/sites-enabled/ 2>/dev/null || true
fi
nginx -t && systemctl reload nginx

log "9/9 الجدار الناري والنسخ الاحتياطي والفحص"
ufw allow 22/tcp; ufw allow 80/tcp; ufw allow 443/tcp; ufw --force enable
systemctl enable --now fail2ban; dpkg-reconfigure -f noninteractive unattended-upgrades || true
cat > /etc/cron.d/ncdc <<CRON
15 2 * * * root $REPO/deploy/backup.sh >> /var/log/ncdc-backup.log 2>&1
*/5 * * * * root $REPO/deploy/healthcheck.sh $DOMAIN
CRON
echo -e "\nاكتمل التثبيت.\nالخطوات التالية: 1) غيّر /etc/nginx/ncdc-admin-allow.conf 2) $REPO/deploy/stage-test.sh 3) $REPO/deploy/reset-clean.sh --yes-wipe-everything 4) أنشئ الجهات والمستخدمين"
