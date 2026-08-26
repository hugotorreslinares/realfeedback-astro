import type { ReviewResult } from "./types";
import { PANEL_SIZE, averageOf } from "./scoring";

/**
 * Jurado simulado.
 *
 * Se usa cuando `GEMINI_API_KEY` no está configurada, para que la aplicación
 * sea navegable de extremo a extremo sin credenciales (demo, CI, primer
 * despliegue). Es determinista: la misma imagen produce siempre la misma
 * revisión, de modo que el historial se mantiene coherente.
 */

const ROSTER = [
  {
    name: "Elena Vargas",
    specialty: "Retrato natural",
    reputation: 9.4,
    angles: [
      "El sujeto respira dentro del cuadro, pero el aire por encima de la cabeza compite con el rostro.",
      "La mirada dirige la lectura de la imagen y eso sostiene toda la composición.",
      "Falta una jerarquía clara: hay dos centros de interés peleando por el mismo espacio.",
    ],
  },
  {
    name: "Marcus Ríos",
    specialty: "Luz y color",
    reputation: 9.1,
    angles: [
      "Las altas luces conservan detalle, que es lo difícil en una escena con este contraste.",
      "La temperatura de color mezcla dos fuentes y eso ensucia los tonos de piel.",
      "La caída de luz sobre el fondo separa bien al sujeto sin recurrir a desenfoque.",
    ],
  },
  {
    name: "Sofía Klein",
    specialty: "Dirección visual",
    reputation: 8.9,
    angles: [
      "La paleta es coherente y eso da unidad, aunque el resultado se siente seguro.",
      "El punto de vista es el esperado; bajar la cámara cambiaría por completo la lectura.",
      "Hay una idea clara detrás de la toma y se sostiene sin necesidad de explicación.",
    ],
  },
  {
    name: "Liam Barreto",
    specialty: "Fotoperiodismo",
    reputation: 9.2,
    angles: [
      "La imagen cuenta algo, no solo muestra: hay un antes y un después implícitos.",
      "El momento está bien elegido, pero el encuadre recorta información que el lector necesita.",
      "El contexto se lee de inmediato y eso vale más que la perfección técnica.",
    ],
  },
  {
    name: "Chloé Duarte",
    specialty: "Curaduría contemporánea",
    reputation: 9.5,
    angles: [
      "Funcionaría en una secuencia; sola le falta un elemento que la vuelva irrepetible.",
      "El tratamiento remite a una tradición reconocible y la usa a su favor.",
      "La textura del grano acompaña el tema en lugar de decorarlo.",
    ],
  },
];

const FRAMING_NOTES = [
  "Composición equilibrada, con el sujeto ligeramente fuera del centro y espacio suficiente para respirar.",
  "El encuadre corta en una articulación y eso tensiona la lectura; un paso atrás lo resolvería.",
  "Las líneas del fondo conducen al sujeto, aunque el borde derecho queda cargado.",
];

const LIGHTING_NOTES = [
  "Luz suave y direccional que modela sin quemar las altas luces.",
  "El contraste es alto y las sombras cierran antes de tiempo; falta relleno.",
  "La fuente principal está muy frontal y aplana el volumen del sujeto.",
];

const CONCEPT_NOTES = [
  "Hay una intención clara y el tratamiento la acompaña de principio a fin.",
  "La idea es legible pero se apoya en un recurso muy transitado.",
  "El concepto se insinúa; le falta un gesto que lo vuelva inequívoco.",
];

const SUGGESTIONS = [
  "Reencuadra dejando un tercio de aire en la dirección de la mirada.",
  "Rellena las sombras medio paso para recuperar detalle sin perder contraste.",
  "Unifica la temperatura de color antes de ajustar la exposición.",
  "Baja el punto de vista a la altura del sujeto para ganar volumen.",
  "Simplifica el fondo: quita un elemento en lugar de agregar otro.",
  "Prueba un revelado con menos saturación y más separación tonal.",
];

/** Hash entero estable (FNV-1a de 32 bits) sobre una cadena. */
function hash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Generador pseudoaleatorio determinista a partir de una semilla. */
function seeded(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0xffffffff;
  };
}

function pick<T>(items: T[], rnd: () => number): T {
  return items[Math.floor(rnd() * items.length) % items.length];
}

export function buildMockReview(imageData: string): ReviewResult {
  const rnd = seeded(hash(imageData.slice(0, 2048)));

  const framing = 5 + Math.floor(rnd() * 5);
  const lighting = 5 + Math.floor(rnd() * 5);
  const concept = 5 + Math.floor(rnd() * 5);

  const jurors = ROSTER.slice(0, PANEL_SIZE).map((member) => ({
    name: member.name,
    specialty: member.specialty,
    reputation: member.reputation,
    feedback: pick(member.angles, rnd),
  }));

  const suggestions = [...SUGGESTIONS].sort(() => rnd() - 0.5).slice(0, 3);

  return {
    overallScore: averageOf(framing, lighting, concept),
    framing: { score: framing, description: pick(FRAMING_NOTES, rnd) },
    lighting: { score: lighting, description: pick(LIGHTING_NOTES, rnd) },
    concept: { score: concept, description: pick(CONCEPT_NOTES, rnd) },
    jurors,
    suggestions,
    source: "mock",
  };
}
