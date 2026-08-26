# Referencia de la API

Cuatro endpoints. Corren como funciones serverless (`export const prerender = false`); el
resto del sitio es estático.

---

## `POST /api/review`

Devuelve la revisión completa del panel de 5 colegas. Si `firebase-admin` está configurado
(`FIREBASE_ADMIN_*` en `.env`), este endpoint también **verifica el token de Firebase y
consume cuota** — ver "Límite de uso" abajo. Si no está configurado, el endpoint funciona
igual pero sin medir ni bloquear a nadie (`unmetered`).

**Cabecera** (solo si `firebase-admin` está configurado)

```
Authorization: Bearer <idToken de Firebase>
```

**Cuerpo**

```json
{
  "mimeType": "image/jpeg",
  "data": "<base64 sin el prefijo data:>"
}
```

`mimeType` debe ser `image/jpeg`, `image/png`, `image/webp` o `image/avif`.
`data` no puede superar 7.000.000 de caracteres.

**Respuesta `200`**

```json
{
  "overallScore": 7.3,
  "framing":  { "score": 8, "description": "…" },
  "lighting": { "score": 6, "description": "…" },
  "concept":  { "score": 8, "description": "…" },
  "jurors": [
    {
      "name": "Elena Vargas",
      "specialty": "Retrato natural",
      "reputation": 9.4,
      "feedback": "…"
    }
  ],
  "suggestions": ["…", "…", "…"],
  "source": "gemini"
}
```

`jurors` siempre trae 5 elementos. `source` vale `"gemini"` cuando la revisión salió del
modelo y `"mock"` cuando salió del jurado simulado —porque no hay API key configurada o
porque la llamada falló—. La interfaz muestra esa diferencia al usuario en lugar de
ocultarla.

**Errores**

| Código | Cuándo |
| --- | --- |
| `400` | Cuerpo no es JSON válido, o falta `data` |
| `401` | `firebase-admin` está configurado y falta o es inválido el `Authorization: Bearer <idToken>` |
| `402` | Se alcanzó el tope de por vida (`LIFETIME_REVIEW_LIMIT`, hoy 10) |
| `413` | La imagen supera el tamaño máximo |
| `415` | `mimeType` no soportado |
| `429` | Se alcanzó el tope diario (`DAILY_REVIEW_LIMIT`, hoy 3) |

Las respuestas `402` y `429` traen además el `QuotaStatus` actual en el cuerpo, junto a
`error`:

```json
{
  "error": "Llegaste al límite gratuito de revisiones. Pasate a un plan pago para seguir subiendo fotos.",
  "quota": {
    "dailyUsed": 3, "dailyLimit": 3,
    "lifetimeUsed": 10, "lifetimeLimit": 10,
    "blocked": "lifetime", "unmetered": false
  }
}
```

## Límite de uso (cuota)

Con `firebase-admin` configurado, cada revisión exitosa consume cuota en Firestore
(colección `usage`, documento por `uid`): **3 por día, hasta un tope de 10 de por vida** —el
tope de 10 no se resetea nunca; agotado, la única salida es un plan pago (todavía no
implementado, ver `todo.md`). El día se corta en UTC. La lógica vive en `src/lib/quota.ts`;
los números en `DAILY_REVIEW_LIMIT`/`LIFETIME_REVIEW_LIMIT` de `src/lib/scoring.ts`.

## `GET /api/quota`

Devuelve el `QuotaStatus` del usuario autenticado, sin consumir cuota. Requiere el mismo
header `Authorization: Bearer <idToken>`. `401` si el token falta o es inválido.

**Respuesta `200`**

```json
{
  "dailyUsed": 1, "dailyLimit": 3,
  "lifetimeUsed": 4, "lifetimeLimit": 10,
  "blocked": null, "unmetered": false
}
```

`unmetered: true` cuando `firebase-admin` no está configurado — el cliente lo usa para
ocultar el badge de cuota en vez de mostrar un `0/3` engañoso.

## `POST /api/premium-interest`

Se llama cuando alguien toca "Avisame cuando haya plan pago" en el modal de tope alcanzado
(`#paywall-modal`). No cobra nada —marca `interestedInPremium: true` en `usage/{uid}` de
Firestore, para tener una lista real de interesados cuando exista un plan de pago real. Ver
"Cobro real" en `todo.md`. Requiere `Authorization: Bearer <idToken>`; `401` si falta.

**Respuesta `200`**: `{ "ok": true }`

---

## `POST /api/enhance`

Devuelve una versión corregida de la foto aplicando las sugerencias del panel.

**Cuerpo**

```json
{
  "mimeType": "image/jpeg",
  "data": "<base64>",
  "suggestions": ["Reencuadra dejando aire…", "Rellena las sombras…"]
}
```

Se toman como máximo 5 sugerencias.

**Respuesta `200`**

```json
{
  "image": "data:image/png;base64,…",
  "note": "Correcciones aplicadas: …",
  "source": "gemini"
}
```

`image` es `null` cuando no hay modelo de imagen disponible o el modelo no devolvió una.
En ese caso la interfaz muestra `note` —las correcciones en texto— sin marco de imagen, en
lugar de fallar.

Mismos códigos de error `400`/`413`/`415` que `/api/review`. **A diferencia de `/api/review`,
este endpoint no verifica token ni consume cuota** —no hace falta iniciar sesión para
corregir una foto ya revisada, y no cuenta contra el límite de 3/10. Es una asimetría
deliberada por ahora; si se vuelve un vector de abuso, meterlo bajo el mismo gate es la
primera opción (ver `todo.md`).

---

## Notas de implementación

- La API key nunca sale del servidor. Se lee de `import.meta.env.GEMINI_API_KEY` o
  `process.env.GEMINI_API_KEY` en `src/lib/gemini.ts`.
- `callGemini()` reintenta hasta 3 veces con retroceso exponencial (700 ms → 1400 ms) ante
  `429` y errores `5xx`.
- Toda respuesta del modelo pasa por `normalizeReview()` antes de salir: los puntajes se
  recortan a 0–10, los jurados se truncan a 5 y los campos ausentes se rellenan. El cliente
  puede confiar en el contrato de `src/lib/types.ts`.
- Ambas rutas responden con `Cache-Control: no-store`.
