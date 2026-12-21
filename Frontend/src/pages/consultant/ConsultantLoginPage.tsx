import { Navigate, useNavigate } from "react-router";
import { LoginCard } from "../../components/LoginCard";
import { CONSULTANT_SCOPE, getToken, setToken } from "../../lib/session";

/** Ingreso de los consultores BeeHives: una sola cuenta para todas las empresas en que asesoran. */
export function ConsultantLoginPage() {
  const navigate = useNavigate();
  if (getToken(CONSULTANT_SCOPE)) return <Navigate to="/consultor" replace />;

  return (
    <LoginCard
      caption="Portal de consultores"
      headline="Asesoría en la configuración de canales de denuncias"
      tagline="Ingresa una sola vez y elige la empresa en la que vas a trabajar. Cada acceso es temporal y queda registrado en la auditoría de la empresa."
      description="Ingresa con tu cuenta de consultor BeeHives."
      apiBase="/consultant"
      onAuthenticated={(token) => {
        setToken(CONSULTANT_SCOPE, token);
        navigate("/consultor", { replace: true });
      }}
    />
  );
}
