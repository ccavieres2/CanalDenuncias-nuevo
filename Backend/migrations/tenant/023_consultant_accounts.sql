-- Cuentas de consultor externo: administran la configuración del canal por un tiempo limitado (15 días, renovables
-- por un administrador de la empresa). Al vencer, no pueden ingresar ni seguir usando una sesión abierta.
ALTER TABLE users
  ADD COLUMN is_consultant boolean NOT NULL DEFAULT false,
  ADD COLUMN access_expires_at timestamptz,
  ADD CONSTRAINT users_consultant_expiry CHECK (NOT is_consultant OR access_expires_at IS NOT NULL);
