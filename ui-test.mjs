// اختبار الواجهة في متصفح محاكى (jsdom): AT-10 / AT-11 / AT-16 من جهة العرض + حقن HTML.
// يتطلب: npm i jsdom   وتشغيل Directus وsetup --demo. يخدم الواجهة محلياً على 5500.
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import jsdom from 'jsdom';
const { JSDOM } = jsdom;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const demo = JSON.parse(readFileSync(join(ROOT, 'cms/.demo-accounts.json'), 'utf8')); const API = demo.url;
const call = async (t, m, p, b) => { const r = await fetch(API + p, { method: m, headers: { ...(b && { 'Content-Type': 'application/json' }), ...(t && { Authorization: 'Bearer ' + t }) }, body: b && JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => null) }; };
const tok = async (k) => (await call(null, 'POST', '/auth/login', demo.accounts[k])).j.data.access_token;
const [A, M, P] = [await tok('repA'), await tok('manager'), await tok('publisher')];
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const XSS = '"><img src=x onerror="window.__pwn=1"><script>window.__pwn=2</script>';
const publish = async (o, img) => { const it = (await call(A, 'POST', '/portal/items', o)).j.data; if (img) { const f = (await call(A, 'POST', '/portal/upload', { filename: 'i.png', type: 'image/png', data: PNG })).j.data.id; await call(A, 'POST', `/portal/items/${it.id}/media`, { media_role: 'main_image', directus_file_id: f, alt_text: XSS }); } for (const [t, a] of [[A, 'submit'], [M, 'start_review'], [M, 'forward'], [P, 'approve'], [P, 'publish']]) await call(t, 'POST', `/portal/items/${it.id}/${a}`); return it; };
const uniq = 'ui' + Date.now().toString(36);
await publish({ title: `${XSS} ${uniq}`, summary: XSS, body: `${XSS}\n\nفقرة ثانية`, section: 'news', content_type: 'news' }, true);
await publish({ title: `قرار ${uniq}`, summary: 'ملخص', section: 'decisions', content_type: 'decision' });
const draft = (await call(A, 'POST', '/portal/items', { title: `مسودة سرية ${uniq}`, section: 'news', content_type: 'news', summary: 's' })).j.data;

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const srv = createServer((q, r) => { const f = join(ROOT, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[extname(f)] || 'application/octet-stream' }); r.end(extname(f) === '.html' ? readFileSync(f, 'utf8').replace(/<link[^>]*googleapis[^>]*>/g, '') : readFileSync(f)); }).listen(5500);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = async (hash, host = 'localhost') => { const d = await JSDOM.fromURL(`http://${host}:5500/${hash}`, { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, beforeParse(w) { w.fetch = (u, o) => { w.__calls = (w.__calls || []).concat(u); return fetch(u, o); }; w.print = () => { w.__printed = true; }; } }); await wait(1800); return d; };
const res = []; const ok = (n, c, d = '') => { res.push(c); console.log(`${c ? '✔' : '✘'} ${n} ${c ? '' : d}`); };

let d = await open(''); let doc = d.window.document;
ok('UI-1 الرئيسية تعرض الخبر المنشور من CMS لا من بيانات ثابتة', doc.querySelector('#hn')?.textContent.includes(uniq) && !doc.querySelector('.demo')?.textContent.includes('محتوى تجريبي'), doc.querySelector('#hn')?.textContent);
ok('UI-2 لا حقن HTML: لا onerror ولا script من المحتوى', !d.window.__pwn && !doc.querySelector('img[onerror],#app script') , String(d.window.__pwn));
d.window.location.hash = '#news'; await wait(1500); doc = d.window.document;
ok('UI-3 قائمة الأخبار تعرض المنشور وتخفي المسودة', doc.querySelector('#clist')?.textContent.includes(uniq) && !doc.body.textContent.includes('مسودة سرية'));
const link = doc.querySelector('#clist a.ncard'); const href = link?.getAttribute('href');
ok('UI-4 البطاقة تحمل الصورة الرئيسية عبر /public/assets', !!doc.querySelector('#clist a.ncard img')?.src.includes('/public/assets/'));
d.window.location.hash = href; await wait(1500); doc = d.window.document;
ok('UI-5 صفحة التفاصيل: النص الكامل والطباعة', doc.querySelector('.detail .body')?.textContent.includes('فقرة ثانية') && !d.window.__pwn);
doc.querySelector('#cprint')?.click(); ok('UI-6 زر الطباعة يعمل', d.window.__printed === true);
d.window.location.hash = '#decisions'; await wait(1500); doc = d.window.document;
d.window.document.querySelector('#cq').value = 'غير-موجود-' + uniq; d.window.document.querySelector('#cq').dispatchEvent(new d.window.Event('input')); await wait(1500);
ok('UI-7 رسالة واضحة عند عدم وجود نتائج', /لا توجد نتائج/.test(doc.querySelector('#clist').textContent));
d.window.location.hash = '#search'; await wait(500); d.window.QS = uniq; d.window.route(); await wait(1500);
ok('UI-8 البحث يعيد المنشور فقط', d.window.document.querySelector('#sr')?.textContent.includes(uniq) && !d.window.document.querySelector('#sr').textContent.includes('مسودة سرية'));
const g = await open('#gallery'); ok('UI-9 المعرض يعرض صور المواد المنشورة', g.window.document.querySelectorAll('#cg img').length >= 1);
srv.close(); process.exit(res.every(Boolean) ? 0 : 1);
