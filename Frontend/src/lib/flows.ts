/** Flujos de gestión de la empresa (plantillas versionadas por marco legal; Ley Karin no se edita). */
export type FlowFramework = "ley_20393" | "ley_21719" | "internal";
export type DayKind = "calendar" | "business";
export type Owner = "case_manager" | "investigator";

export interface FlowStep {
  key: string;
  title: string;
  description: string | null;
  days: number | null;
  dayKind: DayKind;
  required: boolean;
  owner: Owner;
}

export interface FlowConfig {
  ackDays: number;
  closureDays: number;
  dayKind: DayKind;
  steps: FlowStep[];
}

/** Vista del administrador: incluye hitos legales e historial de versiones. */
export interface FlowView {
  framework: FlowFramework;
  version: number | null;
  config: FlowConfig;
  updatedAt: string | null;
  updatedBy: string | null;
  lawSteps: { label: string; detail: string }[];
  history: { version: number; note: string | null; createdAt: string | null; createdBy: string | null; openCases: number }[];
}

export interface FlowOverview {
  flows: FlowView[];
  defaultConfig: FlowConfig;
}

/** Lo que ven los demás roles: solo el flujo vigente. */
export type CurrentFlow = Pick<FlowView, "framework" | "version" | "config">;

/** Flujo recomendado (mismo que DEFAULT_FLOW del backend), mientras carga o si el plan no lo incluye. */
export const DEFAULT_FLOW: FlowConfig = { ackDays: 7, closureDays: 90, dayKind: "calendar", steps: [] };

export const daysLabel = (days: number, kind: DayKind) =>
  `${days} ${days === 1 ? "día" : "días"} ${
    kind === "business" ? (days === 1 ? "hábil" : "hábiles") : days === 1 ? "corrido" : "corridos"
  }`;
