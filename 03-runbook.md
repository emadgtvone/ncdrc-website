# دليل التشغيل المحلي والنسخ الاحتياطي والنقل

> كُتبت الخطوات وفق إعدادكم (Windows 11، `H:\NCDC-CMS\Directus`، MySQL 8.4). **اختُبر المنطق على Linux** (Node 26.15، Directus 12.7.0، MySQL 8.0.46). أوامر PowerShell وسكربتات `.ps1` **لم تُنفَّذ على Windows** — جرّبها أولاً على نسخة احتياطية.

## 1. التثبيت لأول مرة
1. **قاعدة البيانات** (MySQL Workbench أو `mysql -u root -p`):
   ```sql
   CREATE DATABASE ncdc_cms CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
   CREATE USER 'ncdc_cms'@'localhost'  IDENTIFIED BY 'كلمة-مرور-طويلة';
   CREATE USER 'ncdc_cms'@'127.0.0.1' IDENTIFIED BY 'كلمة-مرور-طويلة';
   GRANT ALL ON ncdc_cms.* TO 'ncdc_cms'@'localhost';
   GRANT ALL ON ncdc_cms.* TO 'ncdc_cms'@'127.0.0.1';
   -- لازمة لاختبار الاستعادة (restore.ps1 -TestOnly) في قاعدة منفصلة:
   GRANT ALL ON `ncdc_cms\_restore\_test`.* TO 'ncdc_cms'@'localhost';
   GRANT ALL ON `ncdc_cms\_restore\_test`.* TO 'ncdc_cms'@'127.0.0.1';
   ```
   لا تفعّل `mysql_native_password`؛ المصادقة الافتراضية `caching_sha2_password` عملت في الاختبار. إن ظهر خطأ مصادقة عندكم على 8.4 فسجّل نصه واتصل بي قبل أي تخفيض أمني.
2. انسخ `cms\.env.example` إلى `H:\NCDC-CMS\Directus\.env` واملأ القيم.
3. انسخ المجلدات الثلاثة من `cms\extensions\` إلى `H:\NCDC-CMS\Directus\extensions\`.
4. `cd H:\NCDC-CMS\Directus` ثم `npx directus bootstrap` (مرة واحدة لقاعدة فارغة) ثم `npx directus start` — يجب أن يظهر في السجل: `Loaded extensions: directus-extension-ncdc-guard, ...-portal, ...-public`.
5. في نافذة أخرى من مجلد المستودع:
   ```powershell
   $env:DIRECTUS_URL="http://localhost:8055"; $env:ADMIN_EMAIL="..."; $env:ADMIN_PASSWORD="..."
   node cms\setup\setup.mjs          # أضف --demo لإنشاء جهتين وأربعة حسابات اختبار (تُكتب في cms\.demo-accounts.json خارج GitHub)
   cmd /c "mysql -u root -p ncdc_cms < cms\sql\indexes.sql"
   ```
   السكربت يعمل أكثر من مرة دون تكرار ولا يحذف بيانات.
6. الواجهة محلياً: من مجلد المستودع `npx http-server . -p 5500` (أو `python -m http.server 5500`) ثم افتح `http://localhost:5500/` (الموقع) و`http://localhost:5500/portal/` (بوابة العمل). الواجهة تتصل بـ `localhost:8055` تلقائياً على الجهاز المحلي فقط.

## 2. إضافة جهة ومستخدم (المدير التقني من Studio)
1. **Content → organizations →** جهة جديدة (الرمز `code` فريد).
2. **User Directory →** مستخدم جديد: البريد، كلمة مرور قوية، **Role** أحد: `Entity Representative` / `Content Manager` / `Authorized Publisher`، وحقل **organization** لممثل الجهة فقط (إلزامي له). حساب لكل شخص؛ لا مشاركة حسابات.
3. لا تنشئ أدواراً بصلاحية `App Access`: كل مستخدم بها يستهلك مقعداً من 3 مقاعد (انظر تقرير التدقيق §3).
4. تعطيل حساب: تغيير `Status` إلى `Suspended`.

