import { randomBytes } from "node:crypto";
import { globalPool } from "../db/pool.js";
import { HttpError, isUniqueViolation } from "../errors.js";
import { hashPassword } from "./auth.js";
import { CONSULTANT_DAYS } from "./channel.js";
import { generateTemporaryPassword } from "./passwords.js";
import { type IssuedCredentials, type NewAccount, type Tenant, tenantPool } from "./tenants.js";

/**
 * Consultores BeeHives: una sola cuenta global (contraseña y 2FA) con acceso temporal a varias empresas.
 *
 * - La cuenta vive en canal_global.consultants; el acceso a cada empresa, en consultant_grants (siempre vence).
 * - En cada empresa hay un registro espejo en users con el MISMO id (external_consultant = true): así la auditoría,
 *   las referencias y las restricciones del consultor externo (client_admin sin denuncias) funcionan igual que con
 *   cualquier usuario. El espejo no puede iniciar sesión por la empresa; en cada petición se revisa además que la
 *   cuenta global siga activa y el acceso vigente (consultantSessionError).
 */
export interface Consultant {
  id: string;
  email: string;
  name: string;
  is_active: boolean;
  must_change_password: boolean;
  mfa_enabled: boolean;
  created_at: Date;
  last_login_at: Date | null;
  /** Empresas activas a las que tiene acceso vigente. */
  active_grants: number;
}

const COLUMNS = `c.id, c.email, c.name, c.is_active, c.must_change_password, c.created_at, c.last_login_at,
  (c.totp_enabled_at IS NOT NULL) AS mfa_enabled,
  (SELECT count(*)::int FROM consultant_grants g JOIN tenants t ON t.id = g.tenant_id
    WHERE g.consultant_id = c.id AND g.revoked_at IS NULL AND g.expires_at > now() AND t.status = 'active') AS active_grants`;

export async function listConsultants(): Promise<Consultant[]> {
  return (await globalPool.query<Consultant>(`SELECT ${COLUMNS} FROM consultants c ORDER BY c.name`)).rows;
}

export async function getConsultant(id: string): Promise<Consultant> {
  const res = await globalPool.query<Consultant>(`SELECT ${COLUMNS} FROM consultants c WHERE c.id = $1`, [id]);
  if (!res.rows[0]) throw new HttpError(404, "Consultor no encontrado");
  return res.rows[0];
}

/** Crea la cuenta global con contraseña temporal (deberá cambiarla y configurar el 2FA al ingresar). */
export async function createConsultant(input: NewAccount): Promise<{ consultant: Consultant; credentials: IssuedCredentials }> {
  const temporaryPassword = generateTemporaryPassword();
  try {
    const res = await globalPool.query<{ id: string }>(
      "INSERT INTO consultants (email, name, password_hash, must_change_password) VALUES ($1, $2, $3, true) RETURNING id",
      [input.email, input.name, await hashPassword(temporaryPassword)],
    );
    return { consultant: await getConsultant(res.rows[0]!.id), credentials: { email: input.email, temporaryPassword } };
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, `Ya existe un consultor con el email ${input.email}`);
    throw err;
  }
}

/** Empresa a la que el consultor tiene acceso vigente. */
export interface ConsultantTenant {
  slug: string;
  name: string;
  expires_at: Date;
}

export async function listConsultantTenants(consultantId: string): Promise<ConsultantTenant[]> {
  const res = await globalPool.query<ConsultantTenant>(
    `SELECT t.slug, t.name, g.expires_at FROM consultant_grants g JOIN tenants t ON t.id = g.tenant_id
     WHERE g.consultant_id = $1 AND g.revoked_at IS NULL AND g.expires_at > now() AND t.status = 'active'
     ORDER BY t.name`,
    [consultantId],
  );
  return res.rows;
}

/**
 * Otorga (o renueva) el acceso a la empresa por CONSULTANT_DAYS días desde hoy y deja al día el registro espejo.
 * `grantedBy`: correo de quien lo otorga (equipo BeeHives o administrador de la empresa).
 */
