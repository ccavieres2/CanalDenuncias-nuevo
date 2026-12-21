import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { initials } from "../lib/ui-helpers";
import { Brand, BrandLogo, BrandMark } from "./Brand";
import { MenuIcon, type NavIconName } from "./NavIcon";
import { Avatar, Icon } from "./ui";

type IconName = Parameters<typeof Icon>[0]["name"];

export interface NavSection {
  title: string;
  /** hidden: el ítem no se muestra (por ejemplo, un módulo que el plan de la empresa no incluye). */
  /** icon: un ícono del menú (NavIcon, diseño BeeHives) o, si no tiene uno propio, un ícono general (Icon). */
  items: { to: string; label: string; icon: NavIconName | IconName; end?: boolean; hidden?: boolean }[];
}

/** Roles entre los que la persona puede cambiar (solo si tiene más de uno). */
export interface RoleSwitch {
  options: { value: string; label: string }[];
  active: string;
  onSwitch: (value: string) => Promise<void>;
}

interface ShellProps {
  nav: NavSection[];
  /** Texto bajo la marca: "Consola de administración" o el nombre de la empresa. */
  caption: string;
  user: { name: string; email: string };
  /** Rol visible en el menú de usuario. */
  roleLabel: string;
  accountPath: string;
  onLogout: () => void;
  /** Consultor BeeHives: vuelve a su portal para elegir otra empresa. */
  onSwitchOrg?: () => void;
  roleSwitch?: RoleSwitch;
  /** Logo de la empresa (panel de cada empresa). */
  orgLogoUrl?: string | null;
  /** Variables de color de la marca de la empresa. */
  style?: CSSProperties;
  /** Panel de una empresa: al pie del menú va «Powered by BeeHives» en vez de la cuenta del usuario. */
  poweredBy?: boolean;
  /** Acciones junto al menú de usuario (p. ej., la campana de alertas). */
  headerActions?: ReactNode;
  children: ReactNode;
}

const COLLAPSE_KEY = "cd_nav_collapsed";

/**
 * Estructura común de las consolas (BeeHives y cada empresa): navegación lateral
 * fija en escritorio, deslizable en móvil, y barra superior con el menú de usuario.
 */
