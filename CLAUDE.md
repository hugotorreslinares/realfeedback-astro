# CLAUDE.md

Guía para agentes de Claude Code (y para cualquier colaborador) trabajando en **RealFeedback**.
Si algo aquí contradice el código, el código manda — actualiza este archivo en el mismo commit.

## Qué es esto

Red de crítica fotográfica por colegas. El usuario inicia sesión con Google, sube una foto, un
panel de **5 revisores** (hoy simulados por IA, mañana colegas reales) la califica en encuadre
/ iluminación / concepto y explica el porqué de cada nota. Astro 7 + Tailwind 4, desplegado en
Vercel, Gemini como jurado durante la fase de arranque de la comunidad, Firebase Auth con
Google para el ingreso.

Documentación de referencia — léela antes de tocar algo no trivial:

- [`docs/arquitectura.md`](docs/arquitectura.md) — qué está implementado vs. pendiente, flujo de una revisión, puntos de extensión.
- [`docs/api.md`](docs/api.md) — contrato exacto de `/api/review` y `/api/enhance`.
- [`docs/design.md`](docs/design.md) — sistema de diseño: tokens, componentes, tono de la copy.
- [`docs/roadmap.md`](docs/roadmap.md) — fases del producto y deuda técnica conocida.
- [`todo.md`](todo.md) — checklist accionable derivado del roadmap, priorizado.

## Stack y comandos

- Astro 7 (`output: "static"`, adapter `@astrojs/vercel`), Tailwind 4 vía plugin de Vite,
  TypeScript en modo `astro/tsconfigs/strict`. Node `>=22.12.0`. Sin framework de UI: Astro
  puro en el servidor + un único script de cliente (`src/scripts/app.ts`) con DOM nativo.
  Firebase JS SDK (`firebase/app`, `firebase/auth`) para el ingreso; Firebase Admin SDK
  (`firebase-admin`) en `src/lib/firebase-admin.ts` para verificar el token y hablar con
  Firestore desde el servidor.
- `npm run dev` — servidor local, `http://localhost:4321`.
- `npm run build` — compila a `.vercel/output/`.
- `npm run astro -- check` — verificación de tipos. Córrela antes de dar por terminado cualquier
  cambio en `src/lib/*.ts` o en los endpoints.
- **No hay suite de tests.** Es la deuda técnica #1 (ver `docs/roadmap.md`). Antes de tocar
  `normalizeReview()` o `src/lib/scoring.ts`, verifica a mano con `npm run dev` casos límite:
  JSON malformado del modelo, puntajes fuera de 0–10, menos de 5 colegas.

## Reglas que no se rompen

**`src/lib/types.ts` es el contrato único cliente↔servidor.** Si cambias `ReviewResult`,
`Juror`, `CriterionScore` o `EnhanceResult`, actualiza en el mismo cambio: `normalizeReview()`
y el prompt `REVIEW_INSTRUCTION` en `src/lib/gemini.ts`, `buildMockReview()` en
`src/lib/mock-jury.ts`, el render en `src/scripts/app.ts`, y `docs/api.md`. Los cuatro se
desincronizan en silencio si tocas solo uno.

**Las reglas de negocio viven en `src/lib/scoring.ts` y en ningún otro lado.**
`PANEL_SIZE` (5), `REWARD_THRESHOLD` (6), `REWARD_POINTS` (10), `MAX_UPLOAD_BYTES`,
`MAX_IMAGE_EDGE`, `DAILY_REVIEW_LIMIT` (3), `LIFETIME_REVIEW_LIMIT` (10, tope de por vida que
nunca se resetea). No hardcodees estos números en componentes, endpoints ni en el script de
cliente — impórtalos.

**Ningún envío se queda sin feedback.** Es el compromiso central del producto (está en el
README y en `docs/arquitectura.md`). Cualquier fallo al llamar a Gemini —red, cuota, JSON
inválido, respuesta sin colegas— degrada silenciosamente al jurado simulado
(`buildMockReview()`), nunca a un error visible para el usuario. El mismo principio se aplicó
a Firebase: si `PUBLIC_FIREBASE_*` no está configurado, el modal de ingreso lo dice
explícitamente (`#auth-unconfigured`) en vez de romperse en silencio. Si agregas una nueva
integración externa, replica este patrón de degradación visible.

**`GEMINI_API_KEY` no sale del servidor; las `PUBLIC_FIREBASE_*` sí, y está bien.**
`GEMINI_API_KEY` se lee en `src/lib/gemini.ts` vía `import.meta.env.GEMINI_API_KEY ??
process.env.GEMINI_API_KEY` y nunca se pasa al cliente, no se loguea, no se devuelve en una
respuesta de API. Fue el cambio central respecto del prototipo HTML original (la key vivía en
el bundle del cliente). La config de Firebase (`src/lib/firebase.ts`) es distinta por
naturaleza: identifica el proyecto, no autoriza nada por sí sola, así que viaja al navegador a
propósito con el prefijo `PUBLIC_` de Astro. Lo que protege la cuenta son los dominios
autorizados en la consola de Firebase, no esa config. No confundas los dos modelos de secreto.
`FIREBASE_ADMIN_*` (`src/lib/firebase-admin.ts`) es un tercer modelo: es la cuenta de
servicio, **secreta como `GEMINI_API_KEY`**, nunca `PUBLIC_*` — con ella cualquiera podría
verificar tokens y leer/escribir Firestore como admin.

