# Arquitectura

Este documento traduce la *Propuesta de Producto y Crecimiento* a lo que existe hoy en el
código, y deja explícito qué queda pendiente para escalar a miles de usuarios.

## 1. Estado actual: qué está implementado

| Capa | Propuesta | En este repositorio |
| --- | --- | --- |
| Frontend | SPA ligera, HTML5 + Tailwind + JS nativo | Astro 7 con islas de JS nativo; Tailwind 4 compilado en build |
| Optimización de imágenes | Compresión local antes de subir | `src/lib/image.ts` · Canvas API, 1280 px de lado mayor, JPEG q0.82 |
| Autenticación | Firebase Auth o Auth0 | Firebase Auth con Google (`src/lib/firebase.ts`) ✅ — `/api/review` verifica el token (`firebase-admin.ts`) ✅, `/api/enhance` no, a propósito |
| Base de datos | Firestore o MongoDB | `localStorage` por `uid` (`src/lib/storage.ts`) para puntos/historial — **pendiente**; Firestore ya en uso solo para cuota (`usage/{uid}` en `src/lib/quota.ts`) ✅ |
| Límite de uso / monetización | — (no en la propuesta original) | 3 revisiones/día, 10 de por vida, verificado server-side (`src/lib/quota.ts`) ✅ — cobro real **pendiente** |
| Almacenamiento de archivos | S3 / GCS + CDN | Data URLs en el cliente — **pendiente** |
| IA como jurado base | Gemini simulando 5 maestros | `src/lib/gemini.ts` + `src/pages/api/review.ts` ✅ |
| Reputación y puntos | +10 al superar 6/10 | `src/lib/scoring.ts` ✅ |
| Tienda de recompensas | Insignias, círculos, presets | `REWARDS` en `scoring.ts` + `Dialogs.astro` ✅ |

Lo marcado como pendiente es deliberado: son las piezas que requieren infraestructura con
costo y estado compartido. La aplicación está construida para que cada una entre por un solo
punto de extensión, no por una reescritura.

## 2. Flujo de una revisión

```
Navegador                        Vercel (serverless)              Google
────────────────────────────────────────────────────────────────────────
1. Canvas API
   redimensiona + JPEG
        │
        │ POST /api/review
        │ { mimeType, data:base64 }
        ▼
                          2. valida MIME y tamaño
                          3. systemInstruction:
                             "panel de 5 colegas"
                                    │
                                    │ generateContent      ┌──────────┐
                                    ├─────────────────────►│ Gemini   │
                                    │◄─────────────────────┤ 2.5 Flash│
                                    │   JSON estricto      └──────────┘
                          4. normaliza contra types.ts
                             (0–10, exactamente 5 jurados)
        │◄──────────────────────────┘
        ▼
5. render + puntos + historial
```

Si el paso 4 falla en cualquier punto —red caída, cuota agotada, JSON malformado, respuesta
sin jurados— el endpoint devuelve el jurado simulado de `mock-jury.ts`. **Ningún envío se
queda sin feedback**, que es el compromiso central del producto.

## 3. Por qué Astro y no un SPA completo

La página es mayormente contenido estático con tres momentos interactivos. Astro
prerenderiza el HTML completo y solo envía el JS de `scripts/app.ts` (~6 KB comprimido).
Un SPA con React enviaría el framework entero para el mismo resultado.

Los endpoints `/api/*` son la razón real para usar un adaptador de servidor: existen para que
la API key no viva en el navegador. En el prototipo HTML original, `const apiKey = "..."`
estaba en el bundle del cliente y era visible para cualquiera que abriera las herramientas de
desarrollo.

## 4. Puntos de extensión

Cada pendiente de la tabla anterior tiene un archivo asignado:

