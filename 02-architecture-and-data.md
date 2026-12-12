# البنية ونموذج البيانات والأدوار وسير العمل

## المكونات
```
الزائر ──► الواجهة العامة (index.html) ──GET──► /public/*  ─┐
                                                           ├─► Directus 12.7.0 ──► MySQL
موظفو الجهات/المراجعة ──► بوابة العمل (portal/) ─Bearer─► /portal/* ─┘   (+ guard hooks)
المدير التقني ──► Directus Studio (المقعد الوحيد المستخدم)
```
| الملحق (extensions/) | النوع | الدور |
|---|---|---|
| `directus-extension-ncdc-public` | endpoint `/public` | `lookups`, `items`, `items/:slug`, `gallery`, `assets/:id` — منشور فقط، حقول محددة، ملفات المواد المنشورة وشعارات الجهات الفعالة فقط. |
| `directus-extension-ncdc-portal` | endpoint `/portal` | `me`, `lookups`, `items` (CRUD)، `upload`, `items/:id/media`, وإجراءات سير العمل `items/:id/:action`. |
| `directus-extension-ncdc-guard` | hook | يفرض: الإنشاء دائماً مسودة بجهة المنشئ؛ منع تعديل `status/published_at/approved_*/organization_id/created_by/slug` بأي طلب عادي (حتى للمدير التقني)؛ منع كتابة `workflow_history`؛ وحقن مرشحات الجهة/الحالة لو مُنحت صلاحيات مباشرة مستقبلاً (دفاع ثانٍ **غير مختبر** بمنح صلاحيات فعلية؛ لا تمنح هذه الأدوار أي صلاحية مباشرة قبل اختباره). |

## المجموعات (7 من حد 25)
`organizations` · `categories` (هرمية بـ `parent_id`) · `tags` · `content_items` · `content_tags` (ربط M2M) · `content_media` · `workflow_history`، مع حقل `organization_id` في `directus_users`.
`content_items`: id, status, title/title_en, slug (فريد), section, content_type, language, summary/summary_en, body/body_en, event_date, published_at, organization_id, category_id, created_by, created_at, approved_by, approved_at، وعلاقات `media`, `tag_links`, `history`.
`content_media`: content_id, directus_file_id, media_role (main_image|gallery|attachment|video), caption, alt_text, external_url (https فقط), sort.
`workflow_history`: content_id, from_status, to_status, action, actor_id, note, created_at. فهارس الأداء: `cms/sql/indexes.sql`. أنواع المحتوى والأقسام: `assets/content-types.js` (مصدر واحد للواجهة والإعداد).

## الأدوار (Directus roles بلا صلاحيات مباشرة؛ التفويض في الشيفرة)
| الدور | يرى | يفعل | ممنوع |
|---|---|---|---|
| الزائر | منشور وتاريخه ≤ الآن | قراءة عبر `/public` | أي شيء آخر |
| Entity Representative | مواد جهته فقط | إنشاء/تعديل المسودة والمعادة، رفع ملفات، إرسال، حذف مسودته | جهات أخرى، تغيير الجهة، اعتماد/نشر |
| Content Manager | كل غير المسودات | بدء مراجعة، تعديل (مرسلة/قيد المراجعة)، إعادة بملاحظة، إحالة | اعتماد/نشر/رفض، تعديل بعد الإحالة |
| Authorized Publisher | بانتظار الاعتماد فما بعد | اعتماد، رفض (بسبب)، إعادة للمراجعة، نشر (فوري/مجدول)، إلغاء نشر، أرشفة | تعديل المحتوى أو الجهة |
| المدير التقني (admin) | الكل | إدارة النظام والجهات والمستخدمين | تغيير حالة المادة، كتابة سجل التدقيق |

## الحالات التسع والانتقالات (الوحيدة المسموحة)
| الإجراء | من → إلى | الدور | ملاحظة إلزامية |
|---|---|---|---|
| submit | draft/changes_requested → submitted | ممثل الجهة | لا (يُشترط عنوان وقسم ونوع وملخص/نص) |
| start_review | submitted → in_review | مدير المحتوى | لا |
| request_changes | in_review → changes_requested | مدير المحتوى | **نعم** |
| forward | in_review → pending_approval | مدير المحتوى | لا |
| approve | pending_approval → approved | المعتمد | لا |
| reject | pending_approval → rejected | المعتمد | **نعم** |
| return_for_review | pending_approval → in_review | المعتمد | **نعم** |
| publish | approved → published | المعتمد | لا (`publish_at` اختياري) |
| unpublish | published → approved | المعتمد | **نعم** |
| archive | published/approved/rejected → archived | المعتمد | لا |
كل انتقال يُسجَّل (الفاعل، التاريخ، الحالتان، الملاحظة) في المعاملة نفسها التي يتغير فيها `status`.

## نقاط API
- عامة: `GET /public/lookups | items?section&type&org&category&year&q&page&limit | items/:slug | gallery | assets/:id?width&height&fit`
- بوابة (Bearer من `POST /auth/login`): `GET /portal/me | lookups | items?status | items/:id` · `POST /portal/items | upload | items/:id/media | items/:id/:action` · `PATCH /portal/items/:id` · `DELETE /portal/items/:id | items/:id/media/:mid`
- أخطاء موحدة: `{"errors":[{"message","extensions":{"code"}}]}` — 401/403/404/409 (انتقال غير صالح)/422 (ملاحظة/اكتمال/ملف).
