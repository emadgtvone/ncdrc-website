// واجهة بوابة العمل: /portal/*
// كل التفويض هنا (دور + جهة + حالة). لا يملك مستخدمو المحتوى أي صلاحية مباشرة على مجموعات Directus.
const ROLE_KEYS = { 'Entity Representative': 'rep', 'Content Manager': 'mgr', 'Authorized Publisher': 'pub' };
const EDITABLE = ['draft', 'changes_requested'], REVIEW = ['submitted', 'in_review'];
const VISIBLE = { rep: null, mgr: { _neq: 'draft' }, pub: { _in: ['pending_approval', 'approved', 'published', 'rejected', 'archived'] } };
const EDIT_FIELDS = ['title', 'title_en', 'section', 'content_type', 'language', 'summary', 'summary_en', 'body', 'body_en', 'event_date', 'category_id'];
const MAX = { title: 500, summary: 3000, body: 200000 };
const MAX_FILE = 15 * 1024 * 1024;
const SIGS = { 'image/png': [0x89, 0x50, 0x4e, 0x47], 'image/jpeg': [0xff, 0xd8, 0xff], 'application/pdf': [0x25, 0x50, 0x44, 0x46], 'image/webp': [0x52, 0x49, 0x46, 0x46] };

export const TRANSITIONS = {
	submit:            { from: ['draft', 'changes_requested'], to: 'submitted',         role: 'rep' },
	start_review:      { from: ['submitted'],                  to: 'in_review',         role: 'mgr' },
	request_changes:   { from: ['in_review'],                  to: 'changes_requested', role: 'mgr', note: true },
	forward:           { from: ['in_review'],                  to: 'pending_approval',  role: 'mgr' },
	approve:           { from: ['pending_approval'],           to: 'approved',          role: 'pub' },
	reject:            { from: ['pending_approval'],           to: 'rejected',          role: 'pub', note: true },
	return_for_review: { from: ['pending_approval'],           to: 'in_review',         role: 'pub', note: true },
	publish:           { from: ['approved'],                   to: 'published',         role: 'pub' },
	unpublish:         { from: ['published'],                  to: 'approved',          role: 'pub', note: true },
	archive:           { from: ['published', 'approved', 'rejected'], to: 'archived',   role: 'pub' },
};

class HttpError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const E = (s, c, m) => new HttpError(s, c, m);
const str = (v, max, name) => { if (v == null) return null; if (typeof v !== 'string' || v.length > max) throw E(422, 'INVALID_FIELD', `الحقل غير صالح: ${name}`); return v; };

