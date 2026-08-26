import type { APIRoute } from "astro";
import { uidFromRequest } from "../../lib/firebase-admin";
import { recordPremiumInterest } from "../../lib/quota";

export const prerender = false;

/**
 * POST, autenticado. Se llama cuando alguien toca "Hazte premium" en el
 * modal de tope alcanzado (`#paywall-modal`). No cobra nada todavía —solo
 * marca `interestedInPremium: true` en `usage/{uid}` de Firestore, para
 * tener una lista real de quién quiere pagar cuando exista un plan. Ver
 * "Cobro real" en `todo.md` para el siguiente paso.
 */
export const POST: APIRoute = async ({ request }) => {
  const uid = await uidFromRequest(request);
  if (!uid) {
    return new Response(JSON.stringify({ error: "Tu sesión no es válida." }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  await recordPremiumInterest(uid);

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
};
