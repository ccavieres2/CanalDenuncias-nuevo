import type { DayKind, FlowConfig, Owner } from "./flows";

/* Borrador del editor en línea del flujo (página «Flujo de denuncias»). */

/** Borrador: los números como texto para poder editarlos libremente. */
export interface DraftStep {
  key: string;
  title: string;
  description: string;
  days: string;
  dayKind: DayKind;
  required: boolean;
  owner: Owner;
}
export interface Draft {
  ackDays: string;
  closureDays: string;
  dayKind: DayKind;
  steps: DraftStep[];
}

export const MAX_STEPS = 15;

export const toDraft = (c: FlowConfig): Draft => ({
  ackDays: String(c.ackDays),
  closureDays: String(c.closureDays),
  dayKind: c.dayKind,
  steps: c.steps.map((s) => ({ ...s, description: s.description ?? "", days: s.days === null ? "" : String(s.days) })),
});

export const toConfig = (d: Draft): FlowConfig => ({
  ackDays: Number(d.ackDays),
  closureDays: Number(d.closureDays),
  dayKind: d.dayKind,
  steps: d.steps.map((s) => ({
    key: s.key,
    title: s.title.trim(),
    description: s.description.trim() || null,
    days: s.days === "" ? null : Number(s.days),
    dayKind: s.dayKind,
    required: s.required,
    owner: s.owner,
  })),
});

// Se comparan en la misma forma: la base devuelve las claves en otro orden.
export const sameConfig = (a: FlowConfig, b: FlowConfig) => JSON.stringify(toConfig(toDraft(a))) === JSON.stringify(toConfig(toDraft(b)));

export const newStep = (): DraftStep => ({
  key: "",
  title: "",
  description: "",
  days: "",
  dayKind: "business",
  required: true,
  owner: "case_manager",
});

export const numeric = (v: string) => v.replace(/\D/g, "").slice(0, 3);

/** Revisión previa al guardado, con los mismos rangos del backend, para avisar antes de enviar. */
export function draftProblems(d: Draft): string[] {
  const out: string[] = [];
  const ack = Number(d.ackDays);
  const closure = Number(d.closureDays);
  if (!d.ackDays || ack < 1 || ack > 30) out.push("Acuse de recibo: entre 1 y 30 días.");
  if (!d.closureDays || closure < 15 || closure > 365) out.push("Respuesta y cierre: entre 15 y 365 días.");
  else if (ack >= closure) out.push("El acuse de recibo debe ser antes de la respuesta y cierre.");
  const seen = new Set<string>();
  d.steps.forEach((s, i) => {
    const t = s.title.trim().toLowerCase();
    if (!t) out.push(`Paso de la empresa ${i + 1}: falta el nombre.`);
    else if (t.length < 3) out.push(`Paso de la empresa ${i + 1}: el nombre debe tener al menos 3 caracteres.`);
    else if (seen.has(t)) out.push(`Paso de la empresa ${i + 1}: hay otro paso con este nombre.`);
    seen.add(t);
    if (s.days !== "" && Number(s.days) > 365) out.push(`Paso de la empresa ${i + 1}: plazo máximo 365 días.`);
  });
  return out;
}

const FIELD_LABELS: Record<string, string> = {
  ackDays: "Acuse de recibo",
  closureDays: "Respuesta y cierre",
  title: "nombre",
  description: "descripción",
  days: "plazo",
};

/** «config.steps.0.title» → «Paso de la empresa 1, nombre», para que se sepa qué corregir. */
export function fieldLabel(path: string): string {
  const parts = path.split(".").filter((p) => p !== "config");
  if (parts[0] === "steps" && parts[1] !== undefined && /^\d+$/.test(parts[1])) {
    const field = parts[2] ? FIELD_LABELS[parts[2]] ?? parts[2] : null;
    return `Paso de la empresa ${Number(parts[1]) + 1}${field ? `, ${field}` : ""}`;
  }
  return FIELD_LABELS[parts[0] ?? ""] ?? "Pasos";
}
