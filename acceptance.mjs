// اختبارات القبول الآلية AT-01 .. AT-16.
// التشغيل:  node tests/acceptance.mjs      (بعد تشغيل Directus وتنفيذ: node cms/setup/setup.mjs --demo)
// يقرأ حسابات الاختبار من cms/.demo-accounts.json، ومن البيئة: ADMIN_EMAIL, ADMIN_PASSWORD.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const demo = JSON.parse(readFileSync(join(ROOT, 'cms/.demo-accounts.json'), 'utf8'));
const URL_ = process.env.DIRECTUS_URL || demo.url;
const results = [];
const check = (id, name, cond, detail = '') => { results.push({ id, name, ok: !!cond, detail }); if (!cond) console.log(`  ✗ ${id} ${name} ${detail}`); };

const call = async (token, method, path, body) => {
	const r = await fetch(URL_ + path, { method, headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) }, body: body ? JSON.stringify(body) : undefined });
	const raw = await r.arrayBuffer(); let json = null; try { json = JSON.parse(Buffer.from(raw).toString()); } catch {}
	return { s: r.status, j: json, type: r.headers.get('content-type'), len: raw.byteLength };
};
const login = async (email, password) => (await call(null, 'POST', '/auth/login', { email, password })).j?.data?.access_token;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const T = {};
for (const k of ['repA', 'repB', 'manager', 'publisher']) T[k] = await login(demo.accounts[k].email, demo.accounts[k].password);
T.admin = await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
check('SETUP', 'تسجيل دخول الحسابات الخمسة', Object.values(T).every(Boolean));
const KW = `كلمةفريدة${Date.now().toString(36)}`;
const P = (id, a, tk, body) => call(T[tk], 'POST', `/portal/items/${id}/${a}`, body);
const mk = (tk, o = {}) => call(T[tk], 'POST', '/portal/items', { title: 'عنوان تجريبي', section: 'news', content_type: 'news', summary: 'ملخص', body: 'نص المادة', ...o });
const advanceToPending = async (id) => { await P(id, 'submit', 'repA'); await P(id, 'start_review', 'manager'); await P(id, 'forward', 'manager'); };

// AT-01 إنشاء مادة
const c1 = await mk('repA', { title: `خبر ${KW}`, body: `نص ${KW}`, status: 'published', organization_id: demo.orgs['DEMO-B'] });
const id1 = c1.j?.data?.id;
check('AT-01', 'ممثل الجهة ينشئ مسودة مرتبطة بجهته (ومحاولة فرض status/organization تُتجاهل)', c1.s === 201 && c1.j.data.status === 'draft' && c1.j.data.organization_id === demo.orgs['DEMO-A'] && c1.j.data.slug);

// AT-02 عزل الجهات
const probes = [await call(T.repB, 'GET', `/portal/items/${id1}`), await call(T.repB, 'PATCH', `/portal/items/${id1}`, { title: 'x' }), await P(id1, 'submit', 'repB'), await call(T.repB, 'DELETE', `/portal/items/${id1}`),
	await call(T.repB, 'GET', `/items/content_items/${id1}`), await call(T.repB, 'GET', '/items/content_items'), await call(T.repB, 'GET', '/items/content_media'), await call(T.repB, 'GET', '/files'), await call(T.repB, 'GET', '/items/workflow_history')];
const listB = await call(T.repB, 'GET', '/portal/items');
check('AT-02', 'الجهة (ب) لا تقرأ ولا تعدل ولا ترسل ولا تحذف مادة (أ) عبر البوابة أو API المباشر', probes.every((p) => [403, 404].includes(p.s)) && !listB.j.data.some((x) => x.id === id1), probes.map((p) => p.s).join(','));

// AT-03 الإرسال وحدود ممثل الجهة
const imgUp = await call(T.repA, 'POST', '/portal/upload', { filename: 'a.png', type: 'image/png', data: PNG.toString('base64') });
const fileId = imgUp.j?.data?.id;
const att = await call(T.repA, 'POST', `/portal/items/${id1}/media`, { media_role: 'main_image', directus_file_id: fileId, alt_text: 'صورة' });
const s3 = await P(id1, 'submit', 'repA');
const bad = [await P(id1, 'forward', 'repA'), await P(id1, 'publish', 'repA'), await P(id1, 'approve', 'repA'),
	await call(T.repA, 'PATCH', `/items/content_items/${id1}`, { status: 'published' }), await call(T.admin, 'PATCH', `/items/content_items/${id1}`, { status: 'published' }), await call(T.admin, 'PATCH', `/items/content_items/${id1}`, { published_at: '2020-01-01T00:00:00Z' })];
