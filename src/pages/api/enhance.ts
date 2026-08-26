import type { APIRoute } from "astro";
import { enhancePhoto } from "../../lib/gemini";

export const prerender = false;

const MAX_BASE64_LENGTH = 7_000_000;
const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "image/avif"];

function bad(message: string, status = 400) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const POST: APIRoute = async ({ request }) => {
  let payload: { mimeType?: string; data?: string; suggestions?: unknown };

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

  const suggestions = Array.isArray(payload.suggestions)
    ? payload.suggestions.slice(0, 5).map((s) => String(s))
    : [];

  const result = await enhancePhoto({ mimeType, data }, suggestions);

  return new Response(JSON.stringify(result), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
};
