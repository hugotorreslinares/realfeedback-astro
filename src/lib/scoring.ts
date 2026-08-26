/**
 * Reglas de reputación de RealFeedback.
 * Se mantienen en un solo módulo para que cliente y servidor
 * nunca discrepen sobre cuántos puntos vale un envío.
 */

/** Número de colegas que forman el panel de revisión. */
export const PANEL_SIZE = 5;

/** Puntaje mínimo (exclusivo) que premia un envío. */
export const REWARD_THRESHOLD = 6;

/** Puntos otorgados cuando el envío supera el umbral. */
export const REWARD_POINTS = 10;

/** Tamaño máximo aceptado por el cliente antes de comprimir. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Lado mayor al que se reduce la imagen antes de enviarla al servidor. */
export const MAX_IMAGE_EDGE = 1280;

/**
 * Cuota gratuita de revisiones (ver `src/lib/quota.ts`). Un usuario puede
 * subir hasta `DAILY_REVIEW_LIMIT` fotos por día, hasta acumular
 * `LIFETIME_REVIEW_LIMIT` revisiones en total —de por vida, no se
 * reinicia—. Al llegar a ese tope se le ofrece pasar a un plan pago.
 */
export const DAILY_REVIEW_LIMIT = 3;
export const LIFETIME_REVIEW_LIMIT = 10;

export interface Reward {
  id: string;
  name: string;
  detail: string;
  cost: number;
}

export const REWARDS: Reward[] = [
  {
    id: "curator-badge",
    name: "Insignia de Curador",
    detail: "Marca tu perfil como revisor verificado en los paneles.",
    cost: 30,
  },
  {
    id: "masters-circle",
    name: "Círculo de Maestros",
    detail: "Acceso a los paneles cerrados de los fotógrafos mejor calificados.",
    cost: 50,
  },
  {
    id: "preset-pack",
    name: "Pack de presets de la comunidad",
    detail: "Los ajustes de revelado más usados por el top 10 de la red.",
    cost: 80,
  },
];

/** Devuelve los puntos que gana un envío según su puntaje general. */
export function pointsFor(overallScore: number): number {
  return overallScore > REWARD_THRESHOLD ? REWARD_POINTS : 0;
}

/** Promedio de los tres criterios, redondeado a un decimal. */
export function averageOf(framing: number, lighting: number, concept: number): number {
  return Math.round(((framing + lighting + concept) / 3) * 10) / 10;
}

/** Recorta un número al rango 0–10 y lo redondea a un decimal. */
export function clampScore(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.min(10, Math.max(0, n)) * 10) / 10;
}
