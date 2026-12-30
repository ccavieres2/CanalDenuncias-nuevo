/// <reference lib="webworker" />
// Resuelve la prueba de trabajo del portal en segundo plano, para que el formulario no se trabe en el celular.
import { solvePow } from "./sha256";

self.onmessage = (e: MessageEvent<{ salt: string; challenge: string; max: number }>) => {
  const { salt, challenge, max } = e.data;
  self.postMessage({ number: solvePow(salt, challenge, max) });
};
