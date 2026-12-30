import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { solvePow } from "./sha256";

/** Desafío firmado por el servidor (Backend/src/services/antibot.ts). */
interface Challenge {
  algorithm: "SHA-256";
  salt: string;
  challenge: string;
  max: number;
  issuedAt: number;
  signature: string;
}
export type AntibotSolution = Omit<Challenge, "algorithm"> & { number: number };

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

async function fetchAndSolve(apiBase: string): Promise<AntibotSolution> {
  const c = await api<Challenge>(`${apiBase}/challenge`);
  const number = await solve(c);
  return { salt: c.salt, challenge: c.challenge, max: c.max, issuedAt: c.issuedAt, signature: c.signature, number };
}

/**
 * Verificación invisible contra denuncias automáticas: al abrir el formulario se pide un desafío y el navegador lo
 * resuelve mientras la persona escribe. Sin terceros, cookies ni datos de la persona.
 */
export type AntibotStatus = "working" | "ready" | "error";

export function useAntibot(apiBase: string) {
  const pending = useRef<Promise<AntibotSolution> | null>(null);
  const [status, setStatus] = useState<AntibotStatus>("working");

  // Pide y resuelve un desafío; el estado se actualiza al terminar (lo muestra el recuadro de verificación).
  const start = useCallback(() => {
    const p = fetchAndSolve(apiBase);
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

  const refresh = useCallback(() => {
    setStatus("working");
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

  return { status, solution, refresh };
}
