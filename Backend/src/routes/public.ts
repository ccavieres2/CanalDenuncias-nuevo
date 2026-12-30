import express, { type Request, Router } from "express";
import { createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { z } from "zod";
import { HttpError } from "../errors.js";
import { publicBranding, readLogo } from "../services/branding.js";
import { signReporterToken, verifyReporterToken } from "../services/auth.js";
import { addReporterFile } from "../services/case-files.js";
import { createChallenge, releaseSolution, verifySolution } from "../services/antibot.js";
import { base32Encode } from "../services/totp.js";
import {
  addReporterMessage,
  authenticateByAuthenticator,
  authenticateByKey,
  authenticatorConfirm,
  authenticatorRemove,
  authenticatorSetup,
  getPublicPortal,
  getReporterMessages,
  getReporterView,
  submitReport,
} from "../services/cases.js";

/**
 * Portal del denunciante: /api/t/:slug/public/... Sin cuenta: el denunciante entra con su clave de seguimiento o
 * con el código de su app de autenticación, y recibe una sesión de 30 minutos solo para su denuncia. Cada empresa
 * recibe las denuncias en su propia base. No se guarda la IP ni el dispositivo del denunciante (los límites de
 * intentos solo viven en memoria).
 */
export const publicRouter = Router({ mergeParams: true });

// Nada del portal debe quedar guardado en el navegador, en un proxy de la red de la empresa ni viajar como
// «página de origen» a otros sitios.
publicRouter.use((_req, res, next) => {
  res.set({ "Cache-Control": "no-store", Pragma: "no-cache", "Referrer-Policy": "no-referrer" });
  next();
});

/**
 * Los límites de intentos necesitan distinguir conexiones, pero no guardan la IP: usan una huella HMAC con una clave
 * aleatoria que solo existe en la memoria de este proceso (cambia en cada reinicio) y que nunca se escribe en disco.
 */
const ipSecret = randomBytes(32);
const fingerprint = (value: string) => createHmac("sha256", ipSecret).update(value).digest("base64url");

const limiter = (limit: number, windowMinutes: number, message: string) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: message },
    // ipKeyGenerator agrupa IPv6 por subred (para que no se pueda esquivar el límite) antes de la huella.
    keyGenerator: (req) => fingerprint(ipKeyGenerator(req.ip ?? "")),
  });

const submitLimiter = limiter(10, 60, "Se enviaron demasiadas denuncias desde esta conexión. Intenta nuevamente en una hora.");
// Impide adivinar claves de seguimiento por fuerza bruta.
const trackLimiter = limiter(40, 15, "Demasiados intentos. Espera unos minutos antes de volver a intentarlo.");

const keySchema = z.string().trim().min(16).max(40);

publicRouter.get("/portal", async (req, res) => {
  const [portal, branding] = await Promise.all([getPublicPortal(req.tenant!), publicBranding(req.tenant!)]);
  res.json({ ...portal, branding });
});

/** Logo de la empresa (lo usan el portal, la pantalla de ingreso y el panel). */
publicRouter.get("/logo", async (req, res) => {
  const logo = await readLogo(req.tenant!);
  if (!logo) throw new HttpError(404, "Sin logo");
  res.set({
    "Content-Type": logo.mime,
    "Cache-Control": "public, max-age=300",
    "X-Content-Type-Options": "nosniff",
  });
  res.send(logo.body);
});

/** Id de la denuncia de una sesión del denunciante válida para esta empresa. */
function sessionCase(req: Request): string {
  const { session } = z.object({ session: z.string().min(10).max(2000) }).parse(req.body);
  const payload = verifyReporterToken(session, req.tenant!.slug);
  if (!payload) throw new HttpError(401, "Tu sesión expiró. Vuelve a ingresar.");
  return payload.sub;
}

const withSession = async (tenant: Request["tenant"], caseId: string) => ({
  ...(await getReporterView(tenant!, caseId)),
  session: signReporterToken(caseId, tenant!.slug),
});

// Desafío de la prueba de trabajo contra denuncias automáticas (services/antibot.ts). No guarda nada.
const challengeLimiter = limiter(60, 15, "Demasiadas solicitudes. Espera unos minutos.");
publicRouter.get("/challenge", challengeLimiter, (req, res) => {
  // Al pedir otra imagen se conserva la hora (firmada) en que se abrió el formulario.
  const keep = z
    .object({ opened: z.coerce.number().int().positive(), openedSig: z.string().max(64) })
    .safeParse(req.query);
  res.json(createChallenge(keep.success ? keep.data : undefined));
});

publicRouter.post("/reports", submitLimiter, async (req, res) => {
  const { antibot, website, ...report } = (req.body ?? {}) as Record<string, unknown>;
  // Campo trampa: una persona nunca lo ve. Al bot se le responde como si se hubiera recibido, para que no ajuste.
  if (typeof website === "string" && website.trim()) {
    const year = new Date().getFullYear();
    res.status(201).json({
      code: `DEN-${year}-${String(randomInt(1000, 10000))}`,
      trackingKey: base32Encode(randomBytes(10)).match(/.{4}/g)!.join("-"),
      session: signReporterToken(randomUUID(), req.tenant!.slug),
    });
    return;
  }
  verifySolution(antibot);
  try {
    const { id, code, trackingKey } = await submitReport(req.tenant!, report);
    // La sesión permite asociar la app de autenticación de inmediato, sin volver a escribir la clave.
    res.status(201).json({ code, trackingKey, session: signReporterToken(id, req.tenant!.slug) });
  } catch (err) {
    releaseSolution(antibot);
    throw err;
  }
});