**El límite de uso (3/día, 10 de por vida) se aplica en el servidor, no confía en el
cliente.** `src/lib/quota.ts` lleva la cuenta en Firestore (`usage/{uid}`) y `/api/review`
la consulta con una transacción (`consumeQuota`) antes de llamar a Gemini — el badge de cuota
en la UI (`app.ts`, `renderQuota()`) es solo para mostrarle el número al usuario, nunca la
fuente de verdad. Igual que el resto de las integraciones externas, esto degrada visible: sin
`FIREBASE_ADMIN_*` configurado, `isAdminConfigured()` es `false` y todo sigue funcionando sin
medir a nadie (`unmetered: true`), en vez de romper `/api/review`.

**`src/lib/storage.ts` es la única interfaz permitida a `localStorage`, y todo va scoped por
`uid`.** Puntos, recompensas canjeadas e historial reciben el `uid` de Firebase Auth como
primer argumento (`getPoints(uid)`, `addHistoryEntry(uid, entry)`, etc.) — nada en el proyecto
debe llamar a `localStorage` directamente ni guardar estos datos sin scoping por usuario. Es el
punto de extensión documentado para migrar a Supabase (esquema sugerido en
`docs/arquitectura.md` §4, ya actualizado para `uid` de tipo `text`).

**`src/lib/firebase.ts` es la única interfaz permitida a Firebase Auth.** No llames a
`getAuth`/`signInWithPopup`/etc. desde otro archivo — usa `signInWithGoogle()`,
`signOutUser()`, `onAuthChange()`, `isAuthConfigured()`, `describeAuthError()`. Si necesitas un
nuevo proveedor de login (email, GitHub…), agrégalo ahí, no en `app.ts`.

**Los endpoints `/api/*` siguen todos el mismo patrón** (ver `review.ts` y `enhance.ts`):
`export const prerender = false;`, valida `mimeType` contra la lista permitida y el tamaño de
base64 antes de llamar a nada, responde con `Cache-Control: no-store`, y nunca deja pasar una
excepción sin capturar. Replica el patrón en endpoints nuevos.

**Advertencia de alcance:** `/api/review` verifica el token de Firebase (`uidFromRequest()` en
`firebase-admin.ts`) cuando `FIREBASE_ADMIN_*` está configurado — si no, sigue sin verificar
nada. `/api/enhance` todavía NO verifica token ni consume cuota, a propósito: no hace falta
sesión para corregir una foto ya revisada. No asumas que `request` viene de un usuario
autenticado dentro de `enhance.ts`.

## Convenciones de código

- Español en toda copy visible al usuario y en comentarios de código. Usa `REVIEW_INSTRUCTION`
  en `gemini.ts` como referencia de tono: directo, sin adular, sin frases de manual. Los
  revisores se llaman **"colegas"**, nunca "pares" — ver `docs/design.md` §9.
- JSDoc corto arriba de módulos y funciones no triviales explicando el **porqué**, no el qué
  (mirar cualquier archivo en `src/lib/` como ejemplo).
- En `src/scripts/app.ts`: `$(id)` en vez de `document.getElementById`, `show(el, visible)`
  para togglear visibilidad, y **`escapeHtml()` es obligatorio** antes de interpolar en
  `innerHTML` cualquier texto que venga del modelo o del usuario (colegas, sugerencias, nombre
  de Google). No hay framework que lo haga por vos.
- Sin librerías de íconos externas — se removió Font Awesome a propósito (~100 KB de CSS por
  CDN). Íconos nuevos van como paths SVG en `src/components/Icon.astro`.
- **Esquinas rectas, siempre.** `global.css` fuerza `border-radius: 0 !important` en todo
  elemento como red de seguridad, pero no escribas clases `rounded-*` en markup nuevo — quedan
  como ruido muerto. Ver `docs/design.md` §2 y §10 antes de tocar clases de Tailwind o
  `src/styles/global.css`: hay un sistema de tokens (colores, sombras duras) que no debería
  romperse componente por componente.

## Al agregar una función

1. Revisa `docs/roadmap.md` para ver en qué fase encaja (Fase 1 arranque, Fase 2 comunidad,
   Fase 3 crecimiento).
2. Si toca el contrato de datos, sigue la cadena del párrafo "Reglas que no se rompen" de
   arriba.
3. Actualiza `docs/roadmap.md` y `todo.md` si la función cierra o abre un pendiente.
4. No commitees `.env` ni ninguna clave real — ni `GEMINI_API_KEY` ni las tres variables
   `FIREBASE_ADMIN_*` (cuenta de servicio).
