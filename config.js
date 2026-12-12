/* إعداد عنوان الـ API — يُفصل بين التطوير والإنتاج، ولا يحتوي أي أسرار.
   - على الجهاز المحلي (localhost): يتصل بـ Directus المحلي.
   - على أي نطاق آخر (مثل GitHub Pages): لا يتصل بشيء (نسخة عرض ثابتة) ما لم تُحدَّد PROD_API_BASE بعنوان HTTPS حكومي. */
(function (w) {
  var PROD_API_BASE = ""; // مثال مستقبلي: "https://cms.example.gov.sd" — يجب أن يبدأ بـ https
  var h = (w.location && w.location.hostname) || "";
  var local = h === "localhost" || h === "127.0.0.1";
  var base = local ? "http://localhost:8055" : (/^https:\/\//.test(PROD_API_BASE) ? PROD_API_BASE.replace(/\/$/, "") : "");
  w.NCDC_CONFIG = { API_BASE: base, PAGE_SIZE: 12 };
})(typeof window !== "undefined" ? window : this);
