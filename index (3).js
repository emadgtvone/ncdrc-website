// طبقة العزل والحماية الخادمية.
// السبب: النواة المجانية في Directus 12.7 تمنع "قواعد الصلاحيات المخصصة" (فلاتر الصفوف/تقييد الحقول)،
// فتمنح الصلاحيات على مستوى المجموعة فقط، ويُفرض العزل هنا بالشيفرة (قابلة للمراجعة والتسليم).
// أي طلب يحمل accountability يُقيَّد. مسار workflow والمسار العام يستخدمان accountability = null عمداً.
import { createError } from '@directus/errors';

const Forbidden = createError('FORBIDDEN', 'غير مسموح بهذا الإجراء على هذه المادة.', 403);
const PROTECTED = ['status', 'approved_by', 'approved_at', 'published_at', 'organization_id', 'created_by', 'created_at', 'slug'];
const ROLE_KEYS = { 'Entity Representative': 'rep', 'Content Manager': 'mgr', 'Authorized Publisher': 'pub' };
const EDITABLE = ['draft', 'changes_requested'];   // ما يستطيع ممثل الجهة تعديله
const REVIEW = ['submitted', 'in_review'];          // ما يستطيع مدير المحتوى تعديله
const PUB_VISIBLE = ['pending_approval', 'approved', 'published', 'rejected', 'archived'];

