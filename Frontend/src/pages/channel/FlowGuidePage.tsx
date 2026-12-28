import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  Alert,
  Badge,
  Breadcrumbs,
  Button,
  Icon,
  PageHeader,
  Panel,
} from "../../components/ui";
import { ApiError, api } from "../../lib/api";
import { type CaseStatus, STATUS } from "../../lib/cases";
import { useChannel } from "../../lib/channel-context";
import {
  type CurrentFlow,
  DEFAULT_FLOW,
  type FlowConfig,
  type FlowFramework,
  type FlowOverview,
  type FlowStep,
  daysLabel,
} from "../../lib/flows";
import { planHas } from "../../lib/plans";
import { FRAMEWORKS, type LegalFramework } from "../../lib/roles";
import { formatDate } from "../../lib/ui-helpers";
import { ConfirmModal } from "../../components/dialogs";
import {
  DeadlineEditor,
  EditableChip,
  MoveButton,
  SaveBar,
  StepForm,
} from "./FlowEditor";
import {
  type Draft,
  MAX_STEPS,
  draftProblems,
  fieldLabel,
  newStep,
  sameConfig,
  toConfig,
  toDraft,
} from "../../lib/flow-draft";

type Who =
  "reporter" | "manager" | "investigator" | "resolver" | "dt" | "authority";

interface Step {
  title: string;
  who: Who;
  /** Qué se hace en el sistema (botón o menú). */
  how: string;
  detail?: string;
  /** `edit`: plazo de referencia que el administrador puede ajustar aquí mismo. */
  deadline?: { text: string; legal: boolean; edit?: "ack" | "closure" };
  /** Estado en que queda la denuncia. */
  status?: CaseStatus;
  optional?: boolean;
  /** Paso propio que agregó la empresa en su flujo. */
  company?: boolean;
  /** Posición del paso de la empresa en su lista (para editarlo). */
  companyIndex?: number;
  /** Lugar donde se insertan los pasos de la empresa (solo al editar). */
  addSlot?: boolean;
}

const WHO: Record<Who, { label: string; styles: string }> = {
  reporter: { label: "Denunciante", styles: "bg-gray-100 text-gray-700" },
  manager: { label: "Gestor", styles: "bg-sky-50 text-sky-700" },
  investigator: {
    label: "Investigador",
    styles: "bg-violet-50 text-violet-700",
  },
  resolver: { label: "Comité", styles: "bg-amber-50 text-amber-800" },
  dt: {
    label: "Dirección del Trabajo",
    styles: "bg-emerald-50 text-emerald-700",
  },
  authority: { label: "Autoridad", styles: "bg-emerald-50 text-emerald-700" },
};

const RECEIVE: Step = {
  title: "Llega la denuncia",
  who: "reporter",
  how: "Portal de denuncias, o el gestor la registra en «Registrar denuncia» (verbal con acta, carta, correo, otra empresa o autoridad).",
  status: "received",
};
const START: Step = {
  title: "Iniciar la revisión",
  who: "manager",
  how: "«Bandeja de denuncias» → «Iniciar revisión» en la fila de la denuncia. El denunciante recibe el acuse de recibo por el buzón.",
  status: "in_review",
};

/** Paso propio de la empresa, tal como lo configuró en su flujo. */
const companyStep = (st: FlowStep, i: number): Step => ({
  title: st.title,
  who: st.owner === "investigator" ? "investigator" : "manager",
  how:
    st.description ??
    "Se marca como realizado en la ficha de la denuncia, en «Procedimiento y plazos».",
  deadline:
    st.days === null
      ? undefined
      : {
          text: `${daysLabel(st.days, st.dayKind)} desde la recepción`,
          legal: false,
        },
  optional: !st.required,
  company: true,
  companyIndex: i,
});

