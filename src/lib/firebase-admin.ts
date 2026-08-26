import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

/**
 * Firebase Admin — solo servidor. Verifica quién llama a `/api/*` y guarda
 * el conteo de cuota en Firestore. Nunca importar este archivo desde
 * `src/scripts/app.ts` ni desde ningún componente `.astro` con `client:` —
 * la cuenta de servicio es un secreto real, a diferencia de la config de
 * `src/lib/firebase.ts` (que sí es pública a propósito).
 *
 * Requiere tres variables de entorno privadas (sin prefijo `PUBLIC_`):
 * `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`,
 * `FIREBASE_ADMIN_PRIVATE_KEY` — salen del JSON de una cuenta de servicio
 * (consola de Firebase → Configuración del proyecto → Cuentas de servicio
 * → Generar nueva clave privada). Ver README para el paso a paso.
 *
 * Principio de degradación (igual que `GEMINI_API_KEY` y `PUBLIC_FIREBASE_*`):
 * si esto no está configurado, `isAdminConfigured()` devuelve `false` y
 * quien llama —`/api/review`, `src/lib/quota.ts`— se salta la verificación
 * y la cuota en vez de romperse. Es cómodo para desarrollo local sin la
 * credencial a mano, pero en producción sin esto configurado NO hay límite
 * de uso real: la app funciona, pero no está protegida.
 */

function privateKey(): string | undefined {
  const raw = import.meta.env.FIREBASE_ADMIN_PRIVATE_KEY || process.env.FIREBASE_ADMIN_PRIVATE_KEY;
  // El .env guarda la clave en una sola línea con "\n" literales; hay que
  // convertirlos a saltos de línea reales antes de pasarla al SDK.
  return raw?.replace(/\\n/g, "\n");
}

function projectId(): string | undefined {
  return import.meta.env.FIREBASE_ADMIN_PROJECT_ID || process.env.FIREBASE_ADMIN_PROJECT_ID;
}

function clientEmail(): string | undefined {
  return import.meta.env.FIREBASE_ADMIN_CLIENT_EMAIL || process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
}

export function isAdminConfigured(): boolean {
  return Boolean(projectId() && clientEmail() && privateKey());
}

let app: App | null = null;

function getAdminApp(): App {
  if (app) return app;
  const existing = getApps();
  if (existing.length > 0) {
    app = existing[0];
    return app;
  }
  app = initializeApp({
    credential: cert({
      projectId: projectId(),
      clientEmail: clientEmail(),
      privateKey: privateKey(),
    }),
  });
  return app;
}

/** Verifica un ID token de Firebase Auth. `null` si es inválido, expiró, o no hay credencial configurada. */
export async function verifyIdToken(token: string): Promise<{ uid: string } | null> {
  if (!isAdminConfigured()) return null;
  try {
    const decoded = await getAuth(getAdminApp()).verifyIdToken(token);
    return { uid: decoded.uid };
  } catch {
    return null;
  }
}

/**
 * Extrae y verifica el `uid` del header `Authorization: Bearer <token>` de
 * una request. `null` si falta el header, el token es inválido, o no hay
 * credencial de Admin configurada —en ese último caso el endpoint que
 * llama decide si eso significa "sin cuota" (ver `isAdminConfigured()`) o
 * "rechazar", según lo crítico que sea saber quién llama.
 */
export async function uidFromRequest(request: Request): Promise<string | null> {
  const header = request.headers.get("authorization") ?? request.headers.get("Authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  if (!token) return null;
  const result = await verifyIdToken(token);
  return result?.uid ?? null;
}

let db: Firestore | null = null;

/** Cliente de Firestore. Solo llamar cuando `isAdminConfigured()` es `true`. */
export function getDb(): Firestore {
  if (!db) db = getFirestore(getAdminApp());
  return db;
}