const adminCreate = await call(T.admin, 'POST', '/items/content_items', { title: 'م', section: 'news', content_type: 'news', status: 'published', organization_id: demo.orgs['DEMO-A'] });
check('AT-03', 'الإرسال ينجح؛ تغيير الحالة بغير سير العمل مرفوض حتى للمدير التقني؛ الإنشاء المباشر يفرض مسودة', s3.s === 200 && s3.j.data.status === 'submitted' && bad.every((p) => p.s === 403) && adminCreate.j?.data?.status === 'draft', bad.map((p) => p.s).join(',') + ' / ' + adminCreate.j?.data?.status);
const attOnSubmitted = await call(T.repA, 'POST', `/portal/items/${id1}/media`, { media_role: 'gallery', directus_file_id: fileId });
check('AT-03b', 'لا تعديل للمادة بعد الإرسال (ممثل الجهة)', [await call(T.repA, 'PATCH', `/portal/items/${id1}`, { title: 'y' })].every((p) => p.s === 403) && attOnSubmitted.s === 403);

// AT-04 المراجعة
const mgrList = await call(T.manager, 'GET', '/portal/items?status=submitted');
const sr = await P(id1, 'start_review', 'manager');
const noNote = await P(id1, 'request_changes', 'manager');
const withNote = await P(id1, 'request_changes', 'manager', { note: 'أضف التاريخ' });
const seen = await call(T.repA, 'GET', `/portal/items/${id1}`);
check('AT-04', 'المدير يرى المرسلة ويعيدها بملاحظة إلزامية', mgrList.j.data.some((x) => x.id === id1) && sr.s === 200 && noNote.s === 422 && withNote.s === 200 && seen.j.data.status === 'changes_requested' && seen.j.data.history.some((h) => h.note === 'أضف التاريخ'));

// AT-05 استكمال التعديل
const ed = await call(T.repA, 'PATCH', `/portal/items/${id1}`, { summary: 'ملخص محدّث', event_date: '2026-12-01' });
const re = await P(id1, 'submit', 'repA');
check('AT-05', 'ممثل الجهة يعدل المادة المعادة ويعيد إرسالها', ed.s === 200 && ed.j.data.summary === 'ملخص محدّث' && re.s === 200);

// AT-06 الإحالة
await P(id1, 'start_review', 'manager');
const fw = await P(id1, 'forward', 'manager');
const mApprove = await P(id1, 'approve', 'manager');
const mEdit = await call(T.manager, 'PATCH', `/portal/items/${id1}`, { title: 'z' });
check('AT-06', 'المدير يحيل للاعتماد ولا يستطيع اعتماد المادة أو تعديلها بعد الإحالة', fw.j?.data?.status === 'pending_approval' && mApprove.s === 403 && mEdit.s === 403);

// AT-07 الاعتماد والرفض
const anonBefore = await call(null, 'GET', '/public/items?section=news');
const pubApprove = await P(id1, 'approve', 'publisher');
const c2 = await mk('repA', { title: `مرفوض ${KW}`, body: KW }); const id2 = c2.j.data.id; await advanceToPending(id2);
const rejNo = await P(id2, 'reject', 'publisher'), rejOk = await P(id2, 'reject', 'publisher', { note: 'غير مستوفٍ' }), mgrReject = await P(id2, 'reject', 'manager', { note: 'x' });
check('AT-07', 'المسؤول المعتمد وحده يعتمد أو يرفض (والرفض بسبب إلزامي)', pubApprove.j?.data?.status === 'approved' && rejNo.s === 422 && rejOk.j?.data?.status === 'rejected' && mgrReject.s === 403);

