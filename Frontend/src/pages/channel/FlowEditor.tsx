import { useEffect, useRef } from "react";
import { Alert, Button, Field, Icon, Select, TextArea, Toggle } from "../../components/ui";
import { type DraftStep, numeric } from "../../lib/flow-draft";
import type { DayKind, Owner } from "../../lib/flows";

/*
 * Piezas de la edición en línea del flujo (solo client_admin con el módulo de flujos). Se edita sobre la misma línea
 * de tiempo que ven todos los roles, para que el cliente vea al tiro cómo queda el recorrido de la denuncia.
 */

/** Chip de plazo que se puede tocar para editarlo. */
export function EditableChip({ text, active, onClick }: { text: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={active}
      title="Cambiar el plazo"
      className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset transition ${
        active
          ? "bg-accent-soft text-accent ring-accent/40"
          : "bg-gray-50 text-gray-600 ring-gray-500/15 hover:bg-accent-soft hover:text-accent hover:ring-accent/40"
      }`}
    >
      <Icon name="clock" className="size-3" />
      {text} · referencial
      <Icon name="pencil" className="size-3 opacity-70" />
    </button>
  );
}

/** Ajuste rápido de un plazo de referencia (acuse o cierre), justo debajo del paso. */
export function DeadlineEditor({
  label,
  value,
  dayKind,
  hint,
  onChange,
  onDayKind,
  onClose,
}: {
  label: string;
  value: string;
  dayKind: DayKind;
  hint: string;
  onChange: (v: string) => void;
  onDayKind: (k: DayKind) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.select(), []);
  return (
    <div className="mt-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-accent/30">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block w-28">
          <span className="block text-sm font-medium text-gray-800">{label}</span>
          <input
            ref={ref}
            inputMode="numeric"
            value={value}
            onChange={(e) => onChange(numeric(e.target.value))}
            onKeyDown={(e) => e.key === "Enter" && onClose()}
            className="mt-2 block h-10 w-full rounded-lg border border-gray-300 px-3 text-base shadow-sm outline-none focus:border-highlight focus:ring-4 focus:ring-highlight/20 sm:text-sm"
          />
        </label>
        <DayKindSwitch value={dayKind} onChange={onDayKind} />
        <Button type="button" onClick={onClose}>
          <Icon name="check" className="size-4" />
          Listo
        </Button>
      </div>
      <p className="mt-2 text-xs text-gray-500">{hint} El tipo de días aplica a ambos plazos de referencia.</p>
    </div>
  );
}

function DayKindSwitch({ value, onChange }: { value: DayKind; onChange: (k: DayKind) => void }) {
  return (
    <div className="inline-grid h-10 grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1" role="radiogroup" aria-label="Tipo de días">
      {(["calendar", "business"] as DayKind[]).map((k) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          onClick={() => onChange(k)}
          className={`cursor-pointer rounded-md px-3 text-sm font-medium transition ${
            value === k ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-800"
          }`}
        >
          {k === "calendar" ? "Corridos" : "Hábiles"}
        </button>
      ))}
    </div>
  );
}

/** Formulario de un paso de la empresa, abierto en su lugar dentro del flujo. */
export function StepForm({
  step,
  index,
  count,
  onChange,
  onMove,
  onRemove,
  onClose,
}: {
  step: DraftStep;
  index: number;
  count: number;
  onChange: (patch: Partial<DraftStep>) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-accent/30">
      <div className="space-y-4">
        <Field
          label="Nombre del paso"
          value={step.title}
          maxLength={120}
          autoFocus
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder="Ej.: Informar al Comité de Ética"
        />
        <TextArea
          label="Qué se hace (opcional)"
          rows={2}
          maxLength={500}
          value={step.description}
          onChange={(e) => onChange({ description: e.target.value })}
        />
        <div className="grid gap-4 sm:grid-cols-[8rem_auto] sm:items-end">
          <label className="block">
            <span className="block text-sm font-medium text-gray-800">Plazo (días)</span>
            <input
              inputMode="numeric"
              value={step.days}
              placeholder="Sin plazo"
              onChange={(e) => onChange({ days: numeric(e.target.value) })}
              className="mt-2 block h-10 w-full rounded-lg border border-gray-300 px-3 text-base shadow-sm outline-none placeholder:text-gray-400 focus:border-highlight focus:ring-4 focus:ring-highlight/20 sm:text-sm"
            />
          </label>
          <DayKindSwitch value={step.dayKind} onChange={(k) => onChange({ dayKind: k })} />
          <label className="block sm:col-span-2">
            <span className="block text-sm font-medium text-gray-800">Lo registra</span>
            <div className="mt-2">
              <Select value={step.owner} onChange={(v) => onChange({ owner: v as Owner })}>
                <option value="case_manager">Gestor de denuncias</option>
                <option value="investigator">Investigador</option>
              </Select>
            </div>
          </label>
        </div>
        <p className="-mt-2 text-xs text-gray-500">El plazo se cuenta desde la recepción de la denuncia.</p>
        <Toggle
          checked={step.required}
          onChange={(v) => onChange({ required: v })}
          label="Obligatorio"
          description="Hay que registrarlo antes de enviar la conclusión al comité (salvo que la denuncia se desestime)."
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <span className="flex gap-1">
          <MoveButton label="Subir" disabled={index === 0} onClick={() => onMove(-1)} rotate="-rotate-90" />
          <MoveButton label="Bajar" disabled={index === count - 1} onClick={() => onMove(1)} rotate="rotate-90" />
          <button
            type="button"
            onClick={onRemove}
            className="cursor-pointer rounded-md px-2.5 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50"
          >
            Quitar paso
          </button>
        </span>
        <Button type="button" onClick={onClose}>
          <Icon name="check" className="size-4" />
          Listo
        </Button>
      </div>
    </div>
  );
}

export function MoveButton({ label, disabled, onClick, rotate }: { label: string; disabled: boolean; onClick: () => void; rotate: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="cursor-pointer rounded-md p-1.5 text-gray-500 hover:bg-gray-100 disabled:cursor-default disabled:opacity-30"
    >
      <Icon name="chevron" className={`size-3.5 ${rotate}`} />
    </button>
  );
}

/** Barra fija de guardado: aparece solo cuando hay cambios sin guardar. */
export function SaveBar({
  saving,
  problems,
  error,
  fieldErrors,
  note,
  onNote,
  onSave,
  onDiscard,
}: {
  saving: boolean;
  problems: string[];
  error: string | null;
  fieldErrors: string[];
  note: string;
  onNote: (v: string) => void;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="sticky bottom-3 z-20 mt-4 rounded-2xl bg-white p-4 shadow-lg ring-1 ring-accent/30">
      {error && (
        <div className="mb-3">
          <Alert>
            {error}
            {fieldErrors.length > 0 && (
              <ul className="mt-1 list-disc pl-5">
                {fieldErrors.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            )}
          </Alert>
        </div>
      )}
      {problems.length > 0 && (
        <ul className="mb-3 list-disc rounded-lg bg-amber-50 py-2 pr-3 pl-7 text-sm text-amber-900 ring-1 ring-amber-600/15 ring-inset">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-3">
        <p className="flex shrink-0 items-center gap-2 text-sm font-semibold text-gray-900">
          <span className="size-2 rounded-full bg-amber-500" aria-hidden />
          Cambios sin guardar
        </p>
        <input
          value={note}
          maxLength={300}
          onChange={(e) => onNote(e.target.value)}
          placeholder="Motivo del cambio (opcional)"
          aria-label="Motivo del cambio"
          className="block h-10 w-full min-w-0 rounded-lg border border-gray-300 px-3.5 text-base shadow-sm outline-none placeholder:text-gray-400 focus:border-highlight focus:ring-4 focus:ring-highlight/20 sm:text-sm"
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" onClick={onDiscard} disabled={saving}>
            Descartar
          </Button>
          <Button type="button" variant="primary" loading={saving} disabled={problems.length > 0} onClick={onSave}>
            Guardar nueva versión
          </Button>
        </div>
      </div>
    </div>
  );
}
