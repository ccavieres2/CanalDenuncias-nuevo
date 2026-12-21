-- Consultores BeeHives: una sola cuenta (contraseña y 2FA) con acceso temporal a varias empresas. Al entrar a una
-- empresa se usa un registro espejo en su tabla users (users.external_consultant), con el mismo id.
CREATE TABLE consultants (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                text NOT NULL,
  name                 text NOT NULL,
  password_hash        text NOT NULL,
  is_active            boolean NOT NULL DEFAULT true,
  created_at           timestamptz NOT NULL DEFAULT now(),
  last_login_at        timestamptz,
  totp_secret          text,
  totp_enabled_at      timestamptz,
  totp_last_step       bigint,
  recovery_codes       text[] NOT NULL DEFAULT '{}',
  must_change_password boolean NOT NULL DEFAULT true,
  password_changed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX consultants_email_key ON consultants (lower(email));

-- Recuperación de contraseña de los consultores (misma estructura que password_resets).
CREATE TABLE consultant_password_resets (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   uuid NOT NULL REFERENCES consultants(id) ON DELETE CASCADE,
  code_hash    text NOT NULL,
  expires_at   timestamptz NOT NULL,
  attempts     integer NOT NULL DEFAULT 0,
  verified_at  timestamptz,
  used_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX consultant_password_resets_account_idx ON consultant_password_resets (account_id, created_at DESC);

-- Acceso de un consultor a una empresa: siempre vence y la empresa o BeeHives pueden revocarlo.
CREATE TABLE consultant_grants (
  consultant_id uuid NOT NULL REFERENCES consultants(id) ON DELETE CASCADE,
  tenant_id     uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  expires_at    timestamptz NOT NULL,
  granted_at    timestamptz NOT NULL DEFAULT now(),
  granted_by    text NOT NULL,
  revoked_at    timestamptz,
  PRIMARY KEY (consultant_id, tenant_id)
);
CREATE INDEX consultant_grants_tenant_idx ON consultant_grants (tenant_id);
