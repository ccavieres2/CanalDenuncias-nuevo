-- Registro espejo de un consultor BeeHives (cuenta global en canal_global.consultants, mismo id). No inicia sesión
-- por la empresa: entra desde el portal de consultores y su acceso se valida contra consultant_grants.
ALTER TABLE users
  ADD COLUMN external_consultant boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT users_external_consultant CHECK (NOT external_consultant OR is_consultant);