/** Pasos comunes de las leyes sin procedimiento legal propio de investigación, con los plazos y pasos de la empresa. */
function standardFlow(
  cfg: FlowConfig,
  extra: { review?: Step[]; investigation?: Step[] },
): Step[] {
  return [
    { ...RECEIVE, detail: "Puede ser anónima." },
    {
      ...START,
      deadline: {
        text: `Acuse en ${daysLabel(cfg.ackDays, cfg.dayKind)}`,
        legal: false,
        edit: "ack",
      },
    },
    ...(extra.review ?? []),
    {
      title: "Asignar investigador",
      who: "manager",
      how: "Menú «Por asignar» → «Asignar».",
      detail:
        "Si no tiene fundamento, el gestor puede «Proponer desestimar» y el comité decide.",
      status: "investigating",
    },
    {
      title: "Investigar",
      who: "investigator",
      how: "En la ficha: «Registrar diligencia», «Medida de resguardo» y mensajes con el denunciante.",
    },
    ...(extra.investigation ?? []),
    // Los pasos de la empresa se registran antes de la respuesta final (sin los obligatorios no se puede enviar la conclusión).
    ...cfg.steps.map((st, i) => companyStep(st, i)),
    { title: "", who: "manager", how: "", addSlot: true },
    {
      title: "Proponer la conclusión",
      who: "investigator",
      how: "En la ficha: «Proponer conclusión» con el informe.",
      status: "resolution",
    },
    {
      title: "Aprobar el cierre",
      who: "resolver",
      how: "Menú «Por resolver» → «Aprobar cierre» con la resolución y la respuesta al denunciante, o «Devolver con observaciones».",
      deadline: {
        text: `Respuesta en ${daysLabel(cfg.closureDays, cfg.dayKind)}`,
        legal: false,
        edit: "closure",
      },
      status: "closed",
    },
  ];
}

interface Flow {
  key: string;
  framework: LegalFramework;
  title: string;
  intro: string;
  steps: Step[];
  notes?: string[];
}

