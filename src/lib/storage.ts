import type { HistoryEntry } from "./types";

/**
 * Capa de persistencia del MVP: `localStorage`, escrita a nombre de la
 * cuenta de Google (`uid`) que entrega Firebase Auth.
 *
 * Toda la app habla con estas funciones y nunca con `localStorage`
 * directamente, para que migrar a Supabase o Firestore sea cambiar
 * este único archivo por llamadas a la base de datos —el esquema
 * sugerido ya vive en `docs/arquitectura.md` §4.
 *
 * Puntos, recompensas canjeadas e historial se guardan por `uid`, no
 * globalmente: antes de Firebase Auth el "usuario" era un nombre escrito a
 * mano sin verificación, así que dos personas en el mismo navegador podían
 * pisarse los puntos. Con `uid` real eso ya no pasa.
 */

const POINTS_PREFIX = "realfeedback:points:";
const CLAIMED_PREFIX = "realfeedback:claimed:";
const HISTORY_PREFIX = "realfeedback:history:";
const HISTORY_LIMIT = 12;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Cuota llena o modo privado: la sesión sigue viva en memoria.
  }
}

export function getPoints(uid: string): number {
  const value = read<number>(POINTS_PREFIX + uid, 0);
  return Number.isFinite(value) ? value : 0;
}

export function setPoints(uid: string, value: number): void {
  write(POINTS_PREFIX + uid, Math.max(0, Math.round(value)));
}

export function getClaimed(uid: string): string[] {
  return read<string[]>(CLAIMED_PREFIX + uid, []);
}

export function addClaimed(uid: string, rewardId: string): void {
  const claimed = getClaimed(uid);
  if (!claimed.includes(rewardId)) {
    claimed.push(rewardId);
    write(CLAIMED_PREFIX + uid, claimed);
  }
}

export function getHistory(uid: string): HistoryEntry[] {
  return read<HistoryEntry[]>(HISTORY_PREFIX + uid, []);
}

export function addHistoryEntry(uid: string, entry: HistoryEntry): HistoryEntry[] {
  const history = [entry, ...getHistory(uid)].slice(0, HISTORY_LIMIT);
  write(HISTORY_PREFIX + uid, history);
  return history;
}
