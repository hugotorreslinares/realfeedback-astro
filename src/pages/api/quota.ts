import type { APIRoute } from "astro";
import { uidFromRequest } from "../../lib/firebase-admin";
import { getQuota } from "../../lib/quota";

export const prerender = false;

/**
 * GET, autenticado con `Authorization: Bearer <idToken>`. Solo lectura: no
 * consume cuota. El cliente la llama al iniciar sesión y después de cada
 * revisión exitosa, para mostrar "2/3 hoy · 7/10 en total" sin adivinar.
 */
export const GET: APIRoute = async ({ request }) => {
  const uid = await uidFromRequest(request);
  if (!uid) {
    return new Response(JSON.stringify({ error: "Tu sesión no es válida." }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const quota = await getQuota(uid);

  return new Response(JSON.stringify(quota), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
};