// AT-08 النشر
const anonApproved = await call(null, 'GET', '/public/items?section=news&limit=50');
const hiddenWhileApproved = !anonApproved.j.data.some((x) => x.id === id1);
const slug1 = (await call(T.publisher, 'GET', `/portal/items/${id1}`)).j.data.slug;
const hidden404 = (await call(null, 'GET', `/public/items/${slug1}`)).s === 404;
const anonDirect = [await call(null, 'GET', '/items/content_items'), await call(null, 'GET', `/items/content_items/${id1}`), await call(null, 'GET', '/items/organizations')];
const pubOk = await P(id1, 'publish', 'publisher');
const c3 = await mk('repA', { title: `مجدول ${KW}` }); const id3 = c3.j.data.id; await advanceToPending(id3); await P(id3, 'approve', 'publisher');
const future = new Date(Date.now() + 864e5).toISOString(); await P(id3, 'publish', 'publisher', { publish_at: future });
const anonAfter = await call(null, 'GET', '/public/items?section=news&limit=50');
check('AT-08', 'لا ظهور قبل النشر (ولا للمجدول مستقبلاً)، والزائر بلا وصول مباشر لأي مجموعة، ويظهر بعد أمر النشر', hiddenWhileApproved && hidden404 && anonDirect.every((p) => p.s === 403) && pubOk.s === 200 && anonAfter.j.data.some((x) => x.id === id1) && !anonAfter.j.data.some((x) => x.id === id3 || x.id === id2) && anonBefore.s === 200);

// AT-09 الملفات
const pubAsset = await call(null, 'GET', `/public/assets/${fileId}`);
const native = await call(null, 'GET', `/assets/${fileId}`);
const c4 = await mk('repA', { title: 'مسودة بصورة' }); const id4 = c4.j.data.id;
const up2 = await call(T.repA, 'POST', '/portal/upload', { filename: 'd.png', type: 'image/png', data: PNG.toString('base64') });
await call(T.repA, 'POST', `/portal/items/${id4}/media`, { media_role: 'main_image', directus_file_id: up2.j.data.id });
const draftAsset = [await call(null, 'GET', `/public/assets/${up2.j.data.id}`), await call(null, 'GET', `/assets/${up2.j.data.id}`), await call(T.repB, 'GET', `/assets/${up2.j.data.id}`), await call(T.repB, 'GET', `/files/${up2.j.data.id}`)];
const stolen = await call(T.repB, 'POST', `/portal/items/${(await mk('repB')).j.data.id}/media`, { media_role: 'gallery', directus_file_id: up2.j.data.id });
const badMime = await call(T.repA, 'POST', '/portal/upload', { filename: 'x.png', type: 'image/png', data: Buffer.from('<script>alert(1)</script>').toString('base64') });
const badType = await call(T.repA, 'POST', '/portal/upload', { filename: 'x.exe', type: 'application/x-msdownload', data: 'AAAA' });
check('AT-09', 'ملفات غير المنشور محجوبة عن الزائر وعن الجهات الأخرى؛ المنشور متاح؛ الرفع يتحقق من النوع والمحتوى', pubAsset.s === 200 && /image\/png/.test(pubAsset.type) && native.s === 403 && draftAsset.every((p) => [403, 404].includes(p.s)) && stolen.s === 403 && badMime.s === 422 && badType.s === 422, `${pubAsset.s} ${native.s} ${draftAsset.map((p) => p.s)} ${stolen.s}`);

// AT-10 العرض في الواجهة (API)
const detail = await call(null, 'GET', `/public/items/${slug1}`); const lst = anonAfter.j.data.find((x) => x.id === id1);
check('AT-10', 'المادة المنشورة تظهر في القائمة وصفحة التفاصيل بالصورة الرئيسية، دون حقول داخلية', lst && detail.s === 200 && detail.j.data.body && lst.media?.some((m) => m.media_role === 'main_image') && !('status' in detail.j.data) && !('created_by' in detail.j.data) && !('approved_by' in detail.j.data));

// AT-11 البحث والتصفية
const q = await call(null, 'GET', `/public/items?q=${encodeURIComponent(KW)}`);
const byType = await call(null, 'GET', '/public/items?section=news&type=news&limit=50'), wrongType = await call(null, 'GET', '/public/items?type=decision');
const inj = await call(null, 'GET', `/public/items?section=${encodeURIComponent("news' OR 1=1 --")}&status=draft&org=x`);
check('AT-11', 'البحث والتصفية يعيدان المنشور المطابق فقط (والمرفوض/المجدول بنفس الكلمة لا يظهران)', q.j.data.length === 1 && q.j.data[0].id === id1 && byType.j.data.some((x) => x.id === id1) && !wrongType.j.data.some((x) => x.id === id1) && inj.s === 200 && inj.j.data.length === anonAfter.j.data.length);