export default {
	id: 'portal',
	handler: (router, { services, getSchema, database, logger }) => {
		const S = async (c, knex) => new services.ItemsService(c, { schema: await getSchema(), accountability: null, ...(knex && { knex }) });

		const route = (method, path, fn) => router[method](path, async (req, res) => {
			try {
				const acc = req.accountability;
				if (!acc?.user) throw E(401, 'UNAUTHORIZED', 'يلزم تسجيل الدخول.');
				const users = new services.UsersService({ schema: await getSchema(), accountability: null });
				const u = await users.readOne(acc.user, { fields: ['id', 'email', 'first_name', 'last_name', 'organization_id', 'role.name'] });
				const me = { id: u.id, email: u.email, name: [u.first_name, u.last_name].filter(Boolean).join(' '), org: u.organization_id ?? null, role: ROLE_KEYS[u.role?.name] ?? null };
				if (!me.role) throw E(403, 'FORBIDDEN', 'هذا الحساب غير مخول باستخدام بوابة العمل.');
				if (me.role === 'rep' && !me.org) throw E(403, 'FORBIDDEN', 'حساب ممثل الجهة غير مرتبط بجهة.');
				res.set('Cache-Control', 'no-store');
				await fn(req, res, me);
			} catch (e) {
				if (e instanceof HttpError) return res.status(e.status).json({ errors: [{ message: e.message, extensions: { code: e.code } }] });
				logger.error(e, 'portal'); res.status(500).json({ errors: [{ message: 'تعذر تنفيذ الطلب.', extensions: { code: 'INTERNAL_ERROR' } }] });
			}
		});

		// نطاق ما يراه المستخدم
		const scope = (me) => me.role === 'rep' ? { organization_id: { _eq: me.org } } : { status: VISIBLE[me.role] };
		const load = async (id, me) => {
			if (!/^\d{1,9}$/.test(id)) throw E(404, 'NOT_FOUND', 'المادة غير موجودة.');
			const rows = await (await S('content_items')).readByQuery({ filter: { _and: [{ id: { _eq: Number(id) } }, scope(me)] }, fields: ['*', 'media.*', 'history.*'], limit: 1 });
			if (!rows.length) throw E(404, 'NOT_FOUND', 'المادة غير موجودة.');   // لا كشف لوجود مواد الجهات الأخرى
			return rows[0];
		};
		const canEdit = (it, me) => (me.role === 'rep' && EDITABLE.includes(it.status)) || (me.role === 'mgr' && REVIEW.includes(it.status));
		const pick = (b) => {
			const o = {};
			for (const k of EDIT_FIELDS) if (k in (b ?? {})) o[k] = b[k];
			for (const k of ['title', 'title_en']) if (k in o) o[k] = str(o[k], MAX.title, k);
			for (const k of ['summary', 'summary_en']) if (k in o) o[k] = str(o[k], MAX.summary, k);
			for (const k of ['body', 'body_en']) if (k in o) o[k] = str(o[k], MAX.body, k);
			for (const k of ['section', 'content_type', 'language']) if (k in o && !/^[a-z_]{1,40}$/.test(o[k] ?? '')) throw E(422, 'INVALID_FIELD', `الحقل غير صالح: ${k}`);
			if ('event_date' in o && o.event_date && !/^\d{4}-\d{2}-\d{2}$/.test(o.event_date)) throw E(422, 'INVALID_FIELD', 'تاريخ الحدث غير صالح.');
			if ('category_id' in o && o.category_id != null && !Number.isInteger(o.category_id)) throw E(422, 'INVALID_FIELD', 'التصنيف غير صالح.');
			return o;
		};

		route('get', '/me', async (_q, res, me) => res.json({ data: me }));

		route('get', '/lookups', async (_q, res, me) => {
			const orgs = await (await S('organizations')).readByQuery({ filter: me.role === 'rep' ? { id: { _eq: me.org } } : { is_active: { _eq: true } }, fields: ['id', 'name_ar', 'name_en', 'code'], limit: -1 });
			const categories = await (await S('categories')).readByQuery({ filter: { is_active: { _eq: true } }, fields: ['id', 'name_ar', 'name_en'], limit: -1 });
			res.json({ data: { organizations: orgs, categories } });
		});

		route('get', '/items', async (req, res, me) => {
			const f = [scope(me)];
			if (/^[a-z_]{1,30}$/.test(req.query.status ?? '')) f.push({ status: { _eq: req.query.status } });
			const limit = Math.min(Number(req.query.limit) || 25, 100), page = Number(req.query.page) || 1;
			const data = await (await S('content_items')).readByQuery({ filter: { _and: f }, fields: ['id', 'title', 'status', 'section', 'content_type', 'organization_id', 'created_at', 'published_at'], sort: ['-id'], limit, page });
			res.json({ data, meta: { page, limit } });
		});

		route('get', '/items/:id', async (req, res, me) => res.json({ data: await load(req.params.id, me) }));

		route('post', '/items', async (req, res, me) => {
			if (me.role !== 'rep') throw E(403, 'FORBIDDEN', 'إنشاء المواد مقصور على ممثل الجهة.');
			const o = pick(req.body);
			if (!o.title?.trim() || !o.section || !o.content_type) throw E(422, 'INCOMPLETE', 'العنوان والقسم والنوع مطلوبة.');
			const id = await (await S('content_items')).createOne({ language: 'ar', ...o, status: 'draft', organization_id: me.org, created_by: me.id, slug: `item-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` });
			await (await S('content_items')).updateOne(id, { created_by: me.id });
			res.status(201).json({ data: await load(String(id), me) });
		});

		route('patch', '/items/:id', async (req, res, me) => {
			const it = await load(req.params.id, me);
			if (!canEdit(it, me)) throw E(403, 'FORBIDDEN', 'لا يمكن تعديل المادة في حالتها الحالية.');
			const o = pick(req.body);
			if (Object.keys(o).length) await (await S('content_items')).updateOne(it.id, o);
			res.json({ data: await load(req.params.id, me) });
		});

		route('delete', '/items/:id', async (req, res, me) => {
			const it = await load(req.params.id, me);
			if (!(me.role === 'rep' && it.status === 'draft')) throw E(403, 'FORBIDDEN', 'يمكن حذف المسودات فقط وبواسطة ممثل الجهة.');
			await (await S('content_items')).deleteOne(it.id);
			res.status(204).end();
		});

		// الرفع: JSON { filename, type, data (base64) }؛ يتحقق من النوع والحجم والتوقيع الثنائي
		route('post', '/upload', async (req, res, me) => {
			if (me.role === 'pub') throw E(403, 'FORBIDDEN', 'غير مسموح.');
			const { filename, type, data } = req.body ?? {};
			if (!SIGS[type] || typeof data !== 'string' || typeof filename !== 'string') throw E(422, 'INVALID_FILE', 'نوع الملف غير مسموح (صور PNG/JPEG/WebP أو PDF).');
			const buf = Buffer.from(data, 'base64');
			if (!buf.length || buf.length > MAX_FILE) throw E(422, 'INVALID_FILE', 'حجم الملف غير مقبول (الحد الأقصى 15 ميجابايت).');
			if (!SIGS[type].every((b, i) => buf[i] === b)) throw E(422, 'INVALID_FILE', 'محتوى الملف لا يطابق نوعه.');
			const { Readable } = await import('node:stream');
			const files = new services.FilesService({ schema: await getSchema(), accountability: null });
			const id = await files.uploadOne(Readable.from(buf), { filename_download: filename.replace(/[^\w.\-\u0600-\u06FF ]/g, '_').slice(0, 120), type, storage: process.env.STORAGE_LOCATIONS?.split(',')[0]?.trim() || 'local', uploaded_by: me.id });
			await files.updateOne(id, { uploaded_by: me.id });   // Directus يتجاهل uploaded_by عند الرفع بلا هوية
			res.status(201).json({ data: { id } });
		});

		route('post', '/items/:id/media', async (req, res, me) => {
			const it = await load(req.params.id, me);
			if (!canEdit(it, me)) throw E(403, 'FORBIDDEN', 'لا يمكن تعديل المادة في حالتها الحالية.');
			const b = req.body ?? {};
			if (!['main_image', 'gallery', 'attachment', 'video'].includes(b.media_role)) throw E(422, 'INVALID_FIELD', 'دور الوسيط غير صالح.');
			if (b.external_url && !/^https:\/\/[^\s]+$/.test(b.external_url)) throw E(422, 'INVALID_FIELD', 'رابط الفيديو يجب أن يبدأ بـ https.');
			if (!b.directus_file_id && !b.external_url) throw E(422, 'INCOMPLETE', 'ملف أو رابط مطلوب.');
			if (b.directus_file_id) {
				if (!/^[0-9a-f-]{36}$/i.test(b.directus_file_id)) throw E(422, 'INVALID_FIELD', 'معرف الملف غير صالح.');
				const f = await new services.FilesService({ schema: await getSchema(), accountability: null }).readOne(b.directus_file_id, { fields: ['uploaded_by'] }).catch(() => null);
				if (!f || f.uploaded_by !== me.id) throw E(403, 'FORBIDDEN', 'الملف غير تابع لك.');
			}
			if (b.media_role === 'main_image') { const old = (it.media ?? []).filter((m) => m.media_role === 'main_image').map((m) => m.id); if (old.length) await (await S('content_media')).deleteMany(old); }
			const id = await (await S('content_media')).createOne({ content_id: it.id, media_role: b.media_role, directus_file_id: b.directus_file_id ?? null, external_url: b.external_url ?? null, caption: str(b.caption, 500, 'caption'), alt_text: str(b.alt_text, 500, 'alt_text') });
			res.status(201).json({ data: { id } });
		});

		route('delete', '/items/:id/media/:mid', async (req, res, me) => {
			const it = await load(req.params.id, me);
			if (!canEdit(it, me)) throw E(403, 'FORBIDDEN', 'لا يمكن تعديل المادة في حالتها الحالية.');
			const m = (it.media ?? []).find((x) => String(x.id) === req.params.mid);
			if (!m) throw E(404, 'NOT_FOUND', 'الوسيط غير موجود.');
			await (await S('content_media')).deleteOne(m.id);
			res.status(204).end();
		});

		// سير العمل: المسار الوحيد لتغيير الحالة
		route('post', '/items/:id/:action', async (req, res, me) => {
			const t = TRANSITIONS[req.params.action];
			if (!t) throw E(400, 'INVALID_ACTION', 'إجراء غير معروف.');
			if (me.role !== t.role) throw E(403, 'FORBIDDEN', 'دورك لا يسمح بهذا الإجراء.');
			const it = await load(req.params.id, me);
			if (!t.from.includes(it.status)) throw E(409, 'INVALID_TRANSITION', `لا يمكن تنفيذ هذا الإجراء من الحالة الحالية (${it.status}).`);
			const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 2000) : '';
			if (t.note && !note) throw E(422, 'NOTE_REQUIRED', 'الملاحظة أو السبب إلزامي لهذا الإجراء.');
			if (req.params.action === 'submit' && (!it.title?.trim() || !(it.summary?.trim() || it.body?.trim()) || !it.section || !it.content_type)) throw E(422, 'INCOMPLETE', 'يجب استكمال العنوان والقسم والنوع والملخص أو النص قبل الإرسال.');
			const patch = { status: t.to };
			if (req.params.action === 'approve') Object.assign(patch, { approved_by: me.id, approved_at: new Date().toISOString() });
			if (req.params.action === 'publish') {
				const at = req.body?.publish_at ? new Date(req.body.publish_at) : new Date(Math.floor(Date.now() / 1000) * 1000);   // MySQL يقرّب أجزاء الثانية للأعلى
				if (Number.isNaN(at.getTime())) throw E(422, 'BAD_DATE', 'تاريخ النشر غير صالح.');
				patch.published_at = at.toISOString();
			}
			await database.transaction(async (trx) => {
				await (await S('content_items', trx)).updateOne(it.id, patch);
				await (await S('workflow_history', trx)).createOne({ content_id: it.id, from_status: it.status, to_status: t.to, action: req.params.action, actor_id: me.id, note: note || null });
			});
			res.json({ data: { id: it.id, status: t.to, ...(patch.published_at && { published_at: patch.published_at }) } });
		});
	},
};