/** Recorrido de cada tipo de denuncia; los marcos editables usan el flujo vigente de la empresa. */
const buildFlows = (cfg: (f: FlowFramework) => FlowConfig): Flow[] => [
  {
    key: "karin_internal",
    framework: "ley_karin",
    title: "Investiga la empresa",
    intro:
      "Ley 21.643 y DS 21/2024. Los plazos en días hábiles excluyen sábados, domingos y festivos.",
    steps: [
      {
        ...RECEIVE,
        detail:
          "No puede ser anónima: se identifica a la persona afectada (nombre, RUN y correo personal).",
      },
      {
        title: "Medidas de resguardo y derivación al organismo administrador",
        who: "manager",
        how: "En la ficha: «Medida de resguardo» y, en «Procedimiento legal», registrar la derivación a la mutual o ISL.",
        deadline: { text: "El mismo día", legal: true },
      },
      START,
      {
        title: "Definir quién investiga: la empresa",
        who: "manager",
        how: "«Por asignar» → «Asignar» (o en la ficha «Definir procedimiento»). Si el denunciante pidió a la DT, se debe derivar.",
        deadline: { text: "3 días hábiles", legal: true },
      },
      {
        title: "Avisar a la DT del inicio y de las medidas",
        who: "manager",
        how: "Trámite en el portal de la DT; luego registrar el N° de ticket en «Procedimiento legal».",
        deadline: { text: "3 días hábiles", legal: true },
      },
      {
        title: "Informar a la otra empresa",
        who: "manager",
        how: "Solo en subcontratación o servicios transitorios. Registrar en «Procedimiento legal».",
        deadline: { text: "3 días hábiles", legal: true },
        optional: true,
      },
      {
        title: "Asignar investigador",
        who: "manager",
        how: "«Por asignar» → «Asignar».",
        status: "investigating",
      },
      {
        title: "Investigar oyendo a ambas partes",
        who: "investigator",
        how: "En la ficha: «Registrar diligencia» (entrevistas, documentos), medidas y mensajes.",
      },
      {
        title: "Proponer la conclusión",
        who: "investigator",
        how: "«Proponer conclusión» con el informe.",
        status: "resolution",
      },
      {
        title: "Aprobar el informe final",
        who: "resolver",
        how: "«Por resolver» → «Aprobar cierre» (o devolver con observaciones). No se cierra todavía.",
        deadline: { text: "30 días hábiles desde la recepción", legal: true },
        status: "follow_up",
      },
      {
        title: "Enviar el informe a la DT",
        who: "manager",
        how: "«Depósito de investigación» en el portal de la DT; registrar el ticket en «Procedimiento legal».",
        deadline: { text: "2 días hábiles", legal: true },
      },
      {
        title: "Pronunciamiento de la DT",
        who: "dt",
        how: "Cuando llegue, registrar su respuesta. Si no se pronuncia en plazo, las conclusiones se consideran válidas.",
        deadline: { text: "30 días hábiles", legal: true },
      },
      {
        title: "Aplicar medidas y sanciones e informar a las partes",
        who: "manager",
        how: "Registrar en «Procedimiento legal» las medidas aplicadas y cómo se informó al denunciante y al denunciado.",
        deadline: { text: "15 días corridos", legal: true },
        status: "closed",
      },
    ],
    notes: [
      "Una denuncia de Ley Karin no se puede desestimar: siempre se investiga o se deriva a la DT.",
    ],
  },
  {
    key: "karin_dt",
    framework: "ley_karin",
    title: "Investiga la Dirección del Trabajo",
    intro:
      "Cuando la empresa deriva la denuncia (o el denunciante lo pide) y cuando la persona denunció directamente ante la DT.",
    steps: [
      {
        ...RECEIVE,
        detail:
          "Si la denunció ante la DT, el gestor la registra como «Notificada por la DT» y parte en seguimiento.",
      },
      {
        title: "Medidas de resguardo y derivación al organismo administrador",
        who: "manager",
        how: "En la ficha: «Medida de resguardo» y registrar la derivación a la mutual o ISL.",
        deadline: {
          text: "El mismo día (o al ser notificada por la DT)",
          legal: true,
        },
      },
      START,
      {
        title: "Definir quién investiga: la DT",
        who: "manager",
        how: "«Por asignar» → «Asignar» y elegir «La Dirección del Trabajo». No requiere investigador interno.",
        deadline: { text: "3 días hábiles", legal: true },
        status: "follow_up",
      },
      {
        title: "Derivar la denuncia y sus antecedentes a la DT",
        who: "manager",
        how: "«Derivación de denuncia» en el portal de la DT; registrar el ticket en «Procedimiento legal».",
        deadline: { text: "3 días hábiles", legal: true },
      },
      {
        title: "Investigación de la DT",
        who: "dt",
        how: "Cuando llegue el informe, registrarlo en «Procedimiento legal».",
        deadline: { text: "30 días hábiles", legal: true },
      },
      {
        title: "Aplicar medidas y sanciones e informar a las partes",
        who: "manager",
        how: "Registrar las medidas aplicadas en «Procedimiento legal».",
        deadline: { text: "15 días corridos desde el informe", legal: true },
        status: "closed",
      },
    ],
  },
  {
    key: "crimes",
    framework: "ley_20393",
    title: "Delitos económicos",
    intro:
      "Ley 20.393 modificada por la Ley 21.595. La ley exige el canal, pero no fija plazos de investigación.",
    steps: standardFlow(cfg("ley_20393"), {
      investigation: [
        {
          title: "Evaluar denuncia al Ministerio Público",
          who: "manager",
          how: "Si hay antecedentes de delito, registrarlo en «Procedimiento legal». La colaboración atenúa la responsabilidad de la empresa.",
          optional: true,
        },
      ],
    }),
  },
  {
    key: "data",
    framework: "ley_21719",
    title: "Datos personales",
    intro: "Ley 21.719, vigente desde el 1 de diciembre de 2026.",
    steps: standardFlow(cfg("ley_21719"), {
      review: [
        {
          title: "Evaluar si hubo una vulneración de seguridad",
          who: "manager",
          how: "Registrar el resultado en «Procedimiento legal».",
          deadline: { text: "Sin demora (referencia: 72 horas)", legal: false },
        },
        {
          title: "Reportar a la Agencia de Protección de Datos",
          who: "manager",
          how: "Solo si hubo vulneración. Registrar el N° de ingreso en «Procedimiento legal».",
          deadline: { text: "Sin dilaciones indebidas", legal: true },
          optional: true,
        },
        {
          title: "Comunicar a los titulares afectados",
          who: "manager",
          how: "Obligatorio si involucra datos sensibles, de niños, niñas y adolescentes o financieros.",
          optional: true,
        },
      ],
    }),
  },
  {
    key: "internal",
    framework: "internal",
    title: "Normativa interna",
    intro:
      "Faltas al código de ética, políticas o reglamento interno. Plazos de referencia de ISO 37002, ajustables por la empresa.",
    steps: standardFlow(cfg("internal"), {}),
  },
];

