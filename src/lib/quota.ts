import { FieldValue } from "firebase-admin/firestore";
import { DAILY_REVIEW_LIMIT, LIFETIME_REVIEW_LIMIT } from "./scoring";
import { getDb, isAdminConfigured } from "./firebase-admin";
import type { QuotaStatus } from "./types";

/**
 * Cuota gratuita de revisiones, aplicada del lado del servidor y guardada en
 * Firestore (colección `usage`, un documento por `uid`) — no en
 * `localStorage`, que cualquiera evade borrando datos del navegador.
 *
 * El día se calcula en UTC con la fecha del servidor (`YYYY-MM-DD`), no en
 * la zona horaria de quien sube la foto. Puede hacer que el reinicio diario
 * no caiga exactamente a medianoche local; es una simplificación aceptada
 * para la primera versión — ver `todo.md` si hace falta ajustarlo por
 * usuario más adelante.
 */

interface UsageDoc {
  dailyCount: number;
  dailyDate: string;
  lifetimeCount: number;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function toStatus(doc: UsageDoc | null, blocked: QuotaStatus["blocked"]): QuotaStatus {
  const dailyUsed = doc && doc.dailyDate === today() ? doc.dailyCount : 0;
  return {
    dailyUsed,
    dailyLimit: DAILY_REVIEW_LIMIT,
    lifetimeUsed: doc?.lifetimeCount ?? 0,
    lifetimeLimit: LIFETIME_REVIEW_LIMIT,
    blocked,
    unmetered: false,
  };
}

const UNMETERED_STATUS: QuotaStatus = {
  dailyUsed: 0,
  dailyLimit: DAILY_REVIEW_LIMIT,
  lifetimeUsed: 0,
  lifetimeLimit: LIFETIME_REVIEW_LIMIT,
  blocked: null,
  unmetered: true,
};

/** Solo lectura: para que el cliente muestre "2/3 hoy · 7/10 en total" sin gastar cuota. */
export async function getQuota(uid: string): Promise<QuotaStatus> {
  if (!isAdminConfigured()) return UNMETERED_STATUS;

  const snap = await getDb().collection("usage").doc(uid).get();
  const doc = snap.exists ? (snap.data() as UsageDoc) : null;

  if (doc && doc.lifetimeCount >= LIFETIME_REVIEW_LIMIT) return toStatus(doc, "lifetime");
  if (doc && doc.dailyDate === today() && doc.dailyCount >= DAILY_REVIEW_LIMIT) {
    return toStatus(doc, "daily");
  }
  return toStatus(doc, null);
}

/**
 * Chequea-y-consume una revisión de la cuota en una sola transacción
 * atómica —dos pestañas subiendo al mismo tiempo no pueden pisarse el
 * conteo—. Se llama ANTES de invocar a Gemini en `/api/review`, para no
 * gastar la llamada al modelo en un envío que de todos modos se va a
 * rechazar.
 *
 * Devuelve el `QuotaStatus` resultante. Si `blocked` no es `null`, el
 * llamador debe cortar ahí y no incrementar nada más —esta función ya
 * decidió no consumir cuota en ese caso.
 */
export async function consumeQuota(uid: string): Promise<QuotaStatus> {
  if (!isAdminConfigured()) return UNMETERED_STATUS;

  const ref = getDb().collection("usage").doc(uid);

  return getDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const doc = snap.exists ? (snap.data() as UsageDoc) : null;
    const isToday = doc?.dailyDate === today();
    const lifetimeCount = doc?.lifetimeCount ?? 0;
    const dailyCount = isToday ? (doc?.dailyCount ?? 0) : 0;

    if (lifetimeCount >= LIFETIME_REVIEW_LIMIT) {
      return toStatus({ dailyCount, dailyDate: today(), lifetimeCount }, "lifetime");
    }
    if (dailyCount >= DAILY_REVIEW_LIMIT) {
      return toStatus({ dailyCount, dailyDate: today(), lifetimeCount }, "daily");
    }

    const next: UsageDoc = {
      dailyCount: dailyCount + 1,
      dailyDate: today(),
      lifetimeCount: lifetimeCount + 1,
    };
    tx.set(ref, { ...next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return toStatus(next, null);
  });
}

/** Registra que el usuario tocó "hazte premium" al llegar al tope — es el lead, no un cobro. */
export async function recordPremiumInterest(uid: string): Promise<void> {
  if (!isAdminConfigured()) return;
  await getDb()
    .collection("usage")
    .doc(uid)
    .set(
      { interestedInPremium: true, interestedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
}
