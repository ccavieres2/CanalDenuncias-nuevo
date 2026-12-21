import { Link } from "react-router";
import { KeyValue, PageHeader, Panel } from "../../components/ui";
import { buttonClass } from "../../lib/ui-helpers";
import { useChannel } from "../../lib/channel-context";
import { ROLES, ROLE_ORDER, hasScopedRole } from "../../lib/roles";
import { AccountView } from "../AccountPage";

/** "Mi cuenta" en el panel de una empresa, con el rol y las categorías del usuario. */
export function ChannelAccountPage() {
  const { user, token, logout, updateToken, apiBase, basePath } = useChannel();
  const role = ROLES[user.activeRole];

  // Consultor BeeHives: su contraseña y su 2FA son los de su cuenta de consultor, no de esta empresa.
  if (user.externalConsultant) {
    return (
      <>
        <PageHeader title="Mi cuenta" />
        <Panel title="Cuenta de consultor BeeHives">
          <dl className="space-y-5">
            <KeyValue label="Nombre">{user.name}</KeyValue>
            <KeyValue label="Correo">{user.email}</KeyValue>
            <KeyValue label="Rol en este canal">{role.label} (consultor, sin acceso a denuncias)</KeyValue>
          </dl>
          <p className="mt-5 text-sm leading-relaxed text-gray-500">
            Tu contraseña y tu verificación en dos pasos se administran en el portal de consultores. Desde ahí también
            puedes cambiar de empresa.
          </p>
          <Link to="/consultor" className={buttonClass("normal", "mt-5")}>
            Ir al portal de consultores
          </Link>
        </Panel>
      </>
    );
  }

  return (
    <AccountView
      apiBase={apiBase}
      token={token}
      logout={logout}
      updateToken={updateToken}
      roleLabel={role.label}
      homePath={basePath}
    >
      <Panel title="Tu rol en el canal">
        <dl className="space-y-5">
          <KeyValue label="Rol activo">{role.label}</KeyValue>
          {user.roles.length > 1 && (
            <KeyValue label="Tus roles">
              {ROLE_ORDER.filter((r) => user.roles.includes(r))
                .map((r) => ROLES[r].label)
                .join(", ")}
            </KeyValue>
          )}
          {user.area && <KeyValue label="Área">{user.area}</KeyValue>}
          <KeyValue label="Categorías">
            {!hasScopedRole(user.roles)
              ? "No aplica: no gestionas denuncias"
              : user.categories?.length
                ? user.categories.join(", ")
                : "Sin categorías a cargo"}
          </KeyValue>
        </dl>
        <p className="mt-5 text-sm leading-relaxed text-gray-500">
          Tus roles, tu área y tus categorías los asigna el administrador del canal.
        </p>
      </Panel>
    </AccountView>
  );
}
