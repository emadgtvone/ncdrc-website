// الاستخدام: node setup.mjs [--demo]
// المتغيرات: DIRECTUS_URL, ADMIN_EMAIL, ADMIN_PASSWORD  (تُقرأ من البيئة، لا تُحفظ في أي ملف مُرسل إلى GitHub)
// يعمل أكثر من مرة دون تكرار: ما هو موجود يُتخطى، والصلاحيات تُعاد كتابتها لتطابق التعريف.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const { NCDC_SECTIONS, NCDC_TYPES } = createRequire(import.meta.url)('../../assets/content-types.js');

const URL_ = (process.env.DIRECTUS_URL || 'http://localhost:8055').replace(/\/$/, '');
const DEMO = process.argv.includes('--demo');
let token;
const api = async (method, path, body, okMissing = false) => {
	const r = await fetch(URL_ + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body ? JSON.stringify(body) : undefined });
	if (r.status === 204) return null;
	const j = await r.json().catch(() => ({}));
	if (!r.ok) { if (okMissing && (r.status === 403 || r.status === 404)) return undefined; throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(j.errors || j)}`); }
	return j.data;
};
const exists = async (path) => (await api('GET', path, null, true)) !== undefined;

// ---------- مساعدات التعريف ----------
const pk = { field: 'id', type: 'integer', meta: { hidden: true, readonly: true, interface: 'input' }, schema: { is_primary_key: true, has_auto_increment: true } };
const fld = (field, type, o = {}) => ({ field, type, meta: { interface: o.i, options: o.opts, special: o.sp, required: !!o.req, readonly: !!o.ro, note: o.note, width: o.w || 'full', hidden: !!o.hide, display: o.display, display_options: o.dopts }, schema: { is_nullable: !o.req, default_value: o.def, is_unique: !!o.uniq, ...(o.len && { max_length: o.len }) } });
const choices = (arr) => ({ choices: arr.map(([value, text]) => ({ text, value })) });
const STATUS = [['draft', 'مسودة'], ['submitted', 'مرسلة'], ['in_review', 'قيد المراجعة'], ['changes_requested', 'مطلوبة التعديلات'], ['pending_approval', 'بانتظار الاعتماد'], ['approved', 'معتمدة'], ['published', 'منشورة'], ['rejected', 'مرفوضة'], ['archived', 'مؤرشفة']];

const COLLECTIONS = [
	{ collection: 'organizations', meta: { icon: 'domain', note: 'الجهات الأعضاء', display_template: '{{name_ar}}' }, fields: [pk,
		fld('name_ar', 'string', { i: 'input', req: true, len: 255 }), fld('name_en', 'string', { i: 'input', len: 255 }),
		fld('code', 'string', { i: 'input', req: true, uniq: true, len: 50, note: 'رمز فريد للجهة' }),
		fld('logo', 'uuid', { i: 'file-image' }), fld('is_active', 'boolean', { i: 'boolean', def: true })] },
	{ collection: 'categories', meta: { icon: 'category', note: 'التصنيفات', display_template: '{{name_ar}}' }, fields: [pk,
		fld('name_ar', 'string', { i: 'input', req: true, len: 255 }), fld('name_en', 'string', { i: 'input', len: 255 }),
		fld('parent_id', 'integer', { i: 'select-dropdown-m2o', sp: ['m2o'] }), fld('is_active', 'boolean', { i: 'boolean', def: true })] },
	{ collection: 'tags', meta: { icon: 'sell', display_template: '{{name_ar}}' }, fields: [pk,
		fld('name_ar', 'string', { i: 'input', req: true, len: 100 }), fld('name_en', 'string', { i: 'input', len: 100 })] },
	{ collection: 'content_items', meta: { icon: 'article', note: 'المواد: أخبار، قرارات، تقارير...', display_template: '{{title}}', archive_field: null }, fields: [pk,
		fld('status', 'string', { i: 'select-dropdown', opts: choices(STATUS), def: 'draft', ro: true, len: 30, note: 'تتغير عبر مسار سير العمل فقط', display: 'labels' }),
		fld('title', 'string', { i: 'input', req: true, len: 500 }), fld('title_en', 'string', { i: 'input', len: 500 }),
		fld('slug', 'string', { i: 'input', ro: true, uniq: true, len: 190 }),
		fld('section', 'string', { i: 'select-dropdown', req: true, len: 40, opts: choices(NCDC_SECTIONS.map((s) => [s, s])) }),
		fld('content_type', 'string', { i: 'select-dropdown', req: true, len: 40, opts: choices(NCDC_TYPES.map((t) => [t[0], t[2]])) }),
		fld('language', 'string', { i: 'select-dropdown', def: 'ar', len: 10, opts: choices([['ar', 'العربية'], ['en', 'English'], ['both', 'ثنائي اللغة']]) }),
		fld('summary', 'text', { i: 'input-multiline' }), fld('summary_en', 'text', { i: 'input-multiline' }),
		fld('body', 'text', { i: 'input-multiline', note: 'نص عادي بفقرات' }), fld('body_en', 'text', { i: 'input-multiline' }),
		fld('event_date', 'date', { i: 'datetime' }), fld('published_at', 'timestamp', { i: 'datetime', ro: true }),
		fld('organization_id', 'integer', { i: 'select-dropdown-m2o', sp: ['m2o'], req: true, opts: { template: '{{name_ar}}' } }),
		fld('category_id', 'integer', { i: 'select-dropdown-m2o', sp: ['m2o'], opts: { template: '{{name_ar}}' } }),
		fld('created_by', 'uuid', { i: 'select-dropdown-m2o', sp: ['user-created'], ro: true }),
		fld('created_at', 'timestamp', { i: 'datetime', sp: ['date-created'], ro: true }),
		fld('approved_by', 'uuid', { i: 'select-dropdown-m2o', ro: true }), fld('approved_at', 'timestamp', { i: 'datetime', ro: true })] },
	{ collection: 'content_tags', meta: { icon: 'import_export', hidden: true }, fields: [pk, fld('content_id', 'integer', { hide: true }), fld('tag_id', 'integer', { hide: true })] },
	{ collection: 'content_media', meta: { icon: 'perm_media', note: 'الصور والمرفقات' }, fields: [pk,
		fld('content_id', 'integer', { i: 'select-dropdown-m2o', sp: ['m2o'], req: true }), fld('directus_file_id', 'uuid', { i: 'file', req: true }),
		fld('media_role', 'string', { i: 'select-dropdown', def: 'gallery', len: 20, opts: choices([['main_image', 'الصورة الرئيسية'], ['gallery', 'معرض'], ['attachment', 'مرفق'], ['video', 'فيديو']]) }),
		fld('caption', 'string', { i: 'input', len: 500 }), fld('alt_text', 'string', { i: 'input', len: 500 }),
		fld('external_url', 'string', { i: 'input', len: 1000, note: 'رابط فيديو خارجي (https فقط)' }), fld('sort', 'integer', { i: 'input' })] },
	{ collection: 'workflow_history', meta: { icon: 'history', note: 'سجل التدقيق: للقراءة فقط' }, fields: [pk,
		fld('content_id', 'integer', { req: true }), fld('from_status', 'string', { len: 30 }), fld('to_status', 'string', { len: 30 }),
		fld('action', 'string', { len: 30 }), fld('actor_id', 'uuid'), fld('note', 'text'),
		fld('created_at', 'timestamp', { sp: ['date-created'], i: 'datetime' })] },
];

const REL = (collection, field, related, o = {}) => ({ collection, field, related_collection: related, meta: { one_field: o.one ?? null, junction_field: o.junction ?? null, sort_field: o.sort ?? null }, schema: { on_delete: o.del || 'RESTRICT' } });
const RELATIONS = [
	REL('categories', 'parent_id', 'categories', { del: 'SET NULL' }),
	REL('organizations', 'logo', 'directus_files', { del: 'SET NULL', one: 'org_logo_of' }),
	REL('content_items', 'organization_id', 'organizations'),
	REL('content_items', 'category_id', 'categories', { del: 'SET NULL' }),
	REL('content_items', 'created_by', 'directus_users', { del: 'SET NULL' }),
	REL('content_items', 'approved_by', 'directus_users', { del: 'SET NULL' }),
	REL('content_tags', 'content_id', 'content_items', { one: 'tag_links', junction: 'tag_id', del: 'CASCADE' }),
	REL('content_tags', 'tag_id', 'tags', { junction: 'content_id', del: 'CASCADE' }),
	REL('content_media', 'content_id', 'content_items', { one: 'media', del: 'CASCADE', sort: 'sort' }),
	REL('content_media', 'directus_file_id', 'directus_files', { one: 'content_media', del: 'CASCADE' }),
	REL('workflow_history', 'content_id', 'content_items', { one: 'history', del: 'CASCADE' }),
	REL('workflow_history', 'actor_id', 'directus_users', { del: 'SET NULL' }),
	REL('directus_users', 'organization_id', 'organizations', { del: 'SET NULL' }),
];
const ALIASES = [
	['content_items', { field: 'tag_links', type: 'alias', meta: { special: ['o2m'], interface: 'list-o2m', options: { enableCreate: true, enableSelect: false } }, schema: null }],
	['content_items', { field: 'media', type: 'alias', meta: { special: ['o2m'], interface: 'list-o2m', options: { enableCreate: true, enableSelect: false } }, schema: null }],
	['content_items', { field: 'history', type: 'alias', meta: { special: ['o2m'], interface: 'list-o2m', readonly: true }, schema: null }],
	['directus_files', { field: 'content_media', type: 'alias', meta: { special: ['o2m'], hidden: true }, schema: null }],
	['directus_files', { field: 'org_logo_of', type: 'alias', meta: { special: ['o2m'], hidden: true }, schema: null }],
];

// ---------- الأدوار والصلاحيات ----------
// قيود النواة المجانية في Directus 12.7.0 (مقروءة من DIRECTUS_CORE_LICENSE):
//  - 3 مقاعد فقط لمستخدمي الواجهة (Studio) تشمل المدير التقني  -> مستخدمو المحتوى "API فقط" (app_access=false) ولا يستهلكون مقاعد.
//  - قواعد الصلاحيات المخصصة معطلة                              -> لا صلاحيات مباشرة لهذه الأدوار؛ كل التفويض في extension: ncdc-portal.
//  - الزائر العام بلا صلاحيات                                    -> القراءة العامة عبر extension: ncdc-public فقط.
const POLICIES = { public: [], rep: [], mgr: [], pub: [] };
const ROLES = [
	['Entity Representative', 'ممثل الجهة', 'rep', 'supervised_user_circle'],
	['Content Manager', 'مدير المحتوى', 'mgr', 'rate_review'],
	['Authorized Publisher', 'المسؤول المعتمد', 'pub', 'verified'],
];

const main = async () => {
	const login = await fetch(URL_ + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }) });
	if (!login.ok) throw new Error('فشل تسجيل دخول المدير التقني: تحقق من ADMIN_EMAIL و ADMIN_PASSWORD');
	token = (await login.json()).data.access_token;

	for (const c of COLLECTIONS) {
		if (await exists(`/collections/${c.collection}`)) { console.log('= موجودة', c.collection); continue; }
		await api('POST', '/collections', { collection: c.collection, meta: c.meta, schema: {}, fields: c.fields });
		console.log('+ أُنشئت', c.collection);
	}
	if (!(await exists('/fields/directus_users/organization_id'))) await api('POST', '/fields/directus_users', fld('organization_id', 'integer', { i: 'select-dropdown-m2o', sp: ['m2o'], opts: { template: '{{name_ar}}' }, note: 'الجهة التي ينتمي إليها المستخدم' }));
	for (const r of RELATIONS) {
		if (await exists(`/relations/${r.collection}/${r.field}`)) continue;
		await api('POST', '/relations', r); console.log('+ علاقة', r.collection, '->', r.related_collection);
	}
	for (const [coll, f] of ALIASES) {
		if (await exists(`/fields/${coll}/${f.field}`)) continue;
		await api('POST', `/fields/${coll}`, f).catch((e) => console.log('~ تخطي حقل', coll, f.field, String(e.message).slice(0, 90)));
	}

	// سياسة الزائر العام
	const acc = await api('GET', '/access?filter[role][_null]=true&filter[user][_null]=true&fields=policy');
	await setPerms(acc[0].policy, POLICIES.public, 'public');

	const roleIds = {};
	for (const [name, ar, key, icon] of ROLES) {
		let role = (await api('GET', `/roles?filter[name][_eq]=${encodeURIComponent(name)}&fields=id`))[0];
		if (!role) role = await api('POST', '/roles', { name, icon, description: ar });
		let pol = (await api('GET', `/policies?filter[name][_eq]=${encodeURIComponent(name + ' Policy')}&fields=id`))[0];
		if (!pol) pol = await api('POST', '/policies', { name: name + ' Policy', icon, description: ar, admin_access: false, app_access: false });
		const link = await api('GET', `/access?filter[role][_eq]=${role.id}&filter[policy][_eq]=${pol.id}&fields=id`);
		if (!link.length) await api('POST', '/access', { role: role.id, policy: pol.id });
		await setPerms(pol.id, POLICIES[key], key);
		roleIds[key] = role.id;
	}

	if (DEMO) await demo(roleIds);
	console.log('\nاكتمل الإعداد.');
};

async function setPerms(policy, list, label) {
	const old = await api('GET', `/permissions?filter[policy][_eq]=${policy}&fields=id&limit=-1`);
	if (old.length) await api('DELETE', '/permissions', old.map((o) => o.id));
	if (list.length) await api('POST', '/permissions', list.map((p) => ({ ...p, policy })));
	console.log(`+ صلاحيات ${label}: ${list.length} قاعدة`);
}

async function demo(roleIds) {
	const orgs = {};
	for (const [code, ar, en] of [['DEMO-A', 'الجهة التجريبية (أ)', 'Demo Entity A'], ['DEMO-B', 'الجهة التجريبية (ب)', 'Demo Entity B']]) {
		let o = (await api('GET', `/items/organizations?filter[code][_eq]=${code}`))[0];
		if (!o) o = await api('POST', '/items/organizations', { name_ar: ar, name_en: en, code, is_active: true });
		orgs[code] = o.id;
	}
	if (!(await api('GET', '/items/categories?limit=1')).length) await api('POST', '/items/categories', [{ name_ar: 'عام', name_en: 'General', is_active: true }, { name_ar: 'التدريب', name_en: 'Training', is_active: true }]);
	const pw = () => randomBytes(12).toString('base64url') + 'Aa1!';
	const accounts = {};
	for (const [key, role, org, email] of [['repA', 'rep', 'DEMO-A', 'rep-a@demo.example.com'], ['repB', 'rep', 'DEMO-B', 'rep-b@demo.example.com'], ['manager', 'mgr', null, 'manager@demo.example.com'], ['publisher', 'pub', null, 'publisher@demo.example.com']]) {
		const password = pw();
		const u = (await api('GET', `/users?filter[email][_eq]=${email}&fields=id`))[0];
		if (u) await api('PATCH', `/users/${u.id}`, { password, role: roleIds[role], organization_id: org ? orgs[org] : null });
		else await api('POST', '/users', { email, password, role: roleIds[role], first_name: key, status: 'active', organization_id: org ? orgs[org] : null });
		accounts[key] = { email, password };
	}
	writeFileSync(new URL('../.demo-accounts.json', import.meta.url), JSON.stringify({ url: URL_, accounts, orgs }, null, 2), { mode: 0o600 });
	console.log('+ حسابات الاختبار حُفظت في cms/.demo-accounts.json (ملف خارج GitHub)');
}

main().catch((e) => { console.error('خطأ:', e.message); process.exit(1); });