## 3. إيقاف وإعادة التشغيل
`Ctrl+C` في نافذة Directus (يُنهى بأمان). يُنصح بخدمة Windows (NSSM أو Task Scheduler) عند الانتقال لخادم دائم. MySQL من «Services».

## 4. النسخ الاحتياطي والاستعادة
```powershell
.\cms\ops\backup.ps1  -DirectusDir "H:\NCDC-CMS\Directus" -OutDir "H:\NCDC-CMS\Backups"
.\cms\ops\restore.ps1 -BackupDir "H:\NCDC-CMS\Backups\<الطابع>" -TestOnly   # يستعيد إلى قاعدة ncdc_cms_restore_test ويقارن الأعداد
```
يشمل: dump كاملاً للقاعدة، مجلد الملفات `uploads`، `.env` (احمِ مجلد النسخ: فيه أسرار)، الملحقات، وبصمات SHA256 يُتحقق منها قبل الاستعادة. التكرار المقترح: يومياً (Task Scheduler) مع نسخة أسبوعية خارج الجهاز. **المسؤول:** يحدده المجلس. **لا تُعدّ النسخة صالحة قبل نجاح `-TestOnly`.** الاستعادة الفعلية: أوقف Directus، `restore.ps1 -Confirm`، شغّله.
المختبَر فعلاً: المنطق نفسه بأوامر `mysqldump`/`mysql` وbyte-for-byte للملفات على Linux (AT-15 في تقرير الاختبارات).

## 5. التحديثات
لا ترقية لـ Node أو Directus أو MySQL إلا بعد: نسخة احتياطية ← اختبار `-TestOnly` ← تشغيل `node tests\acceptance.mjs` على نسخة اختبار ← ثم الترقية. نسخة Directus المعتمدة 12.7.0؛ راجع ملاحظات الإصدار قبل أي رفع لأن حدود الرخصة المجانية قد تتغير.

## 6. ترحيل مجموعة `articles` القائمة (إن وُجدت)
لم أصل إليها. اقتراح: صدّرها (Studio ← Data Model/Export JSON) ثم احفظ نسخة، وبعدها استورد المقالات مسودات عبر `/portal/items` بحساب ممثل الجهة الصحيح (يحافظ على قواعد الجهة والحالة)، ولا تحذف `articles` إلا بعد المطابقة.

## 7. الانتقال إلى خادم حكومي (المرحلة 9)
| البند | المطلوب |
|---|---|
| الخادم | Linux أو Windows Server مع Node 26، تشغيل Directus كخدمة، MySQL 8.4 (أو مدارة داخلياً) |
| HTTPS | نطاق + شهادة (reverse proxy: nginx/IIS ARR). عيّن `PUBLIC_URL=https://...` وفعّل `SESSION_COOKIE_SECURE`. |
| الواجهة | ضع `PROD_API_BASE` (https) في `assets/config.js` ثم انشر الملفات الثابتة. وحدّث `CORS_ORIGIN` بنطاق الواجهة فقط. |
| لوحة الإدارة | `/admin` متاحة لشبكة داخلية أو قائمة عناوين فقط (جدار ناري/proxy). فعّل مصادقة ثنائية للمدير التقني. |
| الأسرار | `.env` خارج المستودع بصلاحيات محدودة؛ `SECRET` جديد؛ كلمات مرور جديدة (لا تنقل حسابات `--demo`). |
| الجدار الناري | منفذ 3306 وDirectus 8055 مغلقان من الخارج؛ فقط 443. قرر منع الخروج للإنترنت (التتبع، تقرير التدقيق §3 بند 4). |
| الاستمرارية | النسخ الاحتياطي اليومي + اختبار استعادة شهري، مراقبة الخدمة، تدوير السجلات، `RATE_LIMITER_ENABLED=true`. |
| المحتوى | الملفات من `uploads` والقاعدة من `restore.ps1`؛ لا إعادة بناء. |
لا يشتمل أي بند على خدمة مدفوعة.
