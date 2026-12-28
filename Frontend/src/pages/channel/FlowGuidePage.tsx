import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Alert, Badge, Breadcrumbs, Button, Icon, PageHeader, Panel } from "../../components/ui";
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
import { FlowEditor } from "./FlowEditor";

type Who = "reporter" | "manager" | "investigator" | "resolver" | "dt" | "authority";

interface Step {
  title: string;
  who: Who;
  /** Qué se hace en el sistema (botón o menú). */
  how: string;
  detail?: string;
  deadline?: { text: string; legal: boolean };
  /** Estado en que queda la denuncia. */
  status?: CaseStatus;
  optional?: boolean;
  /** Paso propio que agregó la empresa en su flujo. */
  company?: boolean;
}

const WHO: Record<Who, { label: string; styles: string }> = {
  reporter: { label: "Denunciante", styles: "bg-gray-100 text-gray-700" },
  manager: { label: "Gestor", styles: "bg-sky-50 text-sky-700" },
  investigator: { label: "Investigador", styles: "bg-violet-50 text-violet-700" },
  resolver: { label: "Comité", styles: "bg-amber-50 text-amber-800" },
  dt: { label: "Dirección del Trabajo", styles: "bg-emerald-50 text-emerald-700" },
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
const companyStep = (st: FlowStep): Step => ({
  title: st.title,
  who: st.owner === "investigator" ? "investigator" : "manager",
  how: st.description ?? "Se marca como realizado en la ficha de la denuncia, en «Procedimiento y plazos».",
  deadline: st.days === null ? undefined : { text: `${daysLabel(st.days, st.dayKind)} desde la recepción`, legal: false },
  optional: !st.required,
  company: true,
});

/** Pasos comunes de las leyes sin procedimiento legal propio de investigación, con los plazos y pasos de la empresa. */
function standardFlow(cfg: FlowConfig, extra: { review?: Step[]; investigation?: Step[] }): Step[] {
  return [
    { ...RECEIVE, detail: "Puede ser anónima." },
    { ...START, deadline: { text: `Acuse en ${daysLabel(cfg.ackDays, cfg.dayKind)}`, legal: false } },
    ...(extra.review ?? []),
    {
      title: "Asignar investigador",
      who: "manager",
      how: "Menú «Por asignar» → «Asignar».",
      detail: "Si no tiene fundamento, el gestor puede «Proponer desestimar» y el comité decide.",
      status: "investigating",
    },
    {
      title: "Investigar",
      who: "investigator",
      how: "En la ficha: «Registrar diligencia», «Medida de resguardo» y mensajes con el denunciante.",
    },
    ...(extra.investigation ?? []),
    // Los pasos de la empresa se registran antes de la respuesta final (los obligatorios condicionan el cierre).
    ...cfg.steps.map(companyStep),
    { title: "Proponer la conclusión", who: "investigator", how: "En la ficha: «Proponer conclusión» con el informe.", status: "resolution" },
    {
      title: "Aprobar el cierre",
      who: "resolver",
      how: "Menú «Por resolver» → «Aprobar cierre» con la resolución y la respuesta al denunciante, o «Devolver con observaciones».",
      deadline: { text: `Respuesta en ${daysLabel(cfg.closureDays, cfg.dayKind)}`, legal: false },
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
    intro: "Ley 21.643 y DS 21/2024. Los plazos en días hábiles excluyen sábados, domingos y festivos.",
    steps: [
      { ...RECEIVE, detail: "No puede ser anónima: se identifica a la persona afectada (nombre, RUN y correo personal)." },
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
      { title: "Asignar investigador", who: "manager", how: "«Por asignar» → «Asignar».", status: "investigating" },
      {
        title: "Investigar oyendo a ambas partes",
        who: "investigator",
        how: "En la ficha: «Registrar diligencia» (entrevistas, documentos), medidas y mensajes.",
      },
      { title: "Proponer la conclusión", who: "investigator", how: "«Proponer conclusión» con el informe.", status: "resolution" },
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
    notes: ["Una denuncia de Ley Karin no se puede desestimar: siempre se investiga o se deriva a la DT."],
  },
  {
    key: "karin_dt",
    framework: "ley_karin",
    title: "Investiga la Dirección del Trabajo",
    intro: "Cuando la empresa deriva la denuncia (o el denunciante lo pide) y cuando la persona denunció directamente ante la DT.",
    steps: [
      { ...RECEIVE, detail: "Si la denunció ante la DT, el gestor la registra como «Notificada por la DT» y parte en seguimiento." },
      {
        title: "Medidas de resguardo y derivación al organismo administrador",
        who: "manager",
        how: "En la ficha: «Medida de resguardo» y registrar la derivación a la mutual o ISL.",
        deadline: { text: "El mismo día (o al ser notificada por la DT)", legal: true },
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
    intro: "Ley 20.393 modificada por la Ley 21.595. La ley exige el canal, pero no fija plazos de investigación.",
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
    intro: "Faltas al código de ética, políticas o reglamento interno. Plazos de referencia de ISO 37002, ajustables por la empresa.",
    steps: standardFlow(cfg("internal"), {}),
  },
];

const VARIANTS = [
  { title: "Notificada por un tribunal, la Agencia o el Ministerio Público", text: "Se registra con el plazo que fijó la autoridad y aparece el paso «Responder a…» con esa fecha." },
  { title: "Detectada internamente", text: "Por auditoría o controles: no hay denunciante, por lo que no hay acuse ni buzón de mensajes." },
  { title: "Remitida por otra empresa", text: "En subcontratación: los plazos corren desde que tu empresa la recibe." },
  { title: "Conflicto de interés", text: "Quien esté involucrado deja de ver el caso con cualquier rol; si era el investigador, el caso vuelve a asignación." },
];

/**
 * Flujo de denuncias: qué pasa con una denuncia según su ley, con los plazos y pasos propios de la empresa. Lo ven
 * todos los roles; el administrador del canal (con el módulo de flujos) lo edita aquí mismo.
 */
export function FlowGuidePage() {
  const { basePath, user, plan, apiBase, token, logout } = useChannel();
  const isAdmin = user.activeRole === "client_admin";
  const canEdit = isAdmin && planHas(plan, "custom_flows");
  const canSeeDeadlines = ["case_manager", "investigator", "auditor"].includes(user.activeRole);
  const [key, setKey] = useState("karin_internal");
  const [overview, setOverview] = useState<FlowOverview | null>(null);
  const [current, setCurrent] = useState<CurrentFlow[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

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

  const cfg = (f: FlowFramework) => current?.find((x) => x.framework === f)?.config ?? DEFAULT_FLOW;
  const flows = buildFlows(cfg);
  const flow = flows.find((f) => f.key === key)!;
  const karin = flow.framework === "ley_karin";
  const editable = overview?.flows.find((f) => f.framework === flow.framework) ?? null;
  const version = current?.find((x) => x.framework === flow.framework)?.version ?? null;

  const selectTab = (k: string) => {
    setKey(k);
    setEditing(false);
    setFlash(null);
  };

  return (
    <>
      <Breadcrumbs items={[{ label: "Inicio", to: basePath }, { label: "Flujo de denuncias" }]} />
      <PageHeader
        title="Flujo de denuncias"
        description={
          canEdit
            ? "Qué pasa con una denuncia desde que llega hasta que se cierra, según su ley. Aquí también ajustas los plazos de referencia y agregas los pasos propios de tu empresa: los cambios aplican a las denuncias nuevas."
            : "Qué pasa con una denuncia desde que llega hasta que se cierra, según su ley: quién actúa, qué botón usar, el plazo y en qué estado queda."
        }
      />

      <div className="-mx-1 mb-6 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist">
        {[
          { k: "karin_internal", label: FRAMEWORKS.ley_karin.label, active: karin },
          { k: "crimes", label: "Delitos (Ley 20.393)", active: key === "crimes" },
          { k: "data", label: "Datos personales (Ley 21.719)", active: key === "data" },
          { k: "internal", label: FRAMEWORKS.internal.label, active: key === "internal" },
        ].map((t) => (
          <button
            key={t.k}
            role="tab"
            aria-selected={t.active}
            onClick={() => selectTab(t.k)}
            className={`shrink-0 cursor-pointer rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition ${
              t.active ? "bg-accent text-white" : "bg-white text-gray-700 ring-1 ring-line hover:bg-gray-50"
            }`}
          >
            {t.label}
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

      {editing && editable && overview ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <FlowEditor
            key={flow.framework}
            flow={editable}
            defaultConfig={overview.defaultConfig}
            apiBase={apiBase}
            token={token}
            onUnauthorized={logout}
            onCancel={() => setEditing(false)}
            onSaved={(res, message) => {
              setOverview(res);
              setCurrent(res.flows);
              setEditing(false);
              setFlash(message);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
          <aside className="xl:sticky xl:top-24">
            <Versions flow={editable} />
          </aside>
        </div>
      ) : (
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel
          title={karin ? `Ley Karin · ${flow.title}` : flow.title}
          description={flow.intro}
          toolbar={
            !karin ? (
              canEdit && editable ? (
                <Button onClick={() => (setEditing(true), setFlash(null))}>
                  <Icon name="pencil" className="size-4" />
                  Editar flujo
                </Button>
              ) : undefined
            ) : karin ? (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 sm:inline-grid">
                {flows.filter((f) => f.framework === "ley_karin").map((f) => (
                  <button
                    key={f.key}
                    onClick={() => selectTab(f.key)}
                    className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                      key === f.key ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-800"
                    }`}
                  >
                    {f.title}
                  </button>
                ))}
              </div>
            ) : undefined
          }
        >
          <ol>
            {flow.steps.map((s, i) => (
              <li key={i} className="relative flex gap-4 pb-7 last:pb-0">
                {i < flow.steps.length - 1 && <span aria-hidden className="absolute top-9 bottom-0 left-4 w-px bg-line" />}
                <span
                  className={`relative flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                    s.optional ? "bg-white text-gray-500 ring-1 ring-line" : "bg-accent text-white"
                  }`}
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-gray-900">{s.title}</p>
                    {s.company && (
                      <span className="rounded-md bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">Paso de la empresa</span>
                    )}
                    {s.optional && <span className="text-xs text-gray-500">{s.company ? "(opcional)" : "(si corresponde)"}</span>}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${WHO[s.who].styles}`}>{WHO[s.who].label}</span>
                    {s.deadline && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
                          s.deadline.legal ? "bg-red-50 text-red-700 ring-red-600/15" : "bg-gray-50 text-gray-600 ring-gray-500/15"
                        }`}
                      >
                        <Icon name="clock" className="size-3" />
                        {s.deadline.text}
                        {!s.deadline.legal && (s.company ? " · de la empresa" : " · referencial")}
                      </span>
                    )}
                    {s.status && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-gray-500">
                        queda <Badge {...STATUS[s.status]} />
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-gray-600">{s.how}</p>
                  {s.detail && <p className="mt-1 text-sm text-gray-500">{s.detail}</p>}
                </div>
              </li>
            ))}
          </ol>
          {flow.notes?.map((n) => (
            <p key={n} className="mt-6 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 ring-1 ring-amber-600/15 ring-inset">
              {n}
            </p>
          ))}
          {!karin && (
            <p className="mt-6 text-sm text-gray-500">
              {version === null
                ? "Usa el flujo recomendado de la plataforma."
                : `Flujo de la empresa, versión ${version}. Las denuncias en curso siguen con la versión con que partieron.`}
            </p>
          )}
          {karin && isAdmin && (
            <p className="mt-6 flex items-start gap-2 text-sm text-gray-500">
              <Icon name="lock" className="mt-0.5 size-3.5 shrink-0 text-gray-400" />
              El procedimiento de Ley Karin lo fija la ley y no se puede editar. En cada caso, el gestor sí puede agregar
              tareas propias.
            </p>
          )}
        </Panel>

        <aside className="space-y-6 xl:sticky xl:top-24">
          {!karin && editable && <Versions flow={editable} />}
          <Panel title="Quién hace qué">
            <ul className="space-y-3 text-sm">
              {(["manager", "investigator", "resolver"] as Who[]).map((w) => (
                <li key={w} className="flex gap-3">
                  <span className={`h-fit shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${WHO[w].styles}`}>{WHO[w].label}</span>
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
              <span className="font-medium text-red-700">Rojo</span>: plazo legal. <span className="font-medium text-gray-700">Gris</span>:
              referencia de buenas prácticas. Cada denuncia muestra sus fechas exactas en su ficha
              {canSeeDeadlines && (
                <>
                  {" "}y en{" "}
                  <Link to={`${basePath}/deadlines`} className="font-medium text-highlight-text hover:underline">
                    Plazos
                  </Link>
                </>
              )}
              .
            </p>
          </Panel>
        </aside>
      </div>
      )}
    </>
  );
}

/** Historial de versiones del flujo de un marco (solo administrador). */
function Versions({ flow }: { flow: FlowOverview["flows"][number] }) {
  return (
    <Panel title="Versiones" description="Se conservan todas: cada denuncia sigue la versión con que partió.">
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
              {h.createdAt ? `${formatDate(h.createdAt, true)}${h.createdBy ? ` · ${h.createdBy}` : ""}` : "Flujo base de la plataforma"}
            </p>
            {h.note && h.version !== 0 && <p className="mt-0.5 text-gray-600">«{h.note}»</p>}
            <p className="mt-0.5 text-xs text-gray-500">
              {h.openCases === 0
                ? "Sin denuncias abiertas"
                : `${h.openCases} ${h.openCases === 1 ? "denuncia abierta" : "denuncias abiertas"}`}
            </p>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
