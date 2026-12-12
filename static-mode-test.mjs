import { readFileSync } from 'node:fs'; import jsdom from 'jsdom'; const { JSDOM } = jsdom;
const R = new URL('../', import.meta.url).pathname; let html = readFileSync(R + 'index.html', 'utf8').replace(/<link[^>]*(googleapis|cms\.css)[^>]*>/g, '');
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, s) => `<script>${readFileSync(R + s, 'utf8')}</script>`);
const calls = []; const d = new JSDOM(html, { url: 'https://emadgtvone.github.io/ncdrc-website/', runScripts: 'dangerously', pretendToBeVisual: true, beforeParse(w) { w.fetch = (u) => { calls.push(u); return Promise.reject(); }; w.scrollTo = () => {}; } });
await new Promise((r) => setTimeout(r, 500)); const doc = d.window.document;
console.log(!!doc.querySelector('.demo') ? '✔ نسخة GitHub Pages: العرض التجريبي الثابت كما هو' : '✘ banner'); console.log(calls.length === 0 ? '✔ لا طلبات شبكة إلى أي خادم (CMS.on=false)' : '✘ calls ' + calls);
d.window.location.hash = '#news'; await new Promise((r) => setTimeout(r, 300)); console.log(doc.querySelector('#lst') ? '✔ قسم الأخبار الثابت يعمل' : '✘ news static');