const makeSlug = (title = '') => {
	const latin = String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
	return `${latin || 'item'}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
};
const and = (a, b) => (a && Object.keys(a).length ? { _and: [a, b] } : b);
const NONE = { id: { _null: true } };

export default ({ filter }, { services, getSchema }) => {
	// هوية المستخدم: دور + جهة. المدير التقني (admin) لا يخضع لعزل الجهات لكنه لا يغيّر الحالة.
	const scopeOf = async (acc) => {
		if (!acc || acc.admin) return { admin: !!acc?.admin };
		if (!acc.user) return { role: null };
		const users = new services.UsersService({ schema: await getSchema(), accountability: null });
		const u = await users.readOne(acc.user, { fields: ['organization_id', 'role.name'] });
		return { role: ROLE_KEYS[u.role?.name] ?? null, org: u.organization_id ?? null, user: acc.user };
	};
	const sudo = async (collection) => new services.ItemsService(collection, { schema: await getSchema(), accountability: null });

	// ---------- القراءة: حقن مرشح الجهة/الحالة في كل استعلام ----------
	const itemFilter = (s) => s.role === 'rep' ? (s.org ? { organization_id: { _eq: s.org } } : NONE)
		: s.role === 'mgr' ? { status: { _neq: 'draft' } }
		: s.role === 'pub' ? { status: { _in: PUB_VISIBLE } } : NONE;
	const viaParent = (s) => { const f = itemFilter(s); return f === NONE ? NONE : { content_id: f }; };
	const addFilter = (name, build) => filter(name, async (query, _m, ctx) => {
		const s = await scopeOf(ctx.accountability);
		if (s.admin || !ctx.accountability) return query;
		const extra = build(s, ctx.accountability);
		return extra ? { ...query, filter: and(query.filter, extra) } : query;
	});
	addFilter('content_items.items.query', (s) => itemFilter(s));
	for (const c of ['content_media', 'content_tags', 'workflow_history']) addFilter(`${c}.items.query`, (s) => viaParent(s));
	addFilter('organizations.items.query', (s) => (s.role === 'rep' ? (s.org ? { id: { _eq: s.org } } : NONE) : null));
	addFilter('files.query', (s, acc) => {
		const mine = { uploaded_by: { _eq: acc.user } };
		if (s.role === 'rep') return mine;
		if (s.role === 'mgr' || s.role === 'pub') return { _or: [mine, { content_media: { content_id: itemFilter(s) } }] };
		return NONE;
	});

	// ---------- الكتابة ----------
	const assertWritable = async (s, ids) => {
		if (s.admin) return;
		if (!ids.length) throw new Forbidden();
		const rows = await (await sudo('content_items')).readMany(ids, { fields: ['id', 'status', 'organization_id'] });
		if (rows.length !== new Set(ids).size) throw new Forbidden();
		const ok = (r) => (s.role === 'rep' && s.org && r.organization_id === s.org && EDITABLE.includes(r.status)) || (s.role === 'mgr' && REVIEW.includes(r.status));
		if (!rows.every(ok)) throw new Forbidden();
	};

	filter('content_items.items.create', async (payload, _m, ctx) => {
		const acc = ctx.accountability; if (!acc) return payload;
		const s = await scopeOf(acc);
		if (!s.admin && s.role !== 'rep') throw new Forbidden();
		payload.status = 'draft';
		for (const k of ['approved_by', 'approved_at', 'published_at', 'created_at']) delete payload[k];
		payload.created_by = acc.user;
		if (!s.admin) { if (!s.org) throw new Forbidden(); payload.organization_id = s.org; }
		payload.slug = makeSlug(payload.title);
		return payload;
	});
	filter('content_items.items.update', async (payload, meta, ctx) => {
		if (!ctx.accountability) return payload;
		for (const k of PROTECTED) if (k in payload) throw new Forbidden();
		await assertWritable(await scopeOf(ctx.accountability), meta.keys ?? []);
		return payload;
	});
	filter('content_items.items.delete', async (keys, _m, ctx) => {
		if (!ctx.accountability) return keys;
		const s = await scopeOf(ctx.accountability);
		if (s.admin) return keys;
		const rows = await (await sudo('content_items')).readMany(keys, { fields: ['id', 'status', 'organization_id'] });
		if (!(s.role === 'rep' && rows.length === keys.length && rows.every((r) => r.organization_id === s.org && r.status === 'draft'))) throw new Forbidden();
		return keys;
	});

	for (const c of ['content_media', 'content_tags']) {
		filter(`${c}.items.create`, async (payload, _m, ctx) => {
			if (!ctx.accountability) return payload;
			await assertWritable(await scopeOf(ctx.accountability), payload.content_id ? [payload.content_id] : []);
			return payload;
		});
		for (const ev of ['update', 'delete']) {
			filter(`${c}.items.${ev}`, async (arg, meta, ctx) => {
				if (!ctx.accountability) return arg;
				const keys = ev === 'update' ? meta.keys ?? [] : arg;
				const rows = keys.length ? await (await sudo(c)).readMany(keys, { fields: ['id', 'content_id'] }) : [];
				if (rows.length !== keys.length) throw new Forbidden();
				if (ev === 'update' && 'content_id' in arg) throw new Forbidden();
				await assertWritable(await scopeOf(ctx.accountability), [...new Set(rows.map((r) => r.content_id))]);
				return arg;
			});
		}
	}

	// سجل التدقيق: لا يكتبه أحد عبر API أو الواجهة
	for (const ev of ['create', 'update', 'delete']) {
		filter(`workflow_history.items.${ev}`, async (arg, _m, ctx) => { if (ctx.accountability) throw new Forbidden(); return arg; });
	}
	// ملفات ممثل الجهة: لا تعديل/حذف إلا لملفاته
	for (const ev of ['update', 'delete']) {
		filter(`files.${ev}`, async (arg, meta, ctx) => {
			const s = await scopeOf(ctx.accountability);
			if (!ctx.accountability || s.admin) return arg;
			const keys = ev === 'update' ? meta.keys ?? [] : arg;
			const files = new services.FilesService({ schema: await getSchema(), accountability: null });
			const rows = await files.readMany(keys, { fields: ['id', 'uploaded_by'] });
			if (s.role === 'pub' || rows.length !== keys.length || !rows.every((r) => r.uploaded_by === ctx.accountability.user)) throw new Forbidden();
			return arg;
		});
	}
};