export function ConsoleShell({
  nav,
  caption,
  user,
  roleLabel,
  accountPath,
  onLogout,
  onSwitchOrg,
  roleSwitch,
  orgLogoUrl,
  style,
  poweredBy,
  headerActions,
  children,
}: ShellProps) {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  // Escritorio: la barra lateral se puede contraer a solo íconos. Se recuerda en este navegador (si no se puede
  // guardar, por ejemplo en modo privado, simplemente parte expandida).
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleCollapsed = () =>
    setCollapsed((v) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, v ? "0" : "1");
      } catch {
        // Sin almacenamiento: el cambio dura solo esta visita.
      }
      return !v;
    });

  // Menú móvil: se cierra con Escape y bloquea el scroll de fondo mientras está abierto.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  const sidebar = (onNavigate?: () => void, compact = false) => (
    <Sidebar
      collapsed={compact}
      nav={nav}
      caption={caption}
      user={user}
      accountPath={accountPath}
      onLogout={onLogout}
      onSwitchOrg={onSwitchOrg}
      onNavigate={onNavigate}
      orgLogoUrl={orgLogoUrl}
      poweredBy={poweredBy}
    />
  );

  return (
    <div className="min-h-screen bg-canvas" style={style}>
      {/* Navegación lateral fija (escritorio) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 hidden transition-[width] duration-200 ease-out lg:block ${collapsed ? "w-[4.5rem]" : "w-64"}`}
      >
        {sidebar(undefined, collapsed)}
      </aside>

      {/* Navegación deslizable (móvil y tablet) */}
      <div className={`fixed inset-0 z-50 lg:hidden ${menuOpen ? "" : "pointer-events-none"}`} aria-hidden={!menuOpen}>
        <div
          onClick={() => setMenuOpen(false)}
          className={`absolute inset-0 bg-brand-ink/60 backdrop-blur-[2px] transition-opacity duration-200 ${
            menuOpen ? "opacity-100" : "opacity-0"
          }`}
        />
        <div
          role="dialog"
          aria-modal
          aria-label="Menú"
          className={`absolute inset-y-0 left-0 w-[min(18rem,85vw)] shadow-pop transition-transform duration-200 ease-out ${
            menuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          {sidebar(() => setMenuOpen(false))}
          <button
            onClick={() => setMenuOpen(false)}
            aria-label="Cerrar menú"
            className="absolute top-4 right-3 rounded-md p-2 text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <Icon name="close" />
          </button>
        </div>
      </div>

      <div className={`transition-[padding] duration-200 ease-out ${collapsed ? "lg:pl-[4.5rem]" : "lg:pl-64"}`}>
        {/* Barra superior */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line bg-white/85 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <button
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menú"
              className="-ml-1 rounded-lg p-2 text-gray-600 transition hover:bg-gray-100 hover:text-gray-900"
            >
              <Icon name="menu" className="size-5" />
            </button>
            {orgLogoUrl ? (
              <img src={orgLogoUrl} alt={caption} className="h-8 w-auto max-w-[120px] shrink-0 object-contain" />
            ) : (
              <BrandMark className="h-8 w-auto shrink-0" />
            )}
            <span className="truncate text-[15px] font-semibold text-gray-900">{caption}</span>
          </div>
          <button
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expandir menú" : "Contraer menú"}
            title={collapsed ? "Expandir menú" : "Contraer menú"}
            aria-expanded={!collapsed}
            className="-ml-2 hidden shrink-0 rounded-lg p-2 text-gray-600 transition hover:bg-gray-100 hover:text-gray-900 lg:block"
          >
            <Icon name="menu" className="size-5" />
          </button>
          {import.meta.env.DEV ? (
            <span className="hidden items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-600/15 ring-inset lg:inline-flex">
              <span className="size-1.5 rounded-full bg-amber-500" />
              Entorno de desarrollo
            </span>
          ) : null}
          <span className="hidden flex-1 lg:block" />
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {headerActions}
            <UserMenu user={user} roleLabel={roleLabel} accountPath={accountPath} onLogout={onLogout} onSwitchOrg={onSwitchOrg} roleSwitch={roleSwitch} />
          </div>
        </header>

        <main className="px-4 py-6 sm:px-6 sm:py-8 lg:px-8 xl:px-10">
          {/* La clave por ruta vuelve a montar la página al navegar, para que siempre entre con la animación. */}
          <div key={pathname} className="page-enter mx-auto max-w-[1800px]">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

function Sidebar({
  collapsed = false,
  nav,
  caption,
  user,
  accountPath,
  onLogout,
  onSwitchOrg,
  onNavigate,
  orgLogoUrl,
  poweredBy,
}: Omit<ShellProps, "roleLabel" | "children" | "roleSwitch" | "style"> & {
  onNavigate?: () => void;
  /** Contraída (escritorio): solo íconos, con el nombre como tooltip. */
  collapsed?: boolean;
}) {
  return (
    <div className="flex h-full flex-col bg-nav">
      {/* En el menú móvil se deja espacio a la derecha para el botón de cerrar. */}
      {collapsed ? (
        <div className="flex h-16 shrink-0 items-center justify-center border-b border-nav-line">
          {orgLogoUrl ? (
            <img src={orgLogoUrl} alt={caption} className="size-9 rounded-md bg-white object-contain p-0.5" />
          ) : (
            <BrandMark className="size-8" />
          )}
        </div>
      ) : (
        <div className="border-b border-nav-line px-6 pt-7 pb-6 max-lg:pr-14">
          {/* Logo de la empresa si lo configuró; si no, el de BeeHives. */}
          <Brand stacked caption={caption} logoUrl={orgLogoUrl} />
        </div>
      )}

      <nav className={`scrollbar-nav flex-1 overflow-x-hidden overflow-y-auto px-3 py-5 ${collapsed ? "space-y-3" : "space-y-6"}`}>
        {nav.map((section, index) => (
          <div key={section.title}>
            {collapsed ? (
              index > 0 && <div className="mx-2 mb-3 border-t border-nav-line" aria-hidden />
            ) : (
              <p className="px-3 pb-2 text-[11px] font-semibold tracking-[0.08em] text-white/35 uppercase">{section.title}</p>
            )}
            <div className="space-y-1">
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  title={collapsed ? item.label : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `relative flex items-center gap-3 rounded-lg py-2.5 ${collapsed ? "justify-center px-0" : "px-3"} text-sm font-semibold tracking-tight text-white transition ${
                      isActive ? "bg-white/[0.12]" : "hover:bg-nav-hover"
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <span className="absolute inset-y-2 -left-3 w-1 rounded-r-full bg-nav-accent" />}
                      <MenuIcon name={item.icon} className={`size-5 shrink-0 ${isActive ? "text-nav-accent" : ""}`} />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {onSwitchOrg && (
        <div className="border-t border-nav-line px-3 py-3">
          <button
            onClick={onSwitchOrg}
            title={collapsed ? "Cambiar de empresa" : undefined}
            aria-label={collapsed ? "Cambiar de empresa" : undefined}
            className={`flex w-full cursor-pointer items-center gap-3 rounded-lg py-2.5 ${collapsed ? "justify-center px-0" : "px-3"} text-sm font-semibold tracking-tight text-white transition hover:bg-nav-hover`}
          >
            <MenuIcon name="building" className="size-5 shrink-0" />
            {!collapsed && <span className="truncate">Cambiar de empresa</span>}
          </button>
        </div>
      )}

      {collapsed ? (
        <div className="flex justify-center border-t border-nav-line p-3">
          {poweredBy ? (
            <BrandMark className="size-6 opacity-80" />
          ) : (
            <button
              onClick={onLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="rounded-md p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
            >
              <Icon name="logout" />
            </button>
          )}
        </div>
      ) : poweredBy ? (
        <div className="flex items-center gap-2.5 border-t border-nav-line px-6 py-4">
          <span className="text-xs font-semibold tracking-tight text-white">Powered by</span>
          <BrandLogo tone="dark" className="h-[18px]" />
        </div>
      ) : (
        <div className="border-t border-nav-line p-3">
          <div className="flex items-center gap-1">
            <Link
              to={accountPath}
              onClick={onNavigate}
              title="Mi cuenta"
              className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-white/[0.06]"
            >
              <Avatar label={initials(user.name)} className="size-9 bg-white/10 text-sm text-white" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-white">{user.name}</p>
                <p className="truncate text-xs text-white/50">{user.email}</p>
              </div>
            </Link>
            <button
              onClick={onLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="rounded-md p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
            >
              <Icon name="logout" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function UserMenu({
  user,
  roleLabel,
  accountPath,
  onLogout,
  onSwitchOrg,
  roleSwitch,
}: Pick<ShellProps, "user" | "roleLabel" | "accountPath" | "onLogout" | "onSwitchOrg" | "roleSwitch">) {
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  const canSwitch = roleSwitch && roleSwitch.options.length > 1;

  async function switchTo(value: string) {
    if (!roleSwitch || value === roleSwitch.active) return setOpen(false);
    setSwitching(value);
    try {
      await roleSwitch.onSwitch(value);
      setOpen(false);
    } finally {
      setSwitching(null);
    }
  }
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Menú de usuario"
        className="flex items-center gap-2.5 rounded-full py-1 pr-1 pl-1 transition hover:bg-gray-100 sm:pr-2"
      >
        <Avatar label={initials(user.name)} className="size-8 text-xs" />
        <span className="hidden text-sm font-medium text-gray-700 sm:inline">{user.name}</span>
        <Icon
          name="chevron"
          className={`hidden size-3.5 text-gray-400 transition-transform sm:block ${open ? "-rotate-90" : "rotate-90"}`}
        />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-[min(18rem,calc(100vw-2rem))] origin-top-right animate-pop-in overflow-hidden rounded-xl border border-line bg-white shadow-pop">
          <div className="flex items-center gap-3 px-4 py-4">
            <Avatar label={initials(user.name)} className="size-10 text-sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-gray-900">{user.name}</p>
              <p className="truncate text-sm text-gray-500">{user.email}</p>
            </div>
          </div>
          {canSwitch ? (
            <div className="border-t border-line-soft py-2">
              <p className="px-4 pt-1 pb-2 text-[11px] font-semibold tracking-[0.08em] text-gray-400 uppercase">Cambiar de rol</p>
              {roleSwitch.options.map((o) => {
                const active = o.value === roleSwitch.active;
                return (
                  <button
                    key={o.value}
                    onClick={() => switchTo(o.value)}
                    disabled={switching !== null}
                    className={`flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm transition disabled:opacity-60 ${
                      active ? "font-medium text-accent" : "text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    <span className="flex size-4 shrink-0 items-center justify-center">
                      {switching === o.value ? (
                        <span className="size-3.5 animate-spin rounded-full border-2 border-accent border-r-transparent" />
                      ) : (
                        active && <Icon name="check" className="size-4 text-highlight-text" />
                      )}
                    </span>
                    {o.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="border-t border-line-soft px-4 py-3">
              <span className="rounded-md bg-accent-soft px-2 py-1 text-xs font-medium text-accent">{roleLabel}</span>
            </div>
          )}
          <Link
            to={accountPath}
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2.5 border-t border-line-soft px-4 py-3 text-left text-sm text-gray-700 transition hover:bg-gray-50"
          >
            <Icon name="settings" className="size-4 text-gray-400" />
            Mi cuenta
          </Link>
          {onSwitchOrg && (
            <button
              onClick={() => {
                setOpen(false);
                onSwitchOrg();
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 border-t border-line-soft px-4 py-3 text-left text-sm text-gray-700 transition hover:bg-gray-50"
            >
              <Icon name="building" className="size-4 text-gray-400" />
              Cambiar de empresa
            </button>
          )}
          <button
            onClick={onLogout}
            className="flex w-full items-center gap-2.5 border-t border-line-soft px-4 py-3 text-left text-sm text-gray-700 transition hover:bg-gray-50"
          >
            <Icon name="logout" className="size-4 text-gray-400" />
            Cerrar sesión
          </button>
        </div>
      )}
    </div>
  );
}
