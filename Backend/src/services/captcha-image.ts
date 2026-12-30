import { randomInt } from "node:crypto";

/*
 * Imagen del código de verificación del portal, dibujada aquí (SVG) y sin servicios externos. Las letras van como
 * trazos —no como texto— para que no se puedan leer desde el código de la página, y cada una sale deformada,
 * girada y con ruido encima. Solo caracteres que no se confunden entre sí (sin 0/O, 1/I/L, 2/Z, 5/S, 8/B).
 */
export const CAPTCHA_ALPHABET = "ACDEFHJKMNPRTUVWXY34679";
export const CAPTCHA_LENGTH = 5;

type Stroke = [number, number][];
// Letras en una grilla de 4 de ancho por 6 de alto (y hacia abajo).
const GLYPHS: Record<string, Stroke[]> = {
  A: [[[0, 6], [2, 0], [4, 6]], [[1, 3.6], [3, 3.6]]],
  C: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5]]],
  D: [[[0, 0], [0, 6], [2.5, 6], [4, 4.5], [4, 1.5], [2.5, 0], [0, 0]]],
  E: [[[4, 0], [0, 0], [0, 6], [4, 6]], [[0, 3], [3, 3]]],
  F: [[[4, 0], [0, 0], [0, 6]], [[0, 3], [3, 3]]],
  H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
  J: [[[4, 0], [4, 5], [3, 6], [1, 6], [0, 5]]],
  K: [[[0, 0], [0, 6]], [[4, 0], [0, 3.6]], [[1.4, 2.6], [4, 6]]],
  M: [[[0, 6], [0, 0], [2, 3.2], [4, 0], [4, 6]]],
  N: [[[0, 6], [0, 0], [4, 6], [4, 0]]],
  P: [[[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]]],
  R: [[[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]], [[2, 3], [4, 6]]],
  T: [[[0, 0], [4, 0]], [[2, 0], [2, 6]]],
  U: [[[0, 0], [0, 5], [1, 6], [3, 6], [4, 5], [4, 0]]],
  V: [[[0, 0], [2, 6], [4, 0]]],
  W: [[[0, 0], [1, 6], [2, 2.5], [3, 6], [4, 0]]],
  X: [[[0, 0], [4, 6]], [[4, 0], [0, 6]]],
  Y: [[[0, 0], [2, 3], [4, 0]], [[2, 3], [2, 6]]],
  "3": [[[0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3], [1.5, 3]], [[3, 3], [4, 4], [4, 5], [3, 6], [1, 6], [0, 5]]],
  "4": [[[3, 6], [3, 0], [0, 4], [4, 4]]],
  "6": [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]]],
  "7": [[[0, 0], [4, 0], [1.5, 6]]],
  "9": [[[4, 3], [1, 3], [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [0, 6]]],
};

const WIDTH = 220;
const HEIGHT = 76;
/** Número aleatorio en [min, max) con 3 decimales. */
const rand = (min: number, max: number) => min + (randomInt(0, 100_000) / 100_000) * (max - min);
const f = (n: number) => n.toFixed(1);

export function randomCaptchaText(): string {
  return Array.from({ length: CAPTCHA_LENGTH }, () => CAPTCHA_ALPHABET[randomInt(0, CAPTCHA_ALPHABET.length)]).join("");
}

/** SVG del código, como data URI (la CSP del portal admite imágenes `data:`). */
export function captchaSvg(text: string): string {
  const parts: string[] = [];
  // Ruido de fondo: curvas y puntos claros.
  for (let i = 0; i < 6; i++) {
    parts.push(
      `<path d="M${f(rand(-10, 30))} ${f(rand(0, HEIGHT))} C${f(rand(40, 90))} ${f(rand(-20, HEIGHT + 20))} ${f(rand(120, 180))} ${f(rand(-20, HEIGHT + 20))} ${f(rand(190, WIDTH + 10))} ${f(rand(0, HEIGHT))}" stroke="hsl(${randomInt(0, 360)} 30% ${randomInt(65, 80)}%)" stroke-width="${f(rand(1, 2.2))}" fill="none"/>`,
    );
  }
  for (let i = 0; i < 45; i++) {
    parts.push(`<circle cx="${f(rand(0, WIDTH))}" cy="${f(rand(0, HEIGHT))}" r="${f(rand(0.6, 1.8))}" fill="hsl(${randomInt(0, 360)} 25% ${randomInt(55, 75)}%)"/>`);
  }
  // Letras: escala, giro, inclinación y temblor distintos por letra.
  const step = (WIDTH - 30) / text.length;
  [...text].forEach((ch, i) => {
    const s = rand(5.6, 7.2);
    const cx = 15 + step * i + step / 2 + rand(-4, 4);
    const cy = HEIGHT / 2 + rand(-6, 6);
    const rot = rand(-28, 28);
    const skew = rand(-14, 14);
    const color = `hsl(${randomInt(200, 260)} ${randomInt(40, 70)}% ${randomInt(18, 35)}%)`;
    const d = GLYPHS[ch]!
      .map((stroke) =>
        stroke
          .map(([x, y], j) => `${j === 0 ? "M" : "L"}${f((x - 2 + rand(-0.22, 0.22)) * s)} ${f((y - 3 + rand(-0.22, 0.22)) * s)}`)
          .join(" "),
      )
      .join(" ");
    parts.push(
      `<path transform="translate(${f(cx)} ${f(cy)}) rotate(${f(rot)}) skewX(${f(skew)})" d="${d}" stroke="${color}" stroke-width="${f(rand(2.6, 3.6))}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
    );
  });
  // Líneas que cruzan las letras (oscuras, para dificultar separar caracteres).
  for (let i = 0; i < 2; i++) {
    parts.push(
      `<path d="M0 ${f(rand(15, HEIGHT - 15))} Q${f(WIDTH / 2)} ${f(rand(-10, HEIGHT + 10))} ${WIDTH} ${f(rand(15, HEIGHT - 15))}" stroke="hsl(230 35% 30%)" stroke-width="1.6" fill="none" opacity="0.7"/>`,
    );
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><rect width="100%" height="100%" fill="#f6f7fb"/>${parts.join("")}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
