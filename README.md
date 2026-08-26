# RealFeedback

Red de crítica fotográfica por colegas. Subes una foto, un panel de **5 revisores con mejor reputación que la tuya** la califica en encuadre, iluminación y concepto, y cada uno explica el porqué de su nota. Sin likes.

Implementación en **Astro 7 + Tailwind 4**, desplegada en **Vercel**, con Gemini actuando como jurado durante la fase de arranque de la comunidad.

---

## Puesta en marcha

```bash
npm install
cp .env.example .env    # agrega tus credenciales de Firebase; GEMINI_API_KEY es opcional
npm run dev             # http://localhost:4321
```

**La revisión funciona sin `GEMINI_API_KEY`.** Si está vacía, los endpoints devuelven un
*jurado simulado* determinista: la misma imagen produce siempre la misma revisión, así el
historial se mantiene coherente y la demo es navegable de extremo a extremo.

**El ingreso sí necesita Firebase.** Sin las variables `PUBLIC_FIREBASE_*` el modal de
"Entra a la red" queda deshabilitado y avisa que falta configurarlo — ver
[Autenticación](#autenticación) más abajo.

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con recarga en caliente |
| `npm run build` | Compila a `.vercel/output/` |
| `npm run astro -- check` | Verificación de tipos de Astro/TypeScript |

## Variables de entorno

| Variable | Requerida | Valor por defecto | Para qué sirve |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | No | — | Activa el jurado real. Se obtiene en [Google AI Studio](https://aistudio.google.com/apikey). Vacía ⇒ jurado simulado. |
| `GEMINI_TEXT_MODEL` | No | `gemini-2.5-flash` | Modelo que redacta la revisión. |
| `GEMINI_IMAGE_MODEL` | No | `gemini-2.5-flash-image` | Modelo que genera la foto corregida. |
| `PUBLIC_FIREBASE_API_KEY` | Sí, para el ingreso | — | Config de Firebase Auth. Ver [Autenticación](#autenticación). |
| `PUBLIC_FIREBASE_AUTH_DOMAIN` | Sí, para el ingreso | — | Config de Firebase Auth. |
| `PUBLIC_FIREBASE_PROJECT_ID` | Sí, para el ingreso | — | Config de Firebase Auth. |
| `PUBLIC_FIREBASE_APP_ID` | Sí, para el ingreso | — | Config de Firebase Auth. |
| `FIREBASE_ADMIN_PROJECT_ID` | Sí, para el límite de uso | — | Cuenta de servicio. Ver [Límite de uso](#límite-de-uso-y-plan-pago). |
| `FIREBASE_ADMIN_CLIENT_EMAIL` | Sí, para el límite de uso | — | Cuenta de servicio. |
| `FIREBASE_ADMIN_PRIVATE_KEY` | Sí, para el límite de uso | — | Cuenta de servicio — **secreta**, nunca `PUBLIC_*`. |

`GEMINI_API_KEY` **solo existe en el servidor**. El navegador nunca la ve: habla con
`/api/*`, y esas rutas son las únicas que llaman a Google. Este fue el cambio central
respecto del prototipo HTML, donde la key viajaba en el bundle del cliente.

Las variables `PUBLIC_FIREBASE_*` sí viajan al navegador — es el comportamiento esperado en
Firebase, no un descuido: identifican el proyecto, no autorizan nada por sí solas. Lo que
protege la cuenta son los dominios autorizados en la consola de Firebase.

## Autenticación

El ingreso es real: **Firebase Auth con proveedor de Google** (`src/lib/firebase.ts`), no un
nombre escrito a mano guardado en el navegador como en la primera versión del prototipo.

1. Crea un proyecto en la [consola de Firebase](https://console.firebase.google.com).
2. *Compilación → Authentication → Sign-in method* → habilita **Google**.
3. *Configuración del proyecto → General → Tus apps* → agrega una app **Web** → copia
   `apiKey`, `authDomain`, `projectId` y `appId` a tu `.env` (prefijo `PUBLIC_FIREBASE_`).
4. *Authentication → Settings → Authorized domains* → agrega `localhost` (ya viene por
   defecto) y el dominio de producción cuando despliegues.

Puntos, historial y recompensas canjeadas quedan en `localStorage` bajo el `uid` de la
cuenta de Google (`src/lib/storage.ts`) — siguen siendo locales al navegador, no hay base de
datos todavía; eso sigue pendiente en `todo.md`. Lo que cambió es que el `uid` viene
verificado por Google, no tipeado por cualquiera.

**Alcance actual:** `/api/review` ya verifica el token de Firebase del lado del servidor
(cuando `firebase-admin` está configurado, ver abajo). `/api/enhance` todavía no — no hace
falta sesión para corregir una foto ya revisada, y no cuenta contra el límite de uso. Ver
`todo.md`.

## Límite de uso y plan pago

Para que la app sea sostenible, cada usuario tiene **3 revisiones gratis por día, hasta un
tope de 10 de por vida** (ese 10 no se resetea nunca). Al llegar al tope, la interfaz muestra
un aviso con un botón para dejar el interés en un plan pago — todavía no cobra nada
realmente, ver "Cobro real" en `todo.md`.

Esto se aplica **en el servidor**, no confía en el cliente: `/api/review` verifica el token
de Firebase (`Authorization: Bearer <idToken>`) y lleva la cuenta en Firestore
(`src/lib/quota.ts`, colección `usage`). Para activarlo:

1. Consola de Firebase → ⚙️ *Configuración del proyecto* → *Cuentas de servicio* → **Generar
   nueva clave privada** → descarga un JSON.
2. Copia `project_id`, `client_email` y `private_key` del JSON a tu `.env` como
   `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL` y `FIREBASE_ADMIN_PRIVATE_KEY`
   —el `private_key` va en una sola línea, con cada salto de línea real escrito como `\n`.
3. *Compilación → Firestore Database* → **Crear base de datos** (modo producción).

**Sin estas variables la app sigue andando** — las revisiones no se miden ni se bloquean
(`unmetered: true`), el badge de cuota del header queda oculto. Es el mismo principio de
degradación visible que el resto del proyecto: ver `CLAUDE.md`.

## Estructura

```
src/
├─ pages/
│  ├─ index.astro           Página única de la aplicación
│  └─ api/
│     ├─ review.ts          POST · devuelve la revisión de los 5 colegas (verifica token + cuota)
│     ├─ enhance.ts         POST · devuelve la versión corregida de la foto
│     ├─ quota.ts           GET  · estado de cuota del usuario autenticado
│     └─ premium-interest.ts POST · registra interés en el plan pago
├─ components/              Astro puro, sin framework de UI
│  ├─ SiteHeader.astro      Identidad, puntos, cuota y acceso a recompensas
│  ├─ UploadPanel.astro     Zona de carga, vista previa y envío
│  ├─ ReviewPanel.astro     Veredicto, criterios, panel de colegas, sugerencias
│  ├─ HistoryPanel.astro    Envíos anteriores
│  ├─ Dialogs.astro         Ingreso con Google, recompensas, foto corregida, tope de uso, avisos
│  └─ Icon.astro            Íconos SVG en línea
├─ lib/
│  ├─ types.ts              Contratos compartidos cliente ↔ servidor
│  ├─ scoring.ts            Reglas de reputación (umbral, puntos, recompensas, límites de uso)
│  ├─ firebase.ts           Firebase Auth (Google) · solo cliente
│  ├─ firebase-admin.ts     Verificación de token + Firestore · solo servidor
│  ├─ quota.ts              Cuota diaria/de por vida sobre Firestore · solo servidor
│  ├─ gemini.ts             Cliente de Gemini · solo servidor
│  ├─ mock-jury.ts          Jurado simulado determinista
│  ├─ image.ts              Compresión en el navegador con Canvas API
│  └─ storage.ts            Persistencia sobre localStorage, por `uid`
├─ scripts/app.ts           Lógica de cliente: eventos, render, llamadas a la API
├─ layouts/Layout.astro     Documento base, fuentes y metadatos
└─ styles/global.css        Tokens de diseño y utilidades
```

Documentación extendida: [`docs/arquitectura.md`](docs/arquitectura.md) ·
[`docs/api.md`](docs/api.md) · [`docs/roadmap.md`](docs/roadmap.md).

## Cómo funciona una revisión

1. El navegador redimensiona la foto a 1280 px de lado mayor y la recodifica a JPEG con
   Canvas API. Una foto de 4 MB baja a ~150 KB antes de salir del dispositivo.
2. `POST /api/review` valida tipo MIME y tamaño, y llama a Gemini con un *system prompt* que
   define al panel de 5 colegas y exige respuesta en JSON estricto.
3. La respuesta se normaliza contra el contrato de `types.ts`: puntajes recortados a 0–10,
   exactamente 5 jurados, campos faltantes rellenados. Si algo falla —red, cuota, JSON
   inválido— se degrada al jurado simulado en vez de dejar al usuario sin feedback.
4. Si el puntaje general supera 6/10, el envío suma 10 puntos de reputación
   (`lib/scoring.ts`) y queda en el historial.

## Despliegue en Vercel

El proyecto ya trae el adaptador `@astrojs/vercel` configurado. Las páginas se prerenderizan
como estáticas y solo `/api/*` corre como función serverless.

**Desde el panel de Vercel:**

1. *Add New → Project* e importa el repositorio de GitHub.
2. Vercel detecta Astro solo; no hay que tocar los comandos de build.
3. En *Settings → Environment Variables* agrega las `PUBLIC_FIREBASE_*` (necesarias para el
   ingreso) y `GEMINI_API_KEY` (opcional).
4. Agrega el dominio de Vercel a *Authorized domains* en Firebase Authentication → Settings
   —si no, el login falla con `auth/unauthorized-domain`.
5. *Deploy*.

**Desde la terminal:**

```bash
npx vercel        # vista previa
npx vercel --prod # producción
```

## Decisiones de diseño

Brutalismo minimalista y alegre: papel claro, tinta oscura, sombras duras sin desenfoque,
**esquinas rectas en todo el sistema** —ningún elemento lleva radio— y una paleta vibrante
donde cada color tiene un solo trabajo: coral para la acción, verde para el éxito, amarillo
para "iluminación", violeta para "concepto". Space Grotesk para texto, IBM Plex Mono para
todo lo que es dato —puntajes, reputaciones, identificadores— porque en esta aplicación los
números *son* el contenido. Detalle del sistema en [`docs/design.md`](docs/design.md).

El elemento distintivo es el panel de colegas: las cinco críticas llegan numeradas y aparecen
en secuencia, una tras otra, como llegarían los veredictos reales. La numeración se justifica
porque el orden existe, no como decoración.

Cambios respecto del prototipo HTML:

- La API key de Gemini salió del cliente y vive en endpoints del servidor.
- Font Awesome (~100 KB de CSS por CDN) se reemplazó por SVG en línea.
- Tailwind pasó del build de navegador a compilación en tiempo de build.
- Se agregó compresión de imagen antes de subir, arrastrar y soltar, cierre con `Escape`,
  foco visible, `prefers-reduced-motion` y escapado de HTML en todo el contenido del modelo.
- El ingreso con nombre escrito a mano se reemplazó por Firebase Auth con Google; puntos e
  historial pasaron a guardarse por `uid` en vez de por nombre libre.
- Se agregó un límite de uso real (3 revisiones/día, 10 de por vida) verificado en el
  servidor con `firebase-admin` y Firestore, con aviso de plan pago al llegar al tope.
- La dirección visual pasó de esquinas redondeadas a esquinas rectas, con una paleta más
  vibrante y menos "neón sobre negro".

## Licencia

MIT.
