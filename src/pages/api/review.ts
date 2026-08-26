import type { APIRoute } from "astro";
import { reviewPhoto } from "../../lib/gemini";
import { isAdminConfigured, uidFromRequest } from "../../lib/firebase-admin";
import { consumeQuota } from "../../lib/quota";
import type { ImagePayload, QuotaStatus } from "../../lib/types";

export const prerender = false;

/** Límite del payload base64 aceptado por el endpoint (~7 MB de texto). */
const MAX_BASE64_LENGTH = 7_000_000;

const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "image/avif"];

function bad(message: string, status = 400, quota?: QuotaStatus) {
  return new Response(JSON.stringify(quota ? { error: message, quota } : { error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const POST: APIRoute = async ({ request }) => {
  let payload: Partial<ImagePayload>;

  try {
    payload = await request.json();
  } catch {
    return bad("El cuerpo de la petición no es JSON válido.");
  }

  const { mimeType, data } = payload;

  if (typeof data !== "string" || data.length === 0) {
    return bad("Falta la imagen en base64.");
  }
  if (data.length > MAX_BASE64_LENGTH) {
    return bad("La imagen supera el tamaño máximo permitido.", 413);
  }
  if (typeof mimeType !== "string" || !ALLOWED_MIME.includes(mimeType)) {
    return bad("Formato no soportado. Usa JPG, PNG, WebP o AVIF.", 415);
  }

  // Cuota gratuita: se consume ANTES de llamar a Gemini para no gastar la
  // llamada al modelo en un envío que se va a rechazar. Si Firebase Admin
  // no está configurado (`isAdminConfigured()` en falso), no hay forma
  // confiable de saber quién llama, así que se salta —igual que Gemini
  // degrada al jurado simulado, esto degrada a "sin límite" en vez de
  // romper la demo. Ver `docs/arquitectura.md` §4 y `CLAUDE.md`.
  if (isAdminConfigured()) {
    const uid = await uidFromRequest(request);
    if (!uid) {
      return bad("Tu sesión no es válida. Volvé a iniciar sesión con Google.", 401);
    }

    const quota = await consumeQuota(uid);
    if (quota.blocked === "lifetime") {
      return bad(
        "Llegaste al límite gratuito de revisiones. Pasate a un plan pago para seguir subiendo fotos.",
        402,
        quota,
      );
    }
    if (quota.blocked === "daily") {
      return bad(
        "Llegaste a tu límite de revisiones por hoy. Volvé mañana o pasate a un plan pago.",
        429,
        quota,
      );
    }
  }

  const review = await reviewPhoto({ mimeType, data });

  return new Response(JSON.stringify(review), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
};
