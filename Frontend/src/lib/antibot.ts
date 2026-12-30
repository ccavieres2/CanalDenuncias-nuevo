import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { solvePow } from "./sha256";

/** Desafío firmado por el servidor (Backend/src/services/antibot.ts), con la imagen del código. */
interface Challenge {
  algorithm: "SHA-256";
  salt: string;
  challenge: string;
  max: number;
  issuedAt: number;
  opened: number;
  openedSig: string;
  captchaHash: string;
  image: string;
  signature: string;
}
/** Lo que se envía con la denuncia (más `captcha`, el código que escribió la persona). */
export interface AntibotSolution {
  salt: string;
  challenge: string;
  max: number;
  issuedAt: number;
  opened: number;
  captchaHash: string;
  signature: string;
  number: number;
}

function solve(c: Challenge): Promise<number> {
  return new Promise((resolve, reject) => {
    const done = (n: number | null) => (n === null ? reject(new Error("pow")) : resolve(n));
    try {
      const worker = new Worker(new URL("./pow.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<{ number: number | null }>) => {
        worker.terminate();
        done(e.data.number);
      };
      worker.onerror = () => {
        worker.terminate();
        done(solvePow(c.salt, c.challenge, c.max));
      };
      worker.postMessage({ salt: c.salt, challenge: c.challenge, max: c.max });
    } catch {
      // Sin Web Workers (navegadores muy antiguos): se resuelve aquí mismo.
      setTimeout(() => done(solvePow(c.salt, c.challenge, c.max)), 0);
    }
  });
}

export type AntibotStatus = "working" | "ready" | "error";

/**
 * Verificación contra denuncias automáticas: al abrir el formulario se pide un desafío; el navegador resuelve la
 * prueba de trabajo mientras la persona escribe y, al final, ella escribe el código de la imagen. Sin terceros,
 * cookies ni datos de la persona.
 */
export function useAntibot(apiBase: string) {
  const pending = useRef<Promise<AntibotSolution> | null>(null);
  const opened = useRef<{ opened: number; openedSig: string } | null>(null);
  const [status, setStatus] = useState<AntibotStatus>("working");
  const [image, setImage] = useState<string | null>(null);

  // Pide un desafío (conservando la hora en que se abrió el formulario) y resuelve la prueba de trabajo.
  const start = useCallback(() => {
    const keep = opened.current ? `?opened=${opened.current.opened}&openedSig=${opened.current.openedSig}` : "";
    const p = api<Challenge>(`${apiBase}/challenge${keep}`).then(async (c) => {
      opened.current = { opened: c.opened, openedSig: c.openedSig };
      if (pending.current === p) setImage(c.image);
      const number = await solve(c);
      const { salt, challenge, max, issuedAt, captchaHash, signature } = c;
      return { salt, challenge, max, issuedAt, opened: c.opened, captchaHash, signature, number };
    });
    pending.current = p;
    p.then(
      () => pending.current === p && setStatus("ready"),
      () => pending.current === p && setStatus("error"),
    );
    return p;
  }, [apiBase]);

  useEffect(() => {
    start();
  }, [start]);

  /** Otra imagen (o desafío nuevo tras un código incorrecto). */
  const refresh = useCallback(() => {
    setStatus("working");
    setImage(null);
    return start();
  }, [start]);

  /** La solución lista (espera si todavía se está calculando; reintenta si falló la descarga). */
  const solution = useCallback(async () => {
    try {
      return await (pending.current ?? refresh());
    } catch {
      return refresh();
    }
  }, [refresh]);

  return { status, image, solution, refresh };
}
