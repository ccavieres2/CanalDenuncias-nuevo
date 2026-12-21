import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { BrandLogo } from "../../components/Brand";
import { ChangePasswordForm } from "../../components/ChangePasswordForm";
import { Alert, Avatar, Button, EmptyState, FullPageSpinner, Icon, Modal, Panel } from "../../components/ui";
import { ApiError, api } from "../../lib/api";
import { CONSULTANT_SCOPE, clearToken, getToken, setToken, tenantScope } from "../../lib/session";
import { formatDate, initials } from "../../lib/ui-helpers";

interface ConsultantUser {
  id: string;
  name: string;
  email: string;
}

interface ConsultantTenant {
  slug: string;
  name: string;
  expiresAt: string;
  logoUrl: string | null;
}

/**
 * Inicio del consultor: empresas con acceso vigente. Al elegir una, el backend abre la sesión de esa empresa y se
 * pasa a su panel (como administrador del canal, sin acceso a denuncias).
 */
export function ConsultantHomePage() {
  const navigate = useNavigate();
  const [token, setTokenState] = useState(() => getToken(CONSULTANT_SCOPE));
  const [user, setUser] = useState<ConsultantUser | null>(null);
  const [tenants, setTenants] = useState<ConsultantTenant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [entering, setEntering] = useState<string | null>(null);
  const [changingPassword, setChangingPassword] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const logout = useCallback(() => {
    clearToken(CONSULTANT_SCOPE);
    navigate("/consultor/login", { replace: true });
  }, [navigate]);

  useEffect(() => {
    if (!token) return logout();
    api<{ user: ConsultantUser }>("/consultant/auth/me", { token })
      .then((res) => setUser(res.user))
      .catch(logout);
    api<{ tenants: ConsultantTenant[] }>("/consultant/tenants", { token })
      .then((res) => setTenants(res.tenants))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) return logout();
        setError(err instanceof ApiError ? err.message : "Error inesperado");
      });
  }, [token, logout]);

  async function enter(slug: string) {
    setError(null);
    setEntering(slug);
    try {
      const res = await api<{ token: string; slug: string }>(`/consultant/tenants/${slug}/enter`, { method: "POST", token });
      setToken(tenantScope(res.slug), res.token);
      navigate(`/${res.slug}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return logout();
      setError(err instanceof ApiError ? err.message : "Error inesperado");
      setEntering(null);
    }
  }

  if (!user || !token) return <FullPageSpinner />;

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <BrandLogo tone="light" className="h-7" />
            <span className="hidden text-sm text-gray-500 sm:inline">Portal de consultores</span>
          </div>
          <div className="flex items-center gap-3">
            <Avatar label={initials(user.name)} className="size-8 text-xs" />
            <div className="hidden min-w-0 sm:block">
              <p className="truncate text-sm font-medium text-gray-900">{user.name}</p>
              <p className="truncate text-xs text-gray-500">{user.email}</p>
            </div>
            <Button variant="link" onClick={() => setChangingPassword(true)}>
              Contraseña
            </Button>
            <Button onClick={logout}>Salir</Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900">Tus empresas</h1>
          <p className="mt-1 text-sm text-gray-500">
            Elige la empresa en la que vas a trabajar. Configuras su canal como administrador, sin acceso a las
            denuncias. Cada acceso dura 15 días y la empresa puede revocarlo en cualquier momento.
          </p>
        </div>

        {flash && <Alert type="success">{flash}</Alert>}
        {error && <Alert>{error}</Alert>}

        <Panel flush>
          {tenants === null ? (
            <p className="px-6 py-16 text-center text-sm text-gray-500 animate-loading">Cargando…</p>
          ) : tenants.length === 0 ? (
            <EmptyState
              title="No tienes empresas asignadas"
              description="Cuando BeeHives o una empresa te otorgue acceso, aparecerá aquí."
            />
          ) : (
            <ul className="divide-y divide-line-soft">
              {tenants.map((t) => (
                <li key={t.slug} className="flex flex-wrap items-center gap-4 px-5 py-4 sm:px-6">
                  {t.logoUrl ? (
                    <img
                      src={t.logoUrl}
                      alt={t.name}
                      className="size-10 shrink-0 rounded-lg border border-line-soft bg-white object-contain p-1"
                    />
                  ) : (
                    <Avatar label={initials(t.name)} className="size-10 text-xs" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-gray-900">{t.name}</p>
                    <p className="text-sm text-gray-500">Acceso hasta el {formatDate(t.expiresAt)}</p>
                  </div>
                  <Button variant="primary" loading={entering === t.slug} onClick={() => enter(t.slug)}>
                    Entrar
                    <Icon name="chevron" className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </main>

      {changingPassword && (
        <Modal title="Cambiar contraseña" onClose={() => setChangingPassword(false)}>
          <ChangePasswordForm
            apiBase="/consultant"
            token={token}
            onChanged={(next) => {
              setToken(CONSULTANT_SCOPE, next);
              setTokenState(next);
              setChangingPassword(false);
              setFlash("Tu contraseña se cambió. Se cerraron tus otras sesiones, también las abiertas en las empresas.");
            }}
          />
        </Modal>
      )}
    </div>
  );
}
