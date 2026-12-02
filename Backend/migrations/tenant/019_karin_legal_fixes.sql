-- Ajustes legales de Ley Karin (DS 21/2024):
-- 1. La persona denunciada puede ser el empleador o quien lo representa (art. 4 del Código del Trabajo): esas
--    denuncias siempre se derivan a la DT (art. 12).
-- 2. Nueva vía «principal»: si la denuncia involucra a personas de distintas empresas y esta empresa es la
--    contratista, la investiga siempre la empresa principal o usuaria (art. 24). Se le remite en 3 días.
-- 3. Una denuncia que salió de Ley Karin por reclasificación queda marcada: no se puede desestimar, para que la
--    reclasificación no sirva de control de admisibilidad (prohibido por el art. 12).

-- Los CHECK se crearon sin nombre explícito: se buscan por su definición para no depender del nombre generado.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'cases'::regclass AND contype = 'c'
      AND (pg_get_constraintdef(oid) LIKE '%route%' OR pg_get_constraintdef(oid) LIKE '%offender_relation%')
      AND pg_get_constraintdef(oid) NOT LIKE '%company_relation%'
  LOOP
    EXECUTE format('ALTER TABLE cases DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE cases
  ADD CONSTRAINT cases_route_check CHECK (route IN ('internal', 'dt', 'principal')),
  ADD CONSTRAINT cases_offender_relation_check
    CHECK (offender_relation IN ('employer', 'superior', 'peer', 'subordinate', 'third_party', 'other_company')),
  -- Cuándo dejó de ser de Ley Karin (NULL = nunca lo fue o sigue siéndolo).
  ADD COLUMN left_karin_at timestamptz;
