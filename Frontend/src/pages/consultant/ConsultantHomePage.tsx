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
  // Hora de referencia para los días restantes de cada acceso (fija mientras la página está abierta).
  const [now] = useState(() => Date.now());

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
      <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <BrandLogo tone="light" className="h-7 shrink-0" />
            <span className="hidden border-l border-line pl-3 text-sm font-medium text-gray-500 sm:inline">
              Portal de consultores
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar label={initials(user.name)} className="size-9 text-xs" />
              <div className="hidden min-w-0 md:block">
                <p className="truncate text-sm font-medium text-gray-900">{user.name}</p>
                <p className="truncate text-xs text-gray-500">{user.email}</p>
              </div>
            </div>
            <span className="hidden h-8 border-l border-line md:block" aria-hidden />
            <Button variant="link" onClick={() => setChangingPassword(true)}>
              <Icon name="key" className="size-4" />
              Contraseña
            </Button>
            <Button onClick={logout}>
              <Icon name="logout" className="size-4" />
              Salir
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">Tus empresas</h1>
            <p className="mt-2 text-sm leading-relaxed text-gray-500">
              Elige la empresa en la que vas a trabajar. Configuras su canal como administrador, sin acceso a las
              denuncias. Cada acceso dura 15 días y la empresa puede revocarlo en cualquier momento.
            </p>
          </div>
          {tenants && tenants.length > 0 && (
            <span className="rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent">
              {tenants.length} {tenants.length === 1 ? "empresa" : "empresas"}
            </span>
          )}
        </div>

        {flash && <Alert type="success">{flash}</Alert>}
        {error && <Alert>{error}</Alert>}

        {tenants === null ? (
          <Panel>
            <p className="py-10 text-center text-sm text-gray-500 animate-loading">Cargando…</p>
          </Panel>
        ) : tenants.length === 0 ? (
          <Panel>
            <EmptyState
              title="No tienes empresas asignadas"
              description="Cuando BeeHives o una empresa te otorgue acceso, aparecerá aquí."
            />
          </Panel>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {tenants.map((t) => {
              const days = Math.max(0, Math.ceil((new Date(t.expiresAt).getTime() - now) / 86_400_000));
              const soon = days <= 3;
              return (
                <li
                  key={t.slug}
                  className="flex flex-col rounded-2xl border border-line bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="flex h-20 items-center justify-center rounded-xl bg-gray-50 p-3">
                    {t.logoUrl ? (
                      <img src={t.logoUrl} alt={t.name} className="max-h-full max-w-[70%] object-contain" />
                    ) : (
                      <Avatar label={initials(t.name)} className="size-14 text-base" />
                    )}
                  </div>
                  <p className="mt-5 truncate text-lg font-semibold tracking-tight text-gray-900" title={t.name}>
                    {t.name}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-500">
                    <Icon name="clock" className="size-4 text-gray-400" />
                    Hasta el {formatDate(t.expiresAt)}
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${
                        soon ? "bg-amber-50 text-amber-800" : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {days === 1 ? "queda 1 día" : `quedan ${days} días`}
                    </span>
                  </p>
                  <Button
                    variant="primary"
                    className="mt-6 w-full justify-center"
                    loading={entering === t.slug}
                    onClick={() => enter(t.slug)}
                  >
                    Entrar
                    <Icon name="chevron" className="size-3.5" />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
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
