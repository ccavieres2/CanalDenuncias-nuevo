import { auditSystem } from "./audit.js";
import { removeFilesOfCases } from "./case-files.js";
import { getSettings } from "./channel.js";
import { type Tenant, listTenants, tenantPool } from "./tenants.js";

/**
 * Plazo de conservación (aviso de privacidad, Ley 19.628): las denuncias cerradas hace más de `retentionMonths` se
 * anonimizan. Queda el registro estadístico (código, categoría, marco legal, fechas, estado, ruta y resultado) para
 * los reportes y la trazabilidad; se borra todo lo que identifica o describe a personas: relato, datos del
 * denunciante y de la persona afectada, involucrados, mensajes, archivos y el detalle escrito de la bitácora.
 */

const REDACTED = "[Anonimizado por vencimiento del plazo de conservación]";

/** Anonimiza las denuncias vencidas de una empresa. Devuelve cuántas procesó. */
export async function anonymizeExpiredCases(tenant: Tenant): Promise<number> {
  const pool = tenantPool(tenant);
  const { retentionMonths } = (await getSettings(tenant)).caseRules;
  const ids = (
    await pool.query<{ id: string }>(
      `SELECT id FROM cases
       WHERE status = 'closed' AND anonymized_at IS NULL AND closed_at IS NOT NULL
         AND closed_at < now() - make_interval(months => $1)`,
      [retentionMonths],
    )
  ).rows.map((r) => r.id);
  if (!ids.length) return 0;

  // Los archivos viven fuera de la base (carpeta local o S3): se borran antes que sus registros.
  await removeFilesOfCases(pool, ids);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM case_files WHERE case_id = ANY($1::uuid[])", [ids]);
    await client.query("DELETE FROM case_messages WHERE case_id = ANY($1::uuid[])", [ids]);
    await client.query(
      `UPDATE cases SET
         subject = $2, description = $2,
         reporter_name = NULL, reporter_email = NULL, reporter_phone = NULL, reporter_rut = NULL,
         affected_name = NULL, affected_rut = NULL, affected_email = NULL, representation = NULL,
         involved = '[]', involved_user_ids = '{}',
         occurred_when = NULL, occurred_where = NULL, topic_detail = NULL,
         origin_detail = NULL, other_company = NULL, proposal = NULL, outcome = NULL,
         tracking_key_hash = NULL, totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL,
         anonymized_at = now()
       WHERE id = ANY($1::uuid[])`,
      [ids, REDACTED],
    );
    await client.query("UPDATE case_events SET detail = NULL WHERE case_id = ANY($1::uuid[])", [ids]);
    await client.query("UPDATE case_milestones SET detail = NULL, result = NULL WHERE case_id = ANY($1::uuid[])", [ids]);
    await client.query("UPDATE case_tasks SET title = 'Tarea', detail = NULL WHERE case_id = ANY($1::uuid[])", [ids]);
    await client.query("UPDATE case_deadline_extensions SET reason = $2 WHERE case_id = ANY($1::uuid[])", [ids, REDACTED]);
    await client.query(
      `INSERT INTO case_events (case_id, actor_label, action, detail)
       SELECT unnest($1::uuid[]), 'Sistema', 'Anonimizada por vencimiento del plazo de conservación', $2`,
      [ids, `Plazo de conservación: ${retentionMonths} meses desde el cierre.`],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }

  await auditSystem({
    action: "cases.retention_anonymized",
    targetType: "tenant",
    targetLabel: tenant.name,
    tenantSlug: tenant.slug,
    metadata: { count: ids.length, retentionMonths },
  });
  return ids.length;
}

/** Recorre todas las empresas. Un error en una no detiene a las demás. */
export async function runRetention(): Promise<void> {
  for (const tenant of await listTenants()) {
    try {
      const n = await anonymizeExpiredCases(tenant);
      if (n) console.log(`[conservación] ${tenant.slug}: ${n} denuncia(s) anonimizada(s)`);
    } catch (err) {
      console.error(`[conservación] Falló en ${tenant.slug}`, err);
    }
  }
}
