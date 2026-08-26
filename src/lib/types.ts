/** Contratos compartidos entre el cliente y los endpoints del servidor. */

export interface Juror {
  /** Nombre público del colega revisor. */
  name: string;
  /** Especialidad declarada en su perfil (retrato, luz, fotoperiodismo…). */
  specialty: string;
  /** Reputación acumulada en la comunidad, 0–10. */
  reputation: number;
  /** Crítica argumentada: el porqué de la calificación. */
  feedback: string;
}

export interface CriterionScore {
  score: number;
  description: string;
}

export interface ReviewResult {
  overallScore: number;
  framing: CriterionScore;
  lighting: CriterionScore;
  concept: CriterionScore;
  jurors: Juror[];
  suggestions: string[];
  /** `gemini` = jurado asistido por IA. `mock` = jurado simulado local. */
  source: "gemini" | "mock";
}

export interface EnhanceResult {
  /** Data URL de la versión corregida, o `null` si el modelo no devolvió imagen. */
  image: string | null;
  note: string;
  source: "gemini" | "mock";
}

export interface HistoryEntry {
  id: string;
  date: string;
  imageSrc: string;
  correctedSrc: string | null;
  review: ReviewResult;
}

export interface ImagePayload {
  mimeType: string;
  data: string;
}

/**
 * Estado de la cuota gratuita de revisiones de un usuario (ver
 * `src/lib/quota.ts` y `DAILY_REVIEW_LIMIT`/`LIFETIME_REVIEW_LIMIT` en
 * `scoring.ts`). `blocked` es `null` cuando puede seguir subiendo fotos.
 * `unmetered: true` significa que el servidor no tiene Firebase Admin
 * configurado y no está aplicando ningún límite —ver `isAdminConfigured()`.
 */
export interface QuotaStatus {
  dailyUsed: number;
  dailyLimit: number;
  lifetimeUsed: number;
  lifetimeLimit: number;
  blocked: "daily" | "lifetime" | null;
  unmetered: boolean;
}
