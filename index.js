// GET /public/lookups | /public/items | /public/items/:slug | /public/gallery | /public/assets/:id
// كل الاستعلامات هنا بمرشح ثابت: status = published و published_at <= الآن. لا يمر أي مرشح من الزائر إلى حقل الحالة.
// مرشح علاقة مسطّح (يتجنب _and المتداخلة داخل حقل علاقة لأنها لا تُطبَّق كما يُتوقع في هذا الإصدار)
const VIA = (rel) => ({ _and: [{ [rel]: { status: { _eq: 'published' } } }, { [rel]: { published_at: { _lte: new Date().toISOString() } } }] });
const LIVE = () => ({ _and: [{ status: { _eq: 'published' } }, { published_at: { _lte: new Date().toISOString() } }] });
const LIST_FIELDS = ['id', 'title', 'title_en', 'slug', 'section', 'content_type', 'language', 'summary', 'summary_en', 'event_date', 'published_at', 'organization_id', 'category_id', 'media.media_role', 'media.directus_file_id', 'media.alt_text', 'media.caption', 'media.sort'];
const ITEM_FIELDS = [...LIST_FIELDS, 'body', 'body_en', 'media.external_url', 'tag_links.tag_id.id', 'tag_links.tag_id.name_ar', 'tag_links.tag_id.name_en'];
const SAFE = /^[a-z_]{1,40}$/;
const int = (v) => (/^\d{1,9}$/.test(String(v ?? '')) ? Number(v) : null);

export default {
	id: 'public',
	handler: (router, { services, getSchema, logger }) => {
		const svc = async (c) => new services.ItemsService(c, { schema: await getSchema(), accountability: null });
		const wrap = (fn) => async (req, res) => {
			try { res.set('Cache-Control', 'public, max-age=30'); await fn(req, res); }
			catch (e) { logger.error(e, 'public endpoint'); res.status(500).json({ errors: [{ message: 'تعذر تحميل المحتوى.', extensions: { code: 'INTERNAL_ERROR' } }] }); }
		};

		router.get('/lookups', wrap(async (_req, res) => {
			const [organizations, categories] = await Promise.all([
				(await svc('organizations')).readByQuery({ filter: { is_active: { _eq: true } }, fields: ['id', 'name_ar', 'name_en', 'code'], limit: -1 }),
				(await svc('categories')).readByQuery({ filter: { is_active: { _eq: true } }, fields: ['id', 'name_ar', 'name_en', 'parent_id'], limit: -1 }),
			]);
			res.json({ data: { organizations, categories } });
		}));

		router.get('/items', wrap(async (req, res) => {
			const q = req.query, f = [LIVE()];
			if (SAFE.test(q.section ?? '')) f.push({ section: { _eq: q.section } });
			if (SAFE.test(q.type ?? '')) f.push({ content_type: { _eq: q.type } });
			if (int(q.org)) f.push({ organization_id: { _eq: int(q.org) } });
			if (int(q.category)) f.push({ category_id: { _eq: int(q.category) } });
			if (int(q.year) && int(q.year) > 1900 && int(q.year) < 2200) f.push({ published_at: { _between: [`${int(q.year)}-01-01T00:00:00Z`, `${int(q.year)}-12-31T23:59:59Z`] } });
			const limit = Math.min(int(q.limit) || 12, 50), page = int(q.page) || 1;
			const query = { filter: { _and: f }, fields: LIST_FIELDS, sort: ['-published_at'], limit, page, meta: 'filter_count' };
			if (typeof q.q === 'string' && q.q.trim()) query.search = q.q.trim().slice(0, 100);
			const items = await svc('content_items');
			const [data, meta] = await Promise.all([items.readByQuery(query), items.readByQuery({ ...query, fields: ['id'], limit: 1, page: 1, aggregate: { count: ['id'] } })]);
			res.json({ data, meta: { total: Number(meta?.[0]?.count?.id ?? data.length), page, limit } });
		}));

		router.get('/items/:slug', wrap(async (req, res) => {
			const rows = await (await svc('content_items')).readByQuery({ filter: { _and: [LIVE(), { slug: { _eq: String(req.params.slug).slice(0, 190) } }] }, fields: ITEM_FIELDS, limit: 1 });
			if (!rows.length) return res.status(404).json({ errors: [{ message: 'المادة غير موجودة.', extensions: { code: 'NOT_FOUND' } }] });
			res.json({ data: rows[0] });
		}));

		router.get('/gallery', wrap(async (req, res) => {
			const limit = Math.min(int(req.query.limit) || 24, 60), page = int(req.query.page) || 1;
			const role = ['main_image', 'gallery', 'video'].includes(req.query.role) ? [req.query.role] : ['main_image', 'gallery', 'video'];
			const data = await (await svc('content_media')).readByQuery({ filter: { _and: [VIA('content_id'), { media_role: { _in: role } }] }, fields: ['id', 'media_role', 'directus_file_id', 'external_url', 'caption', 'alt_text', 'content_id.title', 'content_id.title_en', 'content_id.slug'], sort: ['-id'], limit, page });
			res.json({ data, meta: { page, limit } });
		}));

		// الملفات: تُخدَّم فقط إن كانت مرتبطة بمادة منشورة أو شعار جهة فعالة
		router.get('/assets/:id', async (req, res) => {
			try {
				const id = String(req.params.id);
				if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(404).end();
				const [m, o] = await Promise.all([
					(await svc('content_media')).readByQuery({ filter: { _and: [{ directus_file_id: { _eq: id } }, VIA('content_id')] }, fields: ['id'], limit: 1 }),
					(await svc('organizations')).readByQuery({ filter: { _and: [{ logo: { _eq: id } }, { is_active: { _eq: true } }] }, fields: ['id'], limit: 1 }),
				]);
				if (!m.length && !o.length) return res.status(404).end();
				const t = {}; for (const k of ['width', 'height', 'quality']) if (int(req.query[k])) t[k] = Math.min(int(req.query[k]), 2400);
				if (['cover', 'contain', 'inside', 'outside'].includes(req.query.fit)) t.fit = req.query.fit;
				const assets = new services.AssetsService({ schema: await getSchema(), accountability: null });
				const { stream, file, stat } = await assets.getAsset(id, { transformationParams: t });
				res.set({ 'Content-Type': file.type, 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': file.type === 'application/pdf' ? 'inline' : 'inline' });
				if (stat?.size) res.set('Content-Length', String(stat.size));
				stream.pipe(res);
			} catch (e) { logger.error(e, 'public asset'); res.status(404).end(); }
		});
	},
};
