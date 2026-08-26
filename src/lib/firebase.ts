import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";

/**
 * Cliente de Firebase Auth. Vive en el navegador: la configuración de Firebase
 * (apiKey, authDomain, etc.) es pública por diseño —identifica el proyecto,
 * no autoriza nada por sí sola— por eso viaja en variables `PUBLIC_*` y no
 * junto a `GEMINI_API_KEY`. Lo que protege la cuenta son los dominios
 * autorizados que se configuran en la consola de Firebase, no esta clave.
 *
 * Nota de alcance: hoy solo autentica en el cliente. Los endpoints
 * `/api/review` y `/api/enhance` siguen sin verificar el token de Firebase —
 * ver "Verificar el ID token de Firebase en /api/*" en `todo.md`.
 */

export interface AppUser {
  uid: string;
  displayName: string;
  photoURL: string | null;
  email: string | null;
}

const firebaseConfig = {
  apiKey: import.meta.env.PUBLIC_FIREBASE_API_KEY,
  authDomain: import.meta.env.PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.PUBLIC_FIREBASE_PROJECT_ID,
  appId: import.meta.env.PUBLIC_FIREBASE_APP_ID,
};

let app: FirebaseApp | null = null;

/** true si las variables `PUBLIC_FIREBASE_*` están configuradas. */
export function isAuthConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
}

function getFirebaseApp(): FirebaseApp {
  if (!app) app = initializeApp(firebaseConfig);
  return app;
}

function toAppUser(user: User): AppUser {
  return {
    uid: user.uid,
    displayName: user.displayName ?? user.email ?? "Fotógrafo",
    photoURL: user.photoURL,
    email: user.email,
  };
}

/** Abre el popup de Google y resuelve con el usuario autenticado. */
export async function signInWithGoogle(): Promise<AppUser> {
  const auth = getAuth(getFirebaseApp());
  await setPersistence(auth, browserLocalPersistence);
  const credential = await signInWithPopup(auth, new GoogleAuthProvider());
  return toAppUser(credential.user);
}

export async function signOutUser(): Promise<void> {
  await signOut(getAuth(getFirebaseApp()));
}

/**
 * Token de ID de la sesión actual, para autenticar peticiones a `/api/*`
 * (header `Authorization: Bearer <token>`). `null` si no hay sesión. El
 * SDK lo renueva solo cuando hace falta —no lo cachees vos.
 */
export async function getIdToken(): Promise<string | null> {
  const auth = getAuth(getFirebaseApp());
  return auth.currentUser ? auth.currentUser.getIdToken() : null;
}

/**
 * Se dispara con el usuario actual (o `null`) apenas Firebase resuelve la
 * sesión persistida, y en cada cambio de sesión después de eso. Devuelve la
 * función para dejar de escuchar.
 */
export function onAuthChange(callback: (user: AppUser | null) => void): () => void {
  const auth = getAuth(getFirebaseApp());
  return onAuthStateChanged(auth, (user) => callback(user ? toAppUser(user) : null));
}

/** Código legible en español para los errores más comunes de `signInWithPopup`. */
export function describeAuthError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? "";
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Cerraste la ventana de Google antes de terminar. Intenta de nuevo.";
    case "auth/popup-blocked":
      return "Tu navegador bloqueó la ventana de Google. Permite ventanas emergentes para este sitio.";
    case "auth/unauthorized-domain":
      return "Este dominio no está autorizado en Firebase todavía. Agrégalo en Authentication → Settings.";
    case "auth/network-request-failed":
      return "No hay conexión con Google. Revisa tu red e intenta de nuevo.";
    default:
      return "No se pudo iniciar sesión con Google. Intenta de nuevo.";
  }
}
