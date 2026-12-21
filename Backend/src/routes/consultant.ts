import { Router } from "express";
import { HttpError } from "../errors.js";
import { requireRole } from "../middleware/auth.js";
import { consultantAccounts, findAccount } from "../services/accounts.js";
import { audit } from "../services/audit.js";
import { publicBranding } from "../services/branding.js";
import { signAccessToken } from "../services/auth.js";
import { hasActiveGrant, listConsultantTenants } from "../services/consultants.js";
import { CONSULTANT_SESSION, issueSession } from "../services/session-cookie.js";
import { findTenantBySlug, tenantPool } from "../services/tenants.js";
import { authFlowRouter } from "./auth-flow.js";

/**
 * Portal de consultores BeeHives (/api/consultant): una sola cuenta para todas las empresas en que asesora.
 * Tras la contraseña y el 2FA ve sus empresas con acceso vigente y entra a la que elija; esa sesión es la de la
 * empresa (cookie cd_t_<slug>), como client_admin con las restricciones de consultor externo.
 */
export const consultantRouter = Router();

consultantRouter.use((req, _res, next) => {
  req.consultantPortal = true;
  next();
});

consultantRouter.use(
  "/auth",
  authFlowRouter({
    roles: ["consultant"],
    store: () => consultantAccounts,
    scope: () => CONSULTANT_SESSION,
    organization: () => "Consultores BeeHives",
    loginPath: () => "/consultor/login",
  }),
);

// Responde aunque haya un cambio de contraseña pendiente, para que el frontend lo sepa.
consultantRouter.get("/auth/me", requireRole("consultant", { allowPendingPasswordChange: true }), async (req, res) => {
  const account = (await findAccount(consultantAccounts, req.actor!.id))!;
  res.json({
    user: {
      id: account.id,
      name: account.name,
      email: account.email,
      role: "consultant",
      mustChangePassword: account.must_change_password,
      mfaEnabledAt: account.totp_enabled_at,
      recoveryCodesRemaining: account.recovery_codes.length,
      passwordChangedAt: account.password_changed_at,
    },
  });
});

consultantRouter.use(requireRole("consultant"));

/** Empresas a las que tiene acceso vigente. */
consultantRouter.get("/tenants", async (req, res) => {
  const tenants = await listConsultantTenants(req.actor!.id);
  // Logo de cada empresa para reconocerla en la lista; si una base no responde, la tarjeta queda con sus iniciales.
  const logos = await Promise.all(
    tenants.map(async (t) => {
      const tenant = await findTenantBySlug(t.slug).catch(() => null);
      return tenant ? (await publicBranding(tenant).catch(() => null))?.logoUrl ?? null : null;
    }),
  );
  res.json({
    tenants: tenants.map((t, i) => ({ slug: t.slug, name: t.name, expiresAt: t.expires_at, logoUrl: logos[i] })),
  });
});

/** Entra a una empresa: abre la sesión de esa empresa (su cookie) y lo registra en su auditoría. */
consultantRouter.post("/tenants/:slug/enter", async (req, res) => {
  const actor = req.actor!;
  const tenant = await findTenantBySlug(String(req.params.slug));
  if (!tenant || tenant.status !== "active" || !(await hasActiveGrant(tenant, actor.id))) {
    throw new HttpError(404, "No tienes acceso vigente a esta empresa");
  }
  const mirror = await tenantPool(tenant).query(
    "UPDATE users SET last_login_at = now() WHERE id = $1 AND external_consultant AND is_active RETURNING id",
    [actor.id],
  );
  if (!mirror.rowCount) throw new HttpError(404, "No tienes acceso vigente a esta empresa");
  await audit(req, {
    action: "auth.login",
    actor: { id: actor.id, email: actor.email, role: "client_admin" },
    tenantSlug: tenant.slug,
    metadata: { method: "consultant" },
  });
  res.json({
    slug: tenant.slug,
    token: issueSession(req, res, signAccessToken({ sub: actor.id, role: "client_admin", tenant: tenant.slug }), tenant.slug),
  });
});