/**
 * Ingreso al seguimiento: con la clave de seguimiento o con el código de la denuncia + el código de la app de
 * autenticación. POST para que nada de esto quede en la URL ni en los registros del servidor.
 */
publicRouter.post("/track", trackLimiter, async (req, res) => {
  const input = z
    .union([
      z.object({ key: keySchema }),
      z.object({
        code: z.string().trim().regex(/^DEN-\d{4}-\d{4,}$/i, { message: "Código de denuncia inválido" }),
        otp: z.string().trim().regex(/^\d{6}$/, { message: "El código de la app tiene 6 dígitos" }),
      }),
    ])
    .parse(req.body);
  const caseId =
    "key" in input
      ? await authenticateByKey(req.tenant!, input.key)
      : await authenticateByAuthenticator(req.tenant!, input.code, input.otp);
  res.json(await withSession(req.tenant, caseId));
});

publicRouter.post("/track/view", trackLimiter, async (req, res) => {
  res.json(await withSession(req.tenant, sessionCase(req)));
});

// La página de seguimiento abierta consulta los mensajes nuevos cada pocos segundos: límite propio, más holgado que
// el de ingreso (no sirve para adivinar claves, porque exige una sesión válida). No renueva la sesión: mirar la
// pantalla no cuenta como actividad, así la sesión sigue venciendo en un computador compartido.
const pollLimiter = limiter(300, 15, "Demasiadas consultas. Espera unos minutos.");

publicRouter.post("/track/messages/poll", pollLimiter, async (req, res) => {
  res.json(await getReporterMessages(req.tenant!, sessionCase(req)));
});

publicRouter.post("/track/messages", trackLimiter, async (req, res) => {
  const caseId = sessionCase(req);
  const { body } = z
    .object({
      body: z
        .string()
        .trim()
        .min(1, { message: "Escribe un mensaje" })
        .max(5000, { message: "El mensaje admite hasta 5000 caracteres" }),
    })
    .parse(req.body);
  await addReporterMessage(req.tenant!, caseId, body);
  res.status(201).json(await withSession(req.tenant, caseId));
});

/* ---------- Archivos (evidencias) del denunciante */

// Suficiente para adjuntar evidencias sin permitir llenar el almacenamiento desde una conexión.
const uploadLimiter = limiter(30, 60, "Subiste demasiados archivos. Intenta nuevamente en una hora.");
// Cuerpo binario (no base64). El límite real por archivo (10 MB) lo valida el servicio; aquí se corta antes.
const rawFile = express.raw({ type: "application/octet-stream", limit: "11mb" });

/**
 * El archivo viaja como cuerpo binario; la sesión y el nombre van en cabeceras (el nombre codificado con
 * encodeURIComponent). Como en el resto del portal, no se registra IP ni dispositivo, ni se audita.
 */
publicRouter.post("/track/files", uploadLimiter, rawFile, async (req, res) => {
  const { session, name } = z
    .object({ session: z.string().min(10).max(2000), name: z.string().min(1).max(600) })
    .parse({ session: req.get("x-reporter-session"), name: req.get("x-file-name") });
  const payload = verifyReporterToken(session, req.tenant!.slug);
  if (!payload) throw new HttpError(401, "Tu sesión expiró. Vuelve a ingresar.");
  if (!Buffer.isBuffer(req.body)) throw new HttpError(415, "Envía el archivo como application/octet-stream.");
  let fileName: string;
  try {
    fileName = decodeURIComponent(name);
  } catch {
    throw new HttpError(400, "Nombre de archivo inválido.");
  }
  await addReporterFile(req.tenant!, payload.sub, fileName, req.body);
  res.status(201).json(await withSession(req.tenant, payload.sub));
});

/* ---------- App de autenticación del denunciante (opcional) */

publicRouter.post("/track/authenticator/setup", trackLimiter, async (req, res) => {
  res.json(await authenticatorSetup(req.tenant!, sessionCase(req)));
});

publicRouter.post("/track/authenticator/confirm", trackLimiter, async (req, res) => {
  const caseId = sessionCase(req);
  const { otp } = z.object({ otp: z.string().trim().regex(/^\d{6}$/, { message: "El código tiene 6 dígitos" }) }).parse(req.body);
  await authenticatorConfirm(req.tenant!, caseId, otp);
  res.json(await withSession(req.tenant, caseId));
});

publicRouter.post("/track/authenticator/remove", trackLimiter, async (req, res) => {
  const caseId = sessionCase(req);
  await authenticatorRemove(req.tenant!, caseId);
  res.json(await withSession(req.tenant, caseId));
});