// AT-12 الأرشفة
const arch = await P(id1, 'archive', 'publisher');
const gone = (await call(null, 'GET', `/public/items?q=${encodeURIComponent(KW)}`)).j.data.length === 0 && (await call(null, 'GET', `/public/items/${slug1}`)).s === 404;
const stillMgr = (await call(T.manager, 'GET', `/portal/items/${id1}`)).s === 200 && (await call(T.publisher, 'GET', `/portal/items/${id1}`)).s === 200;
check('AT-12', 'المؤرشفة تختفي من العرض العام وتبقى للمخولين', arch.j?.data?.status === 'archived' && gone && stillMgr);

// AT-13 سجل التدقيق
const h = (await call(T.publisher, 'GET', `/portal/items/${id1}`)).j.data.history.sort((a, b) => a.id - b.id);
const seq = h.map((x) => x.action).join('>');
const wh = [await call(T.admin, 'POST', '/items/workflow_history', { content_id: id1, to_status: 'published', action: 'x' }), await call(T.admin, 'DELETE', `/items/workflow_history/${h[0].id}`), await call(T.repA, 'POST', '/items/workflow_history', {})];
check('AT-13', 'كل انتقال يسجل الفاعل والتاريخ والحالتين والملاحظة، والسجل غير قابل للتعديل', seq === 'submit>start_review>request_changes>submit>start_review>forward>approve>publish>archive' && h.every((x) => x.actor_id && x.created_at && x.to_status && 'from_status' in x) && wh.every((p) => p.s === 403), seq);

// AT-14 الأسرار
const secrets = [process.env.ADMIN_PASSWORD, ...Object.values(demo.accounts).map((a) => a.password), T.admin, T.manager].filter(Boolean);
const leaks = []; const scan = (d) => { for (const f of readdirSync(d)) { if (['.git', 'node_modules', '.demo-accounts.json', '.env'].includes(f)) continue; const p = join(d, f); if (statSync(p).isDirectory()) scan(p); else { const t = readFileSync(p, 'utf8'); if (secrets.some((s) => t.includes(s)) || /Bearer\s+eyJ|access_token["']?\s*[:=]\s*["']eyJ|(ADMIN|DB)_PASSWORD\s*=\s*[A-Za-z0-9!@#$%^&*_.\-]{8,}\s*$|(^|\n)SECRET\s*=\s*[A-Za-z0-9+\/=_\-]{32,}/i.test(t)) leaks.push(p); } } };
scan(ROOT);
check('AT-14', 'لا مفاتيح أو كلمات مرور أو رموز في ملفات المشروع (المرسلة إلى GitHub)', leaks.length === 0, leaks.join(','));

// AT-15 الاستعادة: يتحقق منها cms/ops (انظر تقرير الاختبارات)؛ هنا نتأكد من وجود السكربتات
check('AT-15', 'سكربتات النسخ الاحتياطي والاستعادة موجودة (الاستعادة الفعلية تُجرى بـ cms/ops/restore-test)', existsSync(join(ROOT, 'cms/ops/backup.ps1')) && existsSync(join(ROOT, 'cms/ops/restore.ps1')));

// AT-16 البيئة العامة لا تعتمد على localhost
const cfg = readFileSync(join(ROOT, 'assets/config.js'), 'utf8');
const run = (host, proto = 'https:') => { const w = { location: { hostname: host, protocol: proto } }; vm.runInNewContext(cfg, w); return w.NCDC_CONFIG.API_BASE; };
const others = ['index.html', 'assets/cms.js', 'portal/index.html'].filter((f) => existsSync(join(ROOT, f))).map((f) => readFileSync(join(ROOT, f), 'utf8'));
check('AT-16', 'GitHub Pages لا يتصل بـ localhost؛ والاتصال المحلي يعمل محلياً فقط', run('emadgtvone.github.io') === '' && run('localhost', 'http:') === 'http://localhost:8055' && !others.some((t) => /localhost|127\.0\.0\.1/.test(t)));

const pass = results.filter((r) => r.ok).length;
console.log(results.map((r) => `${r.ok ? '✔' : '✘'} ${r.id}  ${r.name}`).join('\n'));
console.log(`\nالنتيجة: ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
