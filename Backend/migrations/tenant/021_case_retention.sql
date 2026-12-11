-- Plazo de conservación: las denuncias cerradas se anonimizan cuando vence el plazo configurado por la empresa
-- (case_rules.retentionMonths). Queda el registro estadístico (código, categoría, fechas, estado y resultado), sin
-- relato, personas, mensajes ni archivos. Esta marca evita procesarlas de nuevo y se muestra en el panel.
ALTER TABLE cases ADD COLUMN anonymized_at timestamptz;
CREATE INDEX cases_retention_idx ON cases (closed_at) WHERE status = 'closed' AND anonymized_at IS NULL;
