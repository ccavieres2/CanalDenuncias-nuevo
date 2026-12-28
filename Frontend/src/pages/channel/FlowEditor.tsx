import { useMemo, useState } from "react";
import { ConfirmModal } from "../../components/dialogs";
import { Alert, Button, Field, Icon, Panel, Select, TextArea, Toggle } from "../../components/ui";
import { ApiError, api } from "../../lib/api";
import type { DayKind, FlowConfig, FlowOverview, FlowView, Owner } from "../../lib/flows";

/** Borrador del formulario: los números como texto para poder editarlos libremente. */
interface DraftStep {
  key: string;
  title: string;
  description: string;
  days: string;
  dayKind: DayKind;
  required: boolean;
  owner: Owner;
}
interface Draft {
  ackDays: string;
  closureDays: string;
  dayKind: DayKind;
  steps: DraftStep[];
}


const toDraft = (c: FlowConfig): Draft => ({
  ackDays: String(c.ackDays),
  closureDays: String(c.closureDays),
  dayKind: c.dayKind,
  steps: c.steps.map((s) => ({
    ...s,
    description: s.description ?? "",
    days: s.days === null ? "" : String(s.days),
  })),
});

const toConfig = (d: Draft) => ({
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

const numeric = (v: string) => v.replace(/\D/g, "").slice(0, 3);

const FIELD_LABELS: Record<string, string> = {
  ackDays: "Acuse de recibo",
  closureDays: "Respuesta y cierre",
  title: "nombre",
  description: "descripción",
  days: "plazo",
};

/** «config.steps.0.title» → «Paso 1, nombre», para que se sepa qué corregir. */
function fieldLabel(path: string): string {
  const parts = path.split(".").filter((p) => p !== "config");
  if (parts[0] === "steps" && parts[1] !== undefined && /^\d+$/.test(parts[1])) {
    const field = parts[2] ? FIELD_LABELS[parts[2]] ?? parts[2] : null;
    return `Paso ${Number(parts[1]) + 1}${field ? `, ${field}` : ""}`;
  }
  return FIELD_LABELS[parts[0] ?? ""] ?? "Pasos";
}

/**
 * Editor del flujo de un marco (solo client_admin con el módulo de flujos). Ley Karin no se edita. Cada cambio es una
 * versión nueva que aplica a las denuncias nuevas; las que están en curso siguen con la versión con que partieron.
 */
export function FlowEditor({
  flow,
  defaultConfig,
  apiBase,
  token,
  onSaved,
  onCancel,
  onUnauthorized,
}: {
  flow: FlowView;
  defaultConfig: FlowConfig;
  apiBase: string;
  token: string;
  onSaved: (overview: FlowOverview, message: string) => void;
  onCancel: () => void;
  onUnauthorized: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(flow.config));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);

  // Se comparan en la misma forma: la base devuelve las claves en otro orden.
  const dirty = useMemo(() => JSON.stringify(toConfig(draft)) !== JSON.stringify(toConfig(toDraft(flow.config))), [flow, draft]);

  const update = (next: Draft) => {
    setDraft(next);
    setError(null);
  };
  const setStep = (i: number, patch: Partial<DraftStep>) =>
    update({ ...draft, steps: draft.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const moveStep = (i: number, delta: number) => {
    const steps = [...draft.steps];
    const [s] = steps.splice(i, 1);
    steps.splice(i + delta, 0, s!);
    update({ ...draft, steps });
  };

  async function save(reset = false) {
    setSaving(true);
    setError(null);
    setFieldErrors([]);
    try {
      const res = await api<FlowOverview>(`${apiBase}/console/flows/${flow.framework}`, {
        method: "PUT",
        token,
        body: { config: reset ? defaultConfig : toConfig(draft), note: note.trim() || null, reset },
      });
      const v = res.flows.find((f) => f.framework === flow.framework)?.version;
      onSaved(
        res,
        `${reset ? "Se restauró el flujo recomendado" : "Flujo guardado"} como versión ${v}. Aplica a las denuncias nuevas; las que están en curso siguen con su versión.`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return onUnauthorized();
      setError(err instanceof ApiError ? err.message : "Error inesperado");
      setFieldErrors(err instanceof ApiError && err.fields ? Object.entries(err.fields).map(([k, m]) => `${fieldLabel(k)}: ${m}`) : []);
      setConfirmReset(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-w-0 space-y-6">
              <Panel
                title="Plazos de referencia"
                description="Buena práctica ISO 37002: acuse de recibo en 7 días y respuesta al denunciante en 3 meses (90 días). No son plazos legales."
              >
                <div className="grid gap-5 sm:grid-cols-3">
                  <Field
                    label="Acuse de recibo (días)"
                    inputMode="numeric"
                    value={draft.ackDays}
                    onChange={(e) =>
                      update({ ...draft, ackDays: numeric(e.target.value) })
                    }
                    hint="Entre 1 y 30"
                  />
                  <Field
                    label="Respuesta y cierre (días)"
                    inputMode="numeric"
                    value={draft.closureDays}
                    onChange={(e) =>
                      update({ ...draft, closureDays: numeric(e.target.value) })
                    }
                    hint="Entre 15 y 365"
                  />
                  <label className="block">
                    <span className="block text-sm font-medium text-gray-800">
                      Tipo de días
                    </span>
                    <div className="mt-2">
                      <Select
                        value={draft.dayKind}
                        onChange={(v) =>
                          update({ ...draft, dayKind: v as DayKind })
                        }
                      >
                        <option value="calendar">Corridos</option>
                        <option value="business">Hábiles</option>
                      </Select>
                    </div>
                  </label>
                </div>
              </Panel>

              {flow.lawSteps.length > 0 && (
                <Panel
                  title="Hitos legales"
                  description="Los exige la ley para este tipo de denuncia: se incluyen siempre y no se pueden quitar."
                >
                  <ul className="space-y-3">
                    {flow.lawSteps.map((s) => (
                      <li
                        key={s.label}
                        className="flex items-start gap-2.5 text-sm"
                      >
                        <Icon
                          name="lock"
                          className="mt-0.5 size-3.5 shrink-0 text-gray-400"
                        />
                        <span>
                          <span className="block font-medium text-gray-900">
                            {s.label}
                          </span>
                          <span className="text-gray-500">{s.detail}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}

              <Panel
                title="Pasos propios de la empresa"
                description="Se agregan a cada denuncia nueva de este tipo, antes de la respuesta final. Los obligatorios deben registrarse para poder aprobar el cierre."
              >
                {draft.steps.length === 0 ? (
                  <p className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-600 ring-1 ring-gray-200/70 ring-inset">
                    Sin pasos propios. Ejemplos: «Informar al Comité de Ética»,
                    «Revisión de Gerencia Legal», «Entrevista con la jefatura
                    del área».
                  </p>
                ) : (
                  <ol className="space-y-4">
                    {draft.steps.map((st, i) => (
                      <li
                        key={st.key || `nuevo-${i}`}
                        className="rounded-xl p-4 ring-1 ring-line ring-inset"
                      >
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold tracking-wide text-gray-500 uppercase">
                            Paso {i + 1}
                          </span>
                          <span className="flex gap-1">
                            <IconButton
                              label="Subir"
                              disabled={i === 0}
                              onClick={() => moveStep(i, -1)}
                              rotate="-rotate-90"
                            />
                            <IconButton
                              label="Bajar"
                              disabled={i === draft.steps.length - 1}
                              onClick={() => moveStep(i, 1)}
                              rotate="rotate-90"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                update({
                                  ...draft,
                                  steps: draft.steps.filter((_, j) => j !== i),
                                })
                              }
                              className="rounded-md px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                            >
                              Quitar
                            </button>
                          </span>
                        </div>
                        <div className="space-y-4">
                          <Field
                            label="Nombre del paso"
                            value={st.title}
                            maxLength={120}
                            onChange={(e) =>
                              setStep(i, { title: e.target.value })
                            }
                            placeholder="Ej.: Informar al Comité de Ética"
                          />
                          <TextArea
                            label="Descripción (opcional)"
                            rows={2}
                            maxLength={500}
                            value={st.description}
                            onChange={(e) =>
                              setStep(i, { description: e.target.value })
                            }
                          />
                          <div className="grid gap-4 sm:grid-cols-3">
                            <Field
                              label="Plazo (días desde la recepción)"
                              inputMode="numeric"
                              value={st.days}
                              placeholder="Sin plazo"
                              onChange={(e) =>
                                setStep(i, { days: numeric(e.target.value) })
                              }
                            />
                            <label className="block">
                              <span className="block text-sm font-medium text-gray-800">
                                Tipo de días
                              </span>
                              <div className="mt-2">
                                <Select
                                  value={st.dayKind}
                                  onChange={(v) =>
                                    setStep(i, { dayKind: v as DayKind })
                                  }
                                >
                                  <option value="calendar">Corridos</option>
                                  <option value="business">Hábiles</option>
                                </Select>
                              </div>
                            </label>
                            <label className="block">
                              <span className="block text-sm font-medium text-gray-800">
                                Lo registra
                              </span>
                              <div className="mt-2">
                                <Select
                                  value={st.owner}
                                  onChange={(v) =>
                                    setStep(i, { owner: v as Owner })
                                  }
                                >
                                  <option value="case_manager">
                                    Gestor de denuncias
                                  </option>
                                  <option value="investigator">
                                    Investigador
                                  </option>
                                </Select>
                              </div>
                            </label>
                          </div>
                          <Toggle
                            checked={st.required}
                            onChange={(v) => setStep(i, { required: v })}
                            label="Obligatorio"
                            description="Si falta, el comité no puede aprobar el cierre (salvo que la denuncia se desestime)."
                          />
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
                <Button
                  type="button"
                  className="mt-4"
                  disabled={draft.steps.length >= 15}
                  onClick={() =>
                    update({
                      ...draft,
                      steps: [
                        ...draft.steps,
                        {
                          key: "",
                          title: "",
                          description: "",
                          days: "",
                          dayKind: "business",
                          required: true,
                          owner: "case_manager",
                        },
                      ],
                    })
                  }
                >
                  <Icon name="plus" />
                  Agregar paso
                </Button>
              </Panel>

      <Panel title="Guardar cambios">
        <div className="space-y-4">
          {/* El error va junto al botón: arriba de la página quedaba fuera de vista y parecía que no se guardaba. */}
          {error && (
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
          )}
          <Field
            label="Motivo del cambio (opcional)"
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ej.: Aprobado por el Comité de Ética el 10/10/2026"
          />
          <div className="flex flex-wrap gap-3">
            <Button variant="primary" loading={saving} disabled={!dirty} onClick={() => save(false)}>
              Guardar nueva versión
            </Button>
            <Button onClick={onCancel}>{dirty ? "Descartar cambios" : "Volver"}</Button>
            {flow.version !== null && (
              <Button variant="link" onClick={() => setConfirmReset(true)}>
                Restaurar el flujo recomendado
              </Button>
            )}
          </div>
          {!dirty && <p className="text-sm text-gray-500">Haz un cambio para poder guardar.</p>}
        </div>
      </Panel>

      {confirmReset && (
        <ConfirmModal
          title="¿Restaurar el flujo recomendado?"
          confirmLabel="Restaurar"
          onConfirm={() => save(true)}
          onClose={() => setConfirmReset(false)}
        >
          <p>Se creará una versión nueva sin pasos propios y con los plazos de referencia de ISO 37002. Las denuncias en curso no cambian.</p>
        </ConfirmModal>
      )}
    </div>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  rotate,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  rotate: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 disabled:opacity-30"
    >
      <Icon name="chevron" className={`size-3.5 ${rotate}`} />
    </button>
  );
}
