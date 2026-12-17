import { useOutletContext } from "react-router";
import type { PublicBranding } from "./branding";
import type { LegalFramework } from "./roles";

/** Datos públicos del canal de una empresa (portal del denunciante). */
export interface PublicPortal {
  company: string;
  /** Razón social y RUT del responsable de los datos (pueden faltar si no se completaron en la consola). */
  legalName: string | null;
  taxId: string | null;
  portal: {
    title: string;
    welcome: string;
    policy: string;
    allowAnonymous: boolean;
    contactEmail: string | null;
    reportEmail: string | null;
    phone: string | null;
    inPerson: string | null;
  };
  retentionMonths: number;
  /** Marcos legales en que la empresa habilitó el chat con el denunciante. */
  chatFrameworks: LegalFramework[];
  /** Marcos legales en que el denunciante puede adjuntar archivos (vacío si el plan no incluye evidencias). */
  fileFrameworks: LegalFramework[];
  relations: string[];
  categories: { id: string; name: string; description: string | null; framework: LegalFramework; asksDetail: boolean }[];
  /** Módulos del plan de la empresa que ve el denunciante. */
  features: { authenticator: boolean };
  branding: PublicBranding;
}

export interface PortalContext {
  slug: string;
  /** Prefijo de la API pública de la empresa. */
  apiBase: string;
  /** Ruta base del portal (/:slug/denuncias). */
  basePath: string;
  data: PublicPortal;
}

export const usePortal = () => useOutletContext<PortalContext>();

/** Seguimiento que ve el denunciante con su clave. */
export interface ReporterView {
  code: string;
  subject: string;
  category: string;
  status: "received" | "in_review" | "investigating" | "closed";
  statusLabel: string;
  statusDescription: string;
  receivedAt: string;
  acknowledgedAt: string | null;
  closedAt: string | null;
  isAnonymous: boolean;
  /** La empresa habilitó el chat para esta denuncia (si no, solo recibe los avisos del equipo). */
  chatEnabled: boolean;
  canReply: boolean;
  authenticatorEnabled: boolean;
  /** Sesión de 30 minutos para seguir operando sin volver a ingresar. */
  session: string;
  messages: { id: string; sender: "reporter" | "staff"; body: string; createdAt: string; readAt: string | null }[];
  files: { id: string; name: string; sizeBytes: number; createdAt: string }[];
  /** El plan de la empresa incluye evidencias adjuntas. */
  evidenceEnabled: boolean;
  /** El plan incluye la app de autenticación (si ya la asoció, igual puede quitarla). */
  authenticatorAvailable: boolean;
  /** Desde que la denuncia pasó a revisión y hasta su cierre. */
  canUpload: boolean;
  fileLimits: { maxBytes: number; maxFiles: number; maxTotalBytes: number; extensions: string[]; used: number };
}

export const PUBLIC_STEPS: { key: ReporterView["status"]; label: string }[] = [
  { key: "received", label: "Recibida" },
  { key: "in_review", label: "En revisión" },
  { key: "investigating", label: "En investigación" },
  { key: "closed", label: "Cerrada" },
];
