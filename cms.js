/* طبقة ربط المحتوى الحي (Directus عبر /public). لا تعمل إلا إذا حُدد API_BASE في config.js.
   على GitHub Pages تبقى النسخة الثابتة التجريبية كما هي. جميع النصوص القادمة من الخادم تُهرَّب عبر esc() ولا يُستخدم innerHTML بنص خام. */
(function (w) {
  var API = (w.NCDC_CONFIG && w.NCDC_CONFIG.API_BASE) || "", PS = (w.NCDC_CONFIG && w.NCDC_CONFIG.PAGE_SIZE) || 12;
  // تهريب آمن للنص وللسمات (esc الأصلي لا يهرّب علامات الاقتباس)
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var CMS = w.CMS = { on: !!API };
  if (!CMS.on) return;
  var M = {
    ar: { load: "جارٍ التحميل…", err: "تعذر تحميل المحتوى حالياً. يرجى المحاولة لاحقاً.", none: "لا يوجد محتوى منشور في هذا القسم حتى الآن.", nores: "لا توجد نتائج مطابقة. جرّب كلمات أخرى.", more: "السابق", next: "التالي", pg: "صفحة", of: "من", print: "طباعة", back: "عودة", all: "كل الأنواع", org: "كل الجهات", cat: "كل التصنيفات", yr: "كل السنوات", q: "بحث بالعنوان أو الكلمات…", att: "المرفقات", gal: "معرض الصور", vid: "فيديو", ntr: "النص الإنجليزي لهذه المادة غير متوفر؛ يُعرض النص العربي.", by: "الجهة", res: "نتيجة" },
    en: { load: "Loading…", err: "Content could not be loaded right now. Please try again later.", none: "No published content in this section yet.", nores: "No matching results. Try other words.", more: "Previous", next: "Next", pg: "Page", of: "of", print: "Print", back: "Back", all: "All types", org: "All bodies", cat: "All categories", yr: "All years", q: "Search by title or keywords…", att: "Attachments", gal: "Photo gallery", vid: "Video", ntr: "The English text of this item is not available; Arabic is shown.", by: "Body", res: "results" }
  };
  var T = function (k) { return M[L][k]; };
  var TY = {}; (w.NCDC_TYPES || []).forEach(function (x) { TY[x[0]] = x; });
  var LK = null, ST = { page: 1, q: "", type: "", org: "", cat: "", year: "" };
  function get(p) { return fetch(API + "/public" + p, { headers: { Accept: "application/json" } }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function lookups() { return LK ? Promise.resolve(LK) : get("/lookups").then(function (j) { LK = j.data; return LK; }).catch(function () { return (LK = { organizations: [], categories: [] }); }); }
  var pick = function (x, a) { return L == "en" && x[a + "_en"] ? x[a + "_en"] : x[a]; };
  var nameOf = function (list, id) { var o = (list || []).filter(function (z) { return z.id === id; })[0]; return o ? (L == "en" && o.name_en ? o.name_en : o.name_ar) : ""; };
  var tname = function (c) { return TY[c] ? (L == "ar" ? TY[c][2] : TY[c][3]) : ""; };
  var fmt = function (d) { if (!d) return ""; var x = new Date(d); return isNaN(x) ? "" : x.toLocaleDateString(L == "ar" ? "ar-EG-u-nu-latn" : "en-GB", { year: "numeric", month: "long", day: "numeric" }); };
  var A = function (id, q) { return API + "/public/assets/" + encodeURIComponent(id) + (q || ""); };
  var mainImg = function (x) { var m = (x.media || []).filter(function (z) { return z.media_role == "main_image" && z.directus_file_id; })[0]; return m || null; };
  var para = function (s) { return String(s || "").split(/\n{2,}/).map(function (p) { return "<p>" + esc(p).replace(/\n/g, "<br>") + "</p>"; }).join(""); };
  var safeUrl = function (u) { return /^https:\/\//.test(u || "") ? u : ""; };

  function card(x) {
    var im = mainImg(x), g = (sec(x.section) || [0, 0, 0, 3])[3];
    return '<a class="ncard g' + g + '" href="#item/' + encodeURIComponent(x.slug) + '">' +
      (im ? '<img loading="lazy" alt="' + esc(im.alt_text || "") + '" src="' + esc(A(im.directus_file_id, "?width=640&height=360&fit=cover")) + '">' : '<span class="th">' + esc(tname(x.content_type)) + "</span>") +
      "<b>" + esc(pick(x, "title")) + "</b>" + (x.summary ? "<p>" + esc(pick(x, "summary")) + "</p>" : "") +
      '<small>' + esc(tname(x.content_type)) + " · " + esc(fmt(x.event_date || x.published_at)) + "</small></a>";
  }
  var cards = function (rows) { return '<div class="ncards">' + rows.map(card).join("") + "</div>"; };
  var fail = function (a) { a.innerHTML = '<div class="demo" role="alert">' + esc(T("err")) + "</div>"; };
  var done = function (s, title) { document.title = (title || (s ? nm(s) : "")) + (title || s ? " | " : "") + t("n"); w.scrollTo(0, 0); };

  function pager(total) {
    var pages = Math.max(1, Math.ceil(total / PS));
    if (pages < 2) return "";
    return '<nav class="pager" aria-label="pages"><button class="btn" data-pg="' + (ST.page - 1) + '"' + (ST.page <= 1 ? " disabled" : "") + ">" + esc(T("more")) + "</button><span>" + esc(T("pg")) + " " + ST.page + " " + esc(T("of")) + " " + pages + '</span><button class="btn" data-pg="' + (ST.page + 1) + '"' + (ST.page >= pages ? " disabled" : "") + ">" + esc(T("next")) + "</button></nav>";
  }

  function list(id, s, a) {
    var archive = id == "archive", types = (w.NCDC_TYPES || []).filter(function (x) { return archive || x[1] == id; });
    lookups().then(function (lk) {
      var yrs = [], y = new Date().getFullYear(); for (var i = 0; i < 8; i++) yrs.push(y - i);
      var opt = function (arr, cur, all) { return '<option value="">' + esc(all) + "</option>" + arr.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) == String(cur) ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join(""); };
      var head = s ? crumb(s) : '<div class="crumb"><a href="#home">' + esc(t("home")) + '</a></div><h1 class="pt">' + esc(nm(sec("archive"))) + '</h1><p class="lead">' + esc(dsc(sec("archive"))) + "</p>";
      a.innerHTML = head + (s && s[6] == "info" ? info(s) : "") + '<div class="tools"><input id="cq" value="' + esc(ST.q) + '" placeholder="' + esc(T("q")) + '" aria-label="' + esc(T("q")) + '">' +
        (types.length > 1 ? '<select id="ctype" aria-label="type">' + opt(types.map(function (x) { return [x[0], L == "ar" ? x[2] : x[3]]; }), ST.type, T("all")) + "</select>" : "") +
        '<select id="corg" aria-label="org">' + opt(lk.organizations.map(function (o) { return [o.id, L == "en" && o.name_en ? o.name_en : o.name_ar]; }), ST.org, T("org")) + "</select>" +
        '<select id="ccat" aria-label="cat">' + opt(lk.categories.map(function (o) { return [o.id, L == "en" && o.name_en ? o.name_en : o.name_ar]; }), ST.cat, T("cat")) + "</select>" +
        '<select id="cyr" aria-label="year">' + opt(yrs.map(function (v) { return [v, v]; }), ST.year, T("yr")) + '</select></div><div id="clist" aria-live="polite">' + esc(T("load")) + "</div>";
      var run = function () {
        var q = "?limit=" + PS + "&page=" + ST.page + (archive ? "" : "&section=" + encodeURIComponent(id));
        ["type", "org", "cat", "year"].forEach(function (k) { if (ST[k]) q += "&" + (k == "cat" ? "category" : k) + "=" + encodeURIComponent(ST[k]); });
        if (ST.q) q += "&q=" + encodeURIComponent(ST.q);
        get("/items" + q).then(function (r) {
          var box = $("clist"); if (!box) return;
          box.innerHTML = r.data.length ? '<p class="meta">' + r.meta.total + " " + esc(T("res")) + "</p>" + cards(r.data) + pager(r.meta.total) : '<p class="meta">' + esc(ST.q || ST.type || ST.org || ST.cat || ST.year ? T("nores") : T("none")) + "</p>";
        }).catch(function () { var box = $("clist"); if (box) box.innerHTML = '<div class="demo" role="alert">' + esc(T("err")) + "</div>"; });
      };
      var timer, set = function (k, v) { ST[k] = v; ST.page = 1; run(); };
      $("cq").oninput = function () { var v = this.value.trim(); clearTimeout(timer); timer = setTimeout(function () { set("q", v); }, 300); };
      [["ctype", "type"], ["corg", "org"], ["ccat", "cat"], ["cyr", "year"]].forEach(function (p) { var el = $(p[0]); if (el) el.onchange = function () { set(p[1], this.value); }; });
      a.onclick = function (e) { var b = e.target.closest("[data-pg]"); if (b && !b.disabled) { ST.page = +b.dataset.pg; run(); w.scrollTo(0, 0); } };
      run(); done(s || sec("archive"));
    }).catch(function () { fail(a); });
  }

  function detail(slug, a) {
    a.innerHTML = '<p class="meta">' + esc(T("load")) + "</p>";
    Promise.all([get("/items/" + encodeURIComponent(slug)), lookups()]).then(function (z) {
      var x = z[0].data, lk = z[1], s = sec(x.section) || [x.section, "", "", 3], im = mainImg(x);
      var miss = L == "en" && !x.body_en && !x.title_en;
      var att = (x.media || []).filter(function (m) { return m.media_role == "attachment" && m.directus_file_id; });
      var gal = (x.media || []).filter(function (m) { return m.media_role == "gallery" && m.directus_file_id; });
      var vids = (x.media || []).filter(function (m) { return m.media_role == "video"; });
      a.innerHTML = '<article class="detail g' + s[3] + '"><div class="crumb"><a href="#home">' + esc(t("home")) + '</a> / <a href="#' + esc(x.section) + '">' + esc(nm(s)) + '</a></div>' +
        '<h1 class="pt">' + esc(pick(x, "title")) + '</h1><p class="meta">' + esc(tname(x.content_type)) + " · " + esc(fmt(x.event_date || x.published_at)) + (nameOf(lk.organizations, x.organization_id) ? " · " + esc(T("by")) + ": " + esc(nameOf(lk.organizations, x.organization_id)) : "") + (nameOf(lk.categories, x.category_id) ? " · " + esc(nameOf(lk.categories, x.category_id)) : "") + "</p>" +
        (miss ? '<div class="demo">' + esc(T("ntr")) + "</div>" : "") +
        (im ? '<img class="hero-img" alt="' + esc(im.alt_text || "") + '" src="' + esc(A(im.directus_file_id, "?width=1200")) + '">' : "") +
        (x.summary ? '<p class="lead">' + esc(pick(x, "summary")) + "</p>" : "") + '<div class="body">' + para(L == "en" && x.body_en ? x.body_en : x.body) + "</div>" +
        (gal.length ? "<h3>" + esc(T("gal")) + '</h3><div class="ncards">' + gal.map(function (m) { return '<a href="' + esc(A(m.directus_file_id)) + '" target="_blank" rel="noopener"><img loading="lazy" alt="' + esc(m.alt_text || "") + '" src="' + esc(A(m.directus_file_id, "?width=480&height=320&fit=cover")) + '"></a>'; }).join("") + "</div>" : "") +
        (vids.length ? "<h3>" + esc(T("vid")) + "</h3><ul>" + vids.map(function (m) { var u = safeUrl(m.external_url); return u ? '<li><a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(m.caption || u) + "</a></li>" : ""; }).join("") + "</ul>" : "") +
        (att.length ? "<h3>" + esc(T("att")) + "</h3><ul>" + att.map(function (m) { return '<li><a href="' + esc(A(m.directus_file_id)) + '" target="_blank" rel="noopener">' + esc(m.caption || "PDF") + "</a></li>"; }).join("") + "</ul>" : "") +
        '<p class="noprint"><button class="btn" id="cprint">' + esc(T("print")) + '</button> <a class="btn alt" href="#' + esc(x.section) + '">' + esc(T("back")) + "</a></p></article>";
      $("cprint").onclick = function () { w.print(); };
      done(null, pick(x, "title"));
    }).catch(function () { a.innerHTML = '<div class="demo" role="alert">' + esc(T("none")) + "</div>"; });
  }

  function home2(a) {
    var base = home(), i = base.indexOf('<div class="demo">'), k = base.indexOf('<div class="grp g1">');
    a.innerHTML = base.slice(0, i) + '<div class="cols" id="hc"><div class="box g3"><h3>' + esc(t("ln")) + '</h3><div id="hn">' + esc(T("load")) + '</div></div><div class="box g2"><h3>' + esc(t("ld")) + '</h3><div id="hd"></div></div><div class="box g4"><h3>' + esc(t("ann")) + '</h3><div id="ha"></div></div></div>' + base.slice(k);
    var fill = function (id, sc, n, withImg) { get("/items?section=" + sc + "&limit=" + n).then(function (r) { var b = $(id); if (!b) return; b.innerHTML = r.data.length ? r.data.map(function (x) { var im = withImg && mainImg(x); return '<a class="li" href="#item/' + encodeURIComponent(x.slug) + '">' + (im ? '<img class="th-img" loading="lazy" alt="' + esc(im.alt_text || "") + '" src="' + esc(A(im.directus_file_id, "?width=480&height=270&fit=cover")) + '">' : "") + "<b>" + esc(pick(x, "title")) + "</b><br><small>" + esc(fmt(x.event_date || x.published_at)) + "</small></a>"; }).join("") + '<a class="li" href="#' + sc + '"><small>' + esc(t("all")) + "</small></a>" : '<p class="meta">' + esc(T("none")) + "</p>"; }).catch(function () { var b = $(id); if (b) b.innerHTML = '<p class="meta">' + esc(T("err")) + "</p>"; }); };
    fill("hn", "news", 3, true); fill("hd", "decisions", 3); fill("ha", "announcements", 3); done(null);
  }

  function gallery2(s, a) {
    a.innerHTML = crumb(s) + '<div id="cg">' + esc(T("load")) + "</div>";
    get("/gallery?limit=24").then(function (r) {
      $("cg").innerHTML = r.data.length ? '<div class="ncards">' + r.data.map(function (m) { var c = m.content_id || {}, href = "#item/" + encodeURIComponent(c.slug || ""), u = m.media_role == "video" ? safeUrl(m.external_url) : ""; return m.media_role == "video" ? '<a class="ncard" href="' + esc(u || href) + '"' + (u ? ' target="_blank" rel="noopener noreferrer"' : "") + '><span class="th">▶ ' + esc(T("vid")) + "</span><b>" + esc(m.caption || (L == "en" && c.title_en ? c.title_en : c.title) || "") + "</b></a>" : '<a class="ncard" href="' + href + '"><img loading="lazy" alt="' + esc(m.alt_text || "") + '" src="' + esc(A(m.directus_file_id, "?width=480&height=320&fit=cover")) + '"><b>' + esc(m.caption || (L == "en" && c.title_en ? c.title_en : c.title) || "") + "</b></a>"; }).join("") + "</div>" : '<p class="meta">' + esc(T("none")) + "</p>";
    }).catch(function () { $("cg").innerHTML = '<div class="demo" role="alert">' + esc(T("err")) + "</div>"; });
    done(s);
  }

  function search2(s, a) {
    a.innerHTML = crumb(s) + '<form class="sf" onsubmit="QS=this.q.value.trim();route();return false"><input name="q" value="' + esc(QS) + '" placeholder="' + esc(t("ph")) + '" aria-label="' + esc(t("go")) + '"><button class="btn">' + esc(t("go")) + '</button></form><div id="sr" style="margin-top:16px"></div>';
    done(s); if (!QS) return;
    var ql = QS.toLowerCase(), secs = S.filter(function (x) { return (x[1] + x[2] + x[4] + x[5].join(" ")).toLowerCase().indexOf(ql) >= 0; });
    get("/items?limit=20&q=" + encodeURIComponent(QS)).then(function (r) {
      var o = '<p class="meta">' + (secs.length + r.meta.total) + " " + esc(T("res")) + "</p>" + secs.map(function (x) { return '<div class="row"><div><a href="#' + x[0] + '"><b>' + esc(nm(x)) + '</b></a><div class="meta">' + esc(G[L][x[3]]) + "</div></div></div>"; }).join("") + (r.data.length ? cards(r.data) : "");
      $("sr").innerHTML = secs.length + r.data.length ? o : '<p class="meta">' + esc(T("nores")) + "</p>";
    }).catch(function () { $("sr").innerHTML = '<div class="demo" role="alert">' + esc(T("err")) + "</div>"; });
  }

  // يعيد true إذا تولّت الطبقة رسم الصفحة
  CMS.handle = function (id, s, a) {
    a.onclick = null;
    if (id.indexOf("item/") == 0) { detail(decodeURIComponent(id.slice(5)), a); return true; }
    if (!s) { home2(a); return true; }
    if (s[6] == "docs" || s[6] == "info") { if (!CMS.last || CMS.last != id) { ST = { page: 1, q: "", type: "", org: "", cat: "", year: "" }; CMS.last = id; } list(id, s, a); return true; }
    if (s[6] == "archive") { CMS.last = id; list(id, null, a); return true; }
    if (s[6] == "gallery") { gallery2(s, a); return true; }
    if (s[6] == "search") { search2(s, a); return true; }
    return false;
  };
})(window);
