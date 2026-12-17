/** Helpers de estilo y formato compartidos por los componentes. */

import { twMerge } from "tailwind-merge";

export type Variant = "primary" | "normal" | "danger" | "link";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-white shadow-sm hover:bg-accent-hover",
  normal: "bg-white text-gray-800 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50",
  danger: "bg-white text-red-700 shadow-sm ring-1 ring-inset ring-red-200 hover:bg-red-50",
  link: "text-gray-700 hover:bg-gray-100 hover:text-gray-900",
};

/** Clases de botón. `extra` puede sobrescribir las base (p. ej. "h-9" o "px-0") gracias a twMerge. */
export function buttonClass(variant: Variant = "normal", extra = "") {
  return twMerge(
    "inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold whitespace-nowrap transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight disabled:cursor-not-allowed disabled:opacity-50",
    VARIANTS[variant],
    extra,
  );
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** Tamaño legible: 850 KB, 3,4 MB, 1,2 GB. */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toLocaleString("es-CL", { maximumFractionDigits: 1 })} MB`;
  return `${(bytes / 1024 ** 3).toLocaleString("es-CL", { maximumFractionDigits: 2 })} GB`;
}

export function formatDate(value: string | null, withTime = false): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("es-CL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

/** Fecha de los hechos: AAAA-MM-DD → dd-mm-aaaa. Las denuncias antiguas (texto libre) se muestran tal cual. */
export function formatOccurred(value: string | null | undefined): string {
  if (!value) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : value;
}

/** Hoy en formato AAAA-MM-DD (hora local), para el máximo de un calendario. */
/** Plazo en meses como texto: «5 años», «2 años y 6 meses», «18 meses» → «1 año y 6 meses». */
export function formatMonths(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const years = y ? `${y} ${y === 1 ? "año" : "años"}` : "";
  const rest = m ? `${m} ${m === 1 ? "mes" : "meses"}` : "";
  return [years, rest].filter(Boolean).join(" y ");
}

export const todayIso = () => new Date().toLocaleDateString("en-CA");