**Verificar la sesión en el servidor — hecho para `/api/review`.** `src/lib/firebase.ts`
autentica en el cliente (`signInWithGoogle`, `onAuthChange`, `getIdToken()`); `app.ts` manda
ese token en `Authorization: Bearer <idToken>` en cada `fetch` a `/api/review`, y
`src/lib/firebase-admin.ts` lo verifica del lado del servidor (`uidFromRequest()`, cuenta de
servicio — clave secreta, `FIREBASE_ADMIN_*`, no `PUBLIC_*`) antes de llamar a
`reviewPhoto()`. Con eso ya se puede atribuir cada revisión a un `uid` real, que es lo que usa
`src/lib/quota.ts` para el límite de uso. **`/api/enhance` queda deliberadamente afuera**: no
hace falta sesión para corregir una foto que ya se revisó, y no consume cuota.

**Límite de uso — hecho.** `src/lib/quota.ts` guarda `usage/{uid}` en Firestore
(`dailyCount`/`dailyDate`, `lifetimeCount`) y `consumeQuota()` lo actualiza en una
transacción antes de cada llamada a Gemini: 3 por día, tope de 10 de por vida que no se
resetea. Al llegar al tope, `/api/review` devuelve `402`/`429` con el `QuotaStatus` en el
cuerpo (ver `docs/api.md`) y la interfaz muestra `#paywall-modal` con un botón que solo
registra interés (`recordPremiumInterest()`, `/api/premium-interest`) — el cobro real
(Stripe u otro) sigue pendiente, ver `todo.md`. Sin `FIREBASE_ADMIN_*` configurado,
`isAdminConfigured()` es `false` y todo el flujo queda `unmetered` — mismo principio de
degradación visible que el resto de las integraciones externas.

**Persistencia real (Supabase).** Firestore ya está en el proyecto pero solo para cuota
(`usage/{uid}`, ver arriba) — puntos e historial siguen en `localStorage`. `src/lib/storage.ts`
expone `getPoints`, `setPoints`,
`getClaimed`, `addClaimed`, `getHistory`, `addHistoryEntry`, todas recibiendo el `uid` de
Firebase como primer argumento. Reemplazar el cuerpo de esas funciones por consultas a
Supabase no toca ningún componente ni el script de cliente. Esquema sugerido —`profiles.id`
sería el `uid` de Firebase, no un `auth.users` de Supabase, salvo que la autenticación
también migre—:

```sql
create table profiles (
  id text primary key,  -- uid de Firebase Auth
  display_name text not null,
  reputation numeric default 0,
  points integer default 0
);

create table submissions (
  id uuid primary key default gen_random_uuid(),
  author_id text references profiles,
  storage_path text not null,
  overall_score numeric,
  created_at timestamptz default now()
);

create table reviews (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid references submissions,
  reviewer_id text references profiles,   -- null = jurado de IA
  framing_score numeric, lighting_score numeric, concept_score numeric,
  feedback text not null,
  created_at timestamptz default now()
);
```

**Almacenamiento de imágenes.** Hoy la foto comprimida viaja como base64 en el cuerpo del
POST. Con Supabase Storage o S3: el cliente pide una URL firmada, sube directo al bucket y
`/api/review` recibe solo la ruta. Quita el límite de 7 MB de payload y descarga la función
serverless.

**Emparejamiento real de colegas.** `reviewPhoto()` en `gemini.ts` es el punto donde hoy se
invoca a la IA. La transición descrita en la propuesta —de IA como jurado a IA como
moderadora— consiste en anteponer una consulta que busque revisores humanos con reputación
superior a la del autor, y llamar a Gemini solo por las plazas que queden vacías del panel de
cinco.

**Moderación.** Un tercer endpoint `/api/moderate` que clasifique la imagen antes de
asignarla al panel, para el rol de curador moderador de la fase 2.

## 5. Costos y límites a tener en cuenta

- El payload base64 tiene tope de 7 MB en los endpoints; con la compresión del cliente, una
  foto típica queda en 100–200 KB.
- Las funciones de Vercel en plan Hobby cortan a los 10 s. La generación de imagen corregida
  puede acercarse a ese límite: si se vuelve frecuente, conviene moverla a una cola o subir
  el plan.
- Los reintentos con retroceso exponencial están en `callGemini()`, con tope de 3 intentos
  para no agotar el tiempo de la función.