export async function grantConsultant(tenant: Tenant, consultantId: string, grantedBy: string): Promise<Date> {
  const consultant = await getConsultant(consultantId);
  if (!consultant.is_active) throw new HttpError(409, "La cuenta del consultor está desactivada");
  const expiresAt = new Date(Date.now() + CONSULTANT_DAYS * 24 * 60 * 60 * 1000);

  // Primero el espejo: si la empresa ya tiene otra persona con ese correo, no se otorga nada.
  try {
    await tenantPool(tenant).query(
      // Contraseña aleatoria que nadie conoce: el espejo nunca inicia sesión por la empresa.
      `INSERT INTO users (id, email, name, password_hash, roles, area_id, must_change_password, is_consultant,
                          external_consultant, access_expires_at, is_active)
       VALUES ($1, $2, $3, $4, '{client_admin}', NULL, false, true, true, $5, true)
       ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, roles = '{client_admin}',
         area_id = NULL, access_expires_at = EXCLUDED.access_expires_at, is_active = true`,
      [consultant.id, consultant.email, consultant.name, await hashPassword(randomBytes(32).toString("hex")), expiresAt],
    );
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new HttpError(409, `La empresa ya tiene un usuario con el correo ${consultant.email}`);
    }
    throw err;
  }

  await globalPool.query(
    `INSERT INTO consultant_grants (consultant_id, tenant_id, expires_at, granted_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (consultant_id, tenant_id) DO UPDATE SET expires_at = EXCLUDED.expires_at, granted_at = now(),
       granted_by = EXCLUDED.granted_by, revoked_at = NULL`,
    [consultant.id, tenant.id, expiresAt, grantedBy],
  );
  return expiresAt;
}

/** Revoca el acceso a la empresa y corta de inmediato sus sesiones abiertas en ella. */
export async function revokeConsultant(tenant: Tenant, consultantId: string): Promise<void> {
  await globalPool.query(
    "UPDATE consultant_grants SET revoked_at = now() WHERE consultant_id = $1 AND tenant_id = $2 AND revoked_at IS NULL",
    [consultantId, tenant.id],
  );
  await tenantPool(tenant).query(
    `UPDATE users SET access_expires_at = LEAST(COALESCE(access_expires_at, now()), now()), password_changed_at = now()
     WHERE id = $1 AND external_consultant`,
    [consultantId],
  );
}

/** ¿Tiene acceso vigente a la empresa? (para entrar desde el portal de consultores). */
export async function hasActiveGrant(tenant: Tenant, consultantId: string): Promise<boolean> {
  const res = await globalPool.query(
    `SELECT 1 FROM consultant_grants
     WHERE consultant_id = $1 AND tenant_id = $2 AND revoked_at IS NULL AND expires_at > now()`,
    [consultantId, tenant.id],
  );
  return (res.rowCount ?? 0) > 0;
}

/**
 * Validación de cada petición de un consultor dentro de una empresa: cuenta global activa, sesión posterior a su
 * último cambio de contraseña y acceso a la empresa vigente. Devuelve el motivo si ya no puede seguir.
 */
export async function consultantSessionError(tenant: Tenant, consultantId: string, iat: number): Promise<string | null> {
  const res = await globalPool.query<{
    is_active: boolean;
    password_changed_at: Date;
    expires_at: Date | null;
    revoked_at: Date | null;
  }>(
    `SELECT c.is_active, c.password_changed_at, g.expires_at, g.revoked_at
     FROM consultants c LEFT JOIN consultant_grants g ON g.consultant_id = c.id AND g.tenant_id = $2
     WHERE c.id = $1`,
    [consultantId, tenant.id],
  );
  const row = res.rows[0];
  if (!row?.is_active) return "Tu cuenta de consultor está desactivada.";
  if (iat < Math.floor(row.password_changed_at.getTime() / 1000)) return "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
  if (!row.expires_at || row.revoked_at) return "Tu acceso como consultor a esta empresa fue revocado.";
  if (row.expires_at.getTime() <= Date.now()) return "Tu acceso como consultor a esta empresa venció.";
  return null;
}