const VARIANTS = [
  {
    title: "Notificada por un tribunal, la Agencia o el Ministerio Público",
    text: "Se registra con el plazo que fijó la autoridad y aparece el paso «Responder a…» con esa fecha.",
  },
  {
    title: "Detectada internamente",
    text: "Por auditoría o controles: no hay denunciante, por lo que no hay acuse ni buzón de mensajes.",
  },
  {
    title: "Remitida por otra empresa",
    text: "En subcontratación: los plazos corren desde que tu empresa la recibe.",
  },
  {
    title: "Conflicto de interés",
    text: "Quien esté involucrado deja de ver el caso con cualquier rol; si era el investigador, el caso vuelve a asignación.",
  },
];

/**
 * Flujo de denuncias: qué pasa con una denuncia según su ley, con los plazos y pasos propios de la empresa. Lo ven
 * todos los roles; el administrador del canal (con el módulo de flujos) lo edita en línea sobre el mismo recorrido.
 */
export function FlowGuidePage() {
  const { basePath, user, plan, apiBase, token, logout } = useChannel();
  const isAdmin = user.activeRole === "client_admin";
  const canEdit = isAdmin && planHas(plan, "custom_flows");
  const canSeeDeadlines = ["case_manager", "investigator", "auditor"].includes(
    user.activeRole,
  );
  const [key, setKey] = useState("karin_internal");
  const [overview, setOverview] = useState<FlowOverview | null>(null);
  const [current, setCurrent] = useState<CurrentFlow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  // Borradores por marco: cambiar de pestaña no pierde lo editado.
  const [drafts, setDrafts] = useState<Partial<Record<FlowFramework, Draft>>>(
    {},
  );
  // Qué está abierto para editar: "ack", "closure" o "step:N".
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    const onError = (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) return logout();
      setError(err instanceof ApiError ? err.message : "Error inesperado");
    };
    if (isAdmin) {
      api<FlowOverview>(`${apiBase}/console/flows`, { token })
        .then((res) => {
          setOverview(res);
          setCurrent(res.flows);
        })
        .catch(onError);
    } else {
      api<{ flows: CurrentFlow[] }>(`${apiBase}/cases/flows`, { token })
        .then((res) => setCurrent(res.flows))
        .catch(onError);
    }
  }, [apiBase, token, logout, isAdmin]);

  const saved = (f: FlowFramework) =>
    current?.find((x) => x.framework === f)?.config ?? DEFAULT_FLOW;
  const cfg = (f: FlowFramework) =>
    drafts[f] ? toConfig(drafts[f]) : saved(f);
  const flows = buildFlows(cfg);
  const flow = flows.find((f) => f.key === key)!;
  const karin = flow.framework === "ley_karin";
  const fw = flow.framework as FlowFramework;
  const editable = karin
    ? null
    : (overview?.flows.find((f) => f.framework === fw) ?? null);
  const editMode = canEdit && !!editable;
  const draft = editMode ? (drafts[fw] ?? toDraft(editable.config)) : null;
  const dirty =
    !!drafts[fw] &&
    !!editable &&
    !sameConfig(toConfig(drafts[fw]), editable.config);
  const problems = draft && dirty ? draftProblems(draft) : [];
  const version =
    current?.find((x) => x.framework === flow.framework)?.version ?? null;
  const steps = flow.steps.filter((s) => !s.addSlot || editMode);

  const patch = (fn: (d: Draft) => Draft) => {
    if (!draft) return;
    setDrafts((all) => ({ ...all, [fw]: fn(draft) }));
    setSaveError(null);
    setFlash(null);
  };
  const setStep = (i: number, p: Partial<Draft["steps"][number]>) =>
    patch((d) => ({
      ...d,
      steps: d.steps.map((s, j) => (j === i ? { ...s, ...p } : s)),
    }));
  const moveStep = (i: number, delta: number) => {
    patch((d) => {
      const list = [...d.steps];
      const [s] = list.splice(i, 1);
      list.splice(i + delta, 0, s!);
      return { ...d, steps: list };
    });
    setOpen(`step:${i + delta}`);
  };
  const addStep = () => {
    if (!draft) return;
    patch((d) => ({ ...d, steps: [...d.steps, newStep()] }));
    setOpen(`step:${draft.steps.length}`);
  };
  const discard = () => {
    setDrafts((all) => ({ ...all, [fw]: undefined }));
    setOpen(null);
    setNote("");
    setSaveError(null);
    setFieldErrors([]);
  };

  async function save(reset = false) {
    if (!editable || !overview) return;
    setSaving(true);
    setSaveError(null);
    setFieldErrors([]);
    try {
      const res = await api<FlowOverview>(`${apiBase}/console/flows/${fw}`, {
        method: "PUT",
        token,
        body: {
          config: reset || !draft ? overview.defaultConfig : toConfig(draft),
          note: note.trim() || null,
          reset,
        },
      });
      const v = res.flows.find((f) => f.framework === fw)?.version;
      setOverview(res);
      setCurrent(res.flows);
      setDrafts((all) => ({ ...all, [fw]: undefined }));
      setOpen(null);
      setNote("");
      setFlash(
        `${reset ? "Se restauró el flujo recomendado" : "Flujo guardado"} como versión ${v}. Aplica a las denuncias nuevas; las que están en curso siguen con su versión.`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return logout();
      setSaveError(err instanceof ApiError ? err.message : "Error inesperado");
      setFieldErrors(
        err instanceof ApiError && err.fields
          ? Object.entries(err.fields).map(([k, m]) => `${fieldLabel(k)}: ${m}`)
          : [],
      );
    } finally {
      setSaving(false);
      setConfirmReset(false);
    }
  }

  const selectTab = (k: string) => {
    setKey(k);
    setOpen(null);
    setFlash(null);
    setSaveError(null);
  };
  const toggle = (id: string) => setOpen((o) => (o === id ? null : id));
  // Numeración visible: el lugar para agregar pasos no lleva número.
  const numbers = steps.reduce<number[]>(
    (acc, s) => [...acc, (acc.at(-1) ?? 0) + (s.addSlot ? 0 : 1)],
    [],
  );

  return (
    <>
      <Breadcrumbs
        items={[
          { label: "Inicio", to: basePath },
          { label: "Flujo de denuncias" },
        ]}
      />
      <PageHeader
        title="Flujo de denuncias"
        description={
          canEdit
            ? "Qué pasa con una denuncia desde que llega hasta que se cierra, según su ley. Edítalo aquí mismo: toca un plazo gris para cambiarlo o agrega los pasos propios de tu empresa. Los cambios aplican a las denuncias nuevas."
            : "Qué pasa con una denuncia desde que llega hasta que se cierra, según su ley: quién actúa, qué botón usar, el plazo y en qué estado queda."
        }
      />

      <div
        className="-mx-1 mb-6 flex gap-2 overflow-x-auto px-1 pb-1"
        role="tablist"
      >
        {[
          {
            k: "karin_internal",
            label: FRAMEWORKS.ley_karin.label,
            active: karin,
            fw: null,
          },
          {
            k: "crimes",
            label: "Delitos (Ley 20.393)",
            active: key === "crimes",
            fw: "ley_20393" as const,
          },
          {
            k: "data",
            label: "Datos personales (Ley 21.719)",
            active: key === "data",
            fw: "ley_21719" as const,
          },
          {
            k: "internal",
            label: FRAMEWORKS.internal.label,
            active: key === "internal",
            fw: "internal" as const,
          },
        ].map((t) => (
          <button
            key={t.k}
            role="tab"
            aria-selected={t.active}
            onClick={() => selectTab(t.k)}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition ${
              t.active
                ? "bg-accent text-white"
                : "bg-white text-gray-700 ring-1 ring-line hover:bg-gray-50"
            }`}
          >
            {t.label}
            {t.fw && drafts[t.fw] && (
              <span
                className="size-2 rounded-full bg-amber-400"
                title="Cambios sin guardar"
              />
            )}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-6">
          <Alert>{error}</Alert>
        </div>
      )}
      {flash && (
        <div className="mb-6">
          <Alert type="success">{flash}</Alert>
        </div>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <Panel
            title={karin ? `Ley Karin · ${flow.title}` : flow.title}
            description={flow.intro}
            toolbar={
              karin ? (
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 sm:inline-grid">
                  {flows
                    .filter((f) => f.framework === "ley_karin")
                    .map((f) => (
                      <button
                        key={f.key}
                        onClick={() => selectTab(f.key)}
                        className={`cursor-pointer rounded-lg px-3 py-2 text-sm font-medium transition ${
                          key === f.key
                            ? "bg-white text-gray-900 shadow-sm"
                            : "text-gray-500 hover:text-gray-800"
                        }`}
                      >
                        {f.title}
                      </button>
                    ))}
                </div>
              ) : editMode ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                  <Icon name="pencil" className="size-3" />
                  Editable
                </span>
              ) : undefined
            }
          >
            <ol>
              {steps.map((s, i) => {
                const last = i === steps.length - 1;
                const line = !last && (
                  <span
                    aria-hidden
                    className="absolute top-9 bottom-0 left-4 w-px bg-line"
                  />
                );

                // Lugar para agregar pasos de la empresa, dentro del mismo recorrido.
                if (s.addSlot && draft) {
                  return (
                    <li key="add" className="relative flex gap-4 pb-7">
                      {line}
                      <span className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-accent ring-2 ring-accent/40 ring-dashed">
                        <Icon name="plus" className="size-4" />
                      </span>
                      <button
                        type="button"
                        onClick={addStep}
                        disabled={draft.steps.length >= MAX_STEPS}
                        className="flex min-w-0 flex-1 cursor-pointer flex-col items-start rounded-xl border-2 border-dashed border-accent/30 px-4 py-3 text-left transition hover:border-accent/60 hover:bg-accent-soft/40 disabled:cursor-default disabled:opacity-50"
                      >
                        <span className="text-sm font-semibold text-accent">
                          Agregar un paso de la empresa
                        </span>
                        <span className="text-xs text-gray-500">
                          {draft.steps.length >= MAX_STEPS
                            ? `Máximo ${MAX_STEPS} pasos.`
                            : "Ej.: «Informar al Comité de Ética» o «Revisión de Gerencia Legal». Se registra antes de proponer la conclusión."}
                        </span>
                      </button>
                    </li>
                  );
                }

                const ci = s.companyIndex;
                const stepOpen = ci !== undefined && open === `step:${ci}`;
                const editableStep = editMode && ci !== undefined && draft;
                return (
                  <li key={i} className="relative flex gap-4 pb-7 last:pb-0">
                    {line}
                    <span
                      className={`relative flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                        s.optional
                          ? "bg-white text-gray-500 ring-1 ring-line"
                          : "bg-accent text-white"
                      }`}
                    >
                      {numbers[i]}
                    </span>
                    <div className="min-w-0 flex-1 pt-1">
                      {stepOpen && draft ? (
                        <StepForm
                          step={draft.steps[ci]!}
                          index={ci}
                          count={draft.steps.length}
                          onChange={(p) => setStep(ci, p)}
                          onMove={(d) => moveStep(ci, d)}
                          onRemove={() => {
                            patch((d) => ({
                              ...d,
                              steps: d.steps.filter((_, j) => j !== ci),
                            }));
                            setOpen(null);
                          }}
                          onClose={() => setOpen(null)}
                        />
                      ) : (
                        <div
                          className={
                            editableStep
                              ? "group -m-2 rounded-xl p-2 ring-1 ring-transparent transition hover:bg-gray-50 hover:ring-line"
                              : undefined
                          }
                        >
                          <div className="flex items-start gap-2">
                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                              <p
                                className={`font-semibold ${s.title ? "text-gray-900" : "text-gray-400 italic"}`}
                              >
                                {s.title || "Paso sin nombre"}
                              </p>
                              {s.company && (
                                <span className="rounded-md bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">
                                  Paso de la empresa
                                </span>
                              )}
                              {s.optional && (
                                <span className="text-xs text-gray-500">
                                  {s.company
                                    ? "(opcional)"
                                    : "(si corresponde)"}
                                </span>
                              )}
                            </div>
                            {editableStep && (
                              <span className="-mt-0.5 flex shrink-0 items-center gap-0.5">
                                <MoveButton
                                  label="Subir"
                                  disabled={ci === 0}
                                  onClick={() => moveStep(ci, -1)}
                                  rotate="-rotate-90"
                                />
                                <MoveButton
                                  label="Bajar"
                                  disabled={ci === draft.steps.length - 1}
                                  onClick={() => moveStep(ci, 1)}
                                  rotate="rotate-90"
                                />
                                <button
                                  type="button"
                                  onClick={() => toggle(`step:${ci}`)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-accent hover:bg-accent-soft"
                                >
                                  <Icon name="pencil" className="size-3" />
                                  Editar
                                </button>
                              </span>
                            )}
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-md px-2 py-0.5 text-xs font-semibold ${WHO[s.who].styles}`}
                            >
                              {WHO[s.who].label}
                            </span>
                            {s.deadline &&
                              (editMode && s.deadline.edit ? (
                                <EditableChip
                                  text={s.deadline.text}
                                  active={open === s.deadline.edit}
                                  onClick={() => toggle(s.deadline!.edit!)}
                                />
                              ) : (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
                                    s.deadline.legal
                                      ? "bg-red-50 text-red-700 ring-red-600/15"
                                      : "bg-gray-50 text-gray-600 ring-gray-500/15"
                                  }`}
                                >
                                  <Icon name="clock" className="size-3" />
                                  {s.deadline.text}
                                  {!s.deadline.legal &&
                                    (s.company
                                      ? " · de la empresa"
                                      : " · referencial")}
                                </span>
                              ))}
                            {s.status && (
                              <span className="inline-flex items-center gap-1.5 text-xs text-gray-500">
                                queda <Badge {...STATUS[s.status]} />
                              </span>
                            )}
                          </div>
                          {draft &&
                            s.deadline?.edit &&
                            open === s.deadline.edit && (
                              <DeadlineEditor
                                label={
                                  s.deadline.edit === "ack"
                                    ? "Acuse de recibo"
                                    : "Respuesta y cierre"
                                }
                                value={
                                  s.deadline.edit === "ack"
                                    ? draft.ackDays
                                    : draft.closureDays
                                }
                                dayKind={draft.dayKind}
                                hint={
                                  s.deadline.edit === "ack"
                                    ? "Entre 1 y 30 días. ISO 37002 recomienda 7."
                                    : "Entre 15 y 365 días. ISO 37002 recomienda 3 meses (90)."
                                }
                                onChange={(v) =>
                                  patch((d) =>
                                    s.deadline!.edit === "ack"
                                      ? { ...d, ackDays: v }
                                      : { ...d, closureDays: v },
                                  )
                                }
                                onDayKind={(k) =>
                                  patch((d) => ({ ...d, dayKind: k }))
                                }
                                onClose={() => setOpen(null)}
                              />
                            )}
                          {s.how && (
                            <p className="mt-2 text-sm leading-relaxed text-gray-600">
                              {s.how}
                            </p>
                          )}
                          {s.detail && (
                            <p className="mt-1 text-sm text-gray-500">
                              {s.detail}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
            {flow.notes?.map((n) => (
              <p
                key={n}
                className="mt-6 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 ring-1 ring-amber-600/15 ring-inset"
              >
                {n}
              </p>
            ))}
            {editable && editable.lawSteps.length > 0 && (
              <div className="mt-6 rounded-lg bg-gray-50 px-3.5 py-3 text-sm ring-1 ring-gray-200/70 ring-inset">
                <p className="flex items-center gap-1.5 font-medium text-gray-800">
                  <Icon name="lock" className="size-3.5 text-gray-400" />
                  Hitos legales que se incluyen siempre
                </p>
                <ul className="mt-1.5 space-y-1 text-gray-600">
                  {editable.lawSteps.map((l) => (
                    <li key={l.label}>
                      <span className="font-medium text-gray-800">
                        {l.label}
                      </span>
                      : {l.detail}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!karin && (
              <p className="mt-6 text-sm text-gray-500">
                {version === null
                  ? "Usa el flujo recomendado de la plataforma."
                  : `Flujo de la empresa, versión ${version}. Las denuncias en curso siguen con la versión con que partieron.`}
              </p>
            )}
            {karin && isAdmin && (
              <p className="mt-6 flex items-start gap-2 text-sm text-gray-500">
                <Icon
                  name="lock"
                  className="mt-0.5 size-3.5 shrink-0 text-gray-400"
                />
                El procedimiento de Ley Karin lo fija la ley y no se puede
                editar. En cada caso, el gestor sí puede agregar tareas propias.
              </p>
            )}
          </Panel>

          {editMode && dirty && (
            <SaveBar
              saving={saving}
              problems={problems}
              error={saveError}
              fieldErrors={fieldErrors}
              note={note}
              onNote={setNote}
              onSave={() => save(false)}
              onDiscard={discard}
            />
          )}
        </div>

        <aside className="space-y-6 xl:sticky xl:top-24">
          {editMode && editable && (
            <Versions
              flow={editable}
              onReset={
                editable.version !== null
                  ? () => setConfirmReset(true)
                  : undefined
              }
            />
          )}
          <Panel title="Quién hace qué">
            <ul className="space-y-3 text-sm">
              {(["manager", "investigator", "resolver"] as Who[]).map((w) => (
                <li key={w} className="flex gap-3">
                  <span
                    className={`h-fit shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${WHO[w].styles}`}
                  >
                    {WHO[w].label}
                  </span>
                  <span className="text-gray-600">
                    {w === "manager"
                      ? "Recibe, inicia la revisión, define el procedimiento, asigna y registra los hitos legales."
                      : w === "investigator"
                        ? "Investiga las denuncias que tiene asignadas y propone la conclusión."
                        : "Aprueba el cierre o lo devuelve. En modalidad completa, no resuelve lo que investigó."}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Variantes">
            <ul className="space-y-4">
              {VARIANTS.map((v) => (
                <li key={v.title} className="text-sm">
                  <p className="font-medium text-gray-900">{v.title}</p>
                  <p className="mt-0.5 text-gray-600">{v.text}</p>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Plazos">
            <p className="text-sm text-gray-600">
              <span className="font-medium text-red-700">Rojo</span>: plazo
              legal. <span className="font-medium text-gray-700">Gris</span>:
              referencia de buenas prácticas
              {editMode ? " (tócalo para cambiarlo)" : ""}. Cada denuncia
              muestra sus fechas exactas en su ficha
              {canSeeDeadlines && (
                <>
                  {" "}
                  y en{" "}
                  <Link
                    to={`${basePath}/deadlines`}
                    className="font-medium text-highlight-text hover:underline"
                  >
                    Plazos
                  </Link>
                </>
              )}
              .
            </p>
          </Panel>
        </aside>
      </div>

      {confirmReset && (
        <ConfirmModal
          title="¿Restaurar el flujo recomendado?"
          confirmLabel="Restaurar"
          onConfirm={() => save(true)}
          onClose={() => setConfirmReset(false)}
        >
          <p>
            Se creará una versión nueva sin pasos propios y con los plazos de
            referencia de ISO 37002. Las denuncias en curso no cambian.
          </p>
        </ConfirmModal>
      )}
    </>
  );
}

/** Historial de versiones del flujo de un marco (solo administrador). */
function Versions({
  flow,
  onReset,
}: {
  flow: FlowOverview["flows"][number];
  onReset?: () => void;
}) {
  return (
    <Panel
      title="Versiones"
      description="Se conservan todas: cada denuncia sigue la versión con que partió."
    >
      <ol className="space-y-4">
        {flow.history.map((h, i) => (
          <li key={h.version} className="text-sm">
            <p className="flex flex-wrap items-center gap-2 font-medium text-gray-900">
              {h.version === 0 ? "Recomendado" : `Versión ${h.version}`}
              {i === 0 && (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-600/20 ring-inset">
                  Vigente
                </span>
              )}
            </p>
            <p className="text-gray-500">
              {h.createdAt
                ? `${formatDate(h.createdAt, true)}${h.createdBy ? ` · ${h.createdBy}` : ""}`
                : "Flujo base de la plataforma"}
            </p>
            {h.note && h.version !== 0 && (
              <p className="mt-0.5 text-gray-600">«{h.note}»</p>
            )}
            <p className="mt-0.5 text-xs text-gray-500">
              {h.openCases === 0
                ? "Sin denuncias abiertas"
                : `${h.openCases} ${h.openCases === 1 ? "denuncia abierta" : "denuncias abiertas"}`}
            </p>
          </li>
        ))}
      </ol>
      {onReset && (
        <Button variant="link" className="mt-4" onClick={onReset}>
          Restaurar el flujo recomendado
        </Button>
      )}
    </Panel>
  );
}
