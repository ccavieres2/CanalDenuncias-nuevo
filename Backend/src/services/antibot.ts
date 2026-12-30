import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { config } from "../config.js";
import { HttpError } from "../errors.js";
import { captchaSvg, randomCaptchaText } from "./captcha-image.js";

/*
 * Protección contra denuncias automáticas sin terceros ni datos del denunciante (estilo ALTCHA, propia):
 * - Prueba de trabajo: el navegador busca un número n tal que sha256(salt + n) = challenge. Para una persona son
 *   1–3 segundos invisibles mientras escribe; para un bot que envía miles de denuncias es caro.
 * - Tiempo mínimo: el desafío lleva firmada la hora de entrega; un formulario enviado en segundos no lo escribió nadie.
 * - Código en imagen: la persona escribe los caracteres de una imagen dibujada aquí (captcha-image.ts). La respuesta
 *   viaja solo como HMAC con clave del servidor, así que no se puede deducir desde el navegador.
 * - Campo trampa (en la ruta): un campo oculto que solo llenan los bots.
 * No se guarda nada en la base ni se usan cookies: el desafío va firmado con HMAC y lo único en memoria son los
 * salt ya usados (para que una solución no sirva dos veces), que se borran solos al vencer.
 */

/**
 * Rango del número secreto: en promedio se prueba la mitad (≈ 250.000 hashes). Medido: peor caso ≈ 1,5 s en un
 * computador y unos pocos segundos en un celular, mientras la persona escribe; a un bot le cuesta eso por denuncia.
 */
const MAX_NUMBER = 500_000;
/** Menos que esto entre abrir el formulario y enviarlo no es una persona escribiendo. */
export const MIN_FILL_MS = 8_000;
/** El formulario puede quedar abierto un buen rato (relatos largos); después hay que pedir otro desafío. */
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

// Clave propia derivada del secreto de la aplicación: no reutiliza la firma de las sesiones.
const key = createHmac("sha256", config.jwtSecret).update("antibot-challenge-v1").digest();

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const hmac = (s: string) => createHmac("sha256", key).update(s).digest("hex");
const sign = (salt: string, challenge: string, issuedAt: number, max: number, opened: number, captchaHash: string) =>
  hmac(`${salt}.${challenge}.${issuedAt}.${max}.${opened}.${captchaHash}`);
const captchaHashOf = (salt: string, answer: string) => hmac(`captcha.${salt}.${answer.trim().toUpperCase()}`);
const openedSigOf = (opened: number) => hmac(`opened.${opened}`);

/**
 * Desafío nuevo. `keep` (hora en que se abrió el formulario, firmada) se usa al pedir otra imagen o tras un código
 * incorrecto: así el tiempo mínimo se cuenta desde que se abrió el formulario y no obliga a esperar de nuevo.
 */
export function createChallenge(keep?: { opened: number; openedSig: string }) {
  const now = Date.now();
  const keepValid =
    keep &&
    /^[a-f0-9]{64}$/.test(keep.openedSig) &&
    timingSafeEqual(Buffer.from(openedSigOf(keep.opened), "hex"), Buffer.from(keep.openedSig, "hex")) &&
    now - keep.opened < MAX_AGE_MS &&
    keep.opened <= now;
  const opened = keepValid ? keep.opened : now;
  const salt = randomBytes(12).toString("hex");
  const challenge = sha256(salt + randomInt(0, MAX_NUMBER + 1));
  const text = randomCaptchaText();
  const captchaHash = captchaHashOf(salt, text);
  return {
    algorithm: "SHA-256" as const,
    salt,
    challenge,
    max: MAX_NUMBER,
    issuedAt: now,
    opened,
    openedSig: openedSigOf(opened),
    captchaHash,
    image: captchaSvg(text),
    signature: sign(salt, challenge, now, MAX_NUMBER, opened, captchaHash),
  };
}

export const solutionSchema = z.object({
  salt: z.string().regex(/^[a-f0-9]{24}$/),
  challenge: z.string().regex(/^[a-f0-9]{64}$/),
  max: z.number().int().positive().max(10_000_000),
  issuedAt: z.number().int().positive(),
  opened: z.number().int().positive(),
  captchaHash: z.string().regex(/^[a-f0-9]{64}$/),
  signature: z.string().regex(/^[a-f0-9]{64}$/),
  number: z.number().int().min(0),
  captcha: z.string().max(20).default(""),
});

/** Salt ya usados → vencimiento. Un solo proceso de backend por servidor, así que basta con memoria. */
const used = new Map<string, number>();
function purge(now: number) {
  for (const [salt, exp] of used) if (exp < now) used.delete(salt);
}

const EXPIRED = "La verificación del formulario venció. Vuelve a intentarlo.";

/** Lanza HttpError si la solución no es válida. `code: "antibot"` permite al portal pedir otro desafío y reintentar. */
export function verifySolution(raw: unknown, now = Date.now()) {
  const parsed = solutionSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, EXPIRED, "antibot");
  const s = parsed.data;
  const expected = Buffer.from(sign(s.salt, s.challenge, s.issuedAt, s.max, s.opened, s.captchaHash), "hex");
  if (!timingSafeEqual(expected, Buffer.from(s.signature, "hex"))) throw new HttpError(400, EXPIRED, "antibot");
  if (now - s.issuedAt > MAX_AGE_MS || s.issuedAt > now + 60_000) throw new HttpError(400, EXPIRED, "antibot");
  if (s.opened > s.issuedAt || now - s.opened < MIN_FILL_MS) {
    throw new HttpError(429, "Enviaste el formulario demasiado rápido. Espera unos segundos y vuelve a intentarlo.", "too_fast");
  }
  purge(now);
  if (used.has(s.salt)) throw new HttpError(400, EXPIRED, "antibot");
  // Código incorrecto: la imagen ya no sirve (se marca usada), para que no se pueda probar combinaciones con ella.
  if (!timingSafeEqual(Buffer.from(captchaHashOf(s.salt, s.captcha), "hex"), Buffer.from(s.captchaHash, "hex"))) {
    used.set(s.salt, s.issuedAt + MAX_AGE_MS);
    throw new HttpError(400, "El código no coincide con la imagen. Escribe el código de la imagen nueva.", "captcha");
  }
  if (s.number > s.max || sha256(s.salt + s.number) !== s.challenge) throw new HttpError(400, EXPIRED, "antibot");
  used.set(s.salt, s.issuedAt + MAX_AGE_MS);
}

/** Si la denuncia no se guardó (p. ej. faltaba un dato), la misma solución puede usarse al corregir y reenviar. */
export function releaseSolution(raw: unknown) {
  const salt = (raw as { salt?: unknown } | null)?.salt;
  if (typeof salt === "string") used.delete(salt);
}
