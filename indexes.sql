-- فهارس الأداء (MySQL). تُنفَّذ مرة واحدة بعد setup.mjs:  mysql -u root -p ncdc_cms < cms/sql/indexes.sql
-- لا تغيّر البيانات؛ آمنة لإعادة التنفيذ بعد حذف الفهرس يدوياً فقط (لا IF NOT EXISTS في MySQL 8.4).
CREATE INDEX idx_ci_public     ON content_items (status, published_at, section);
CREATE INDEX idx_ci_org_status ON content_items (organization_id, status);
CREATE INDEX idx_ci_type       ON content_items (content_type);
CREATE INDEX idx_media_content ON content_media (content_id, media_role);
CREATE INDEX idx_hist_content  ON workflow_history (content_id, created_at);
