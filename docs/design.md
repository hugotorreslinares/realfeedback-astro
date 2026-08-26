# Sistema de diseño

Referencia visual y de interacción de RealFeedback. Todo lo de acá está implementado en
`src/styles/global.css` y en los componentes de `src/components/` — este documento explica el
porqué de las decisiones y cómo extenderlas sin romper la consistencia. Para el contrato de
datos ver `docs/api.md`; para arquitectura, `docs/arquitectura.md`.

## 1. Dirección

**Brutalismo minimalista y alegre.** Fondo claro con retícula milimetrada (el cuaderno de un
fotógrafo), tinta oscura, sombras duras sin desenfoque, **esquinas rectas en todo el
sistema** —ningún elemento lleva radio— y una paleta vibrante donde cada color tiene un solo
trabajo. Nada de glassmorphism, nada de gradientes decorativos, nada de sombras suaves ni de
esquinas redondeadas: cada elemento pesa lo que su borde de 3px dice que pesa, y termina en un
corte limpio, no en una curva.

La tipografía de datos (IBM Plex Mono) carga todo lo que es número o identificador —puntajes,
reputaciones, fechas— porque en esta aplicación **los números son el contenido**: no hay likes,
hay un panel de colegas explicando una nota con palabras.

## 2. Tokens

Definidos en `@theme` dentro de `src/styles/global.css`. No dupliques estos valores en
componentes — usa las clases utilitarias o las variables.

### Color

| Token | Valor | Uso |
| --- | --- | --- |
| `--color-ink` | `#201d2e` | Texto, bordes, fondo de botón primario |
| `--color-paper` | `#fff7ec` | Fondo de página |
| `--color-card` | `#ffffff` | Fondo de tarjetas y modales (`.panel`) |
| `--color-flare` | `#ff5470` | **Único acento de acción.** CTA primario, encuadre, errores |
| `--color-pulse` | `#1fbf75` | Éxito / recompensa (puntos ganados, badge de puntos) |
| `--color-sun` | `#ffb703` | Criterio "Iluminación" exclusivamente |
| `--color-concept` | `#7c5cff` | Criterio "Concepto" exclusivamente |
| `--color-muted` | `#6f6a7d` | Texto secundario, metadatos |

Regla dura: **`flare` es el único color que dispara una acción.** `sun` y `concept` son
etiquetas de criterio, no botones; `pulse` es siempre positivo (puntos, éxito), nunca una
acción que el usuario deba tomar. Si agregas un cuarto criterio o un nuevo estado, primero
preguntate si de verdad necesita un color propio o si puede reusar `muted`.

Esta paleta reemplazó a una versión anterior más oscura y de un solo acento en rosa neón sobre
casi negro — el cambio fue deliberado, hacia algo más claro y "alegre" sin perder el contraste
que sostiene la legibilidad ni la regla de un-color-un-trabajo.

### Tipografía

- `--font-display` / `--font-body`: **Space Grotesk** — todo el texto de lectura (títulos,
  párrafos, botones).
- `--font-data`: **IBM Plex Mono** — cualquier cosa que sea dato: puntajes (`.data`), la clase
  `.eyebrow` (etiquetas superiores en mayúsculas), reputaciones, fechas del historial,
  identificadores de colega (`01`, `02`…). Si estás por mostrar un número o un timestamp, va en
  `.data` o `.eyebrow`, no en el font body.
- Cargadas desde Google Fonts en `Layout.astro` con pesos 400/500/600(/700 en display).

### Geometría y sombra

- **Esquinas rectas, sin excepción.** `src/styles/global.css` fuerza `border-radius: 0
  !important` en `*` dentro de `@layer base` — es la red de seguridad del sistema: cualquier
  clase `rounded-*` que se cuele en un componente nuevo queda anulada ahí. Aun así, no
  escribas clases `rounded-*` en markup nuevo — son ruido muerto que confunde a quien lea el
  código después. Si necesitás una "pastilla" o un círculo (un avatar, un badge), en este
  sistema se resuelven como rectángulo, no como óvalo.
- `border-brut` — borde de 3px en `--color-ink`. Es el borde por defecto de cualquier
  superficie que "exista" en la interfaz (tarjetas, inputs, botones, badges).
- `shadow-hard` / `shadow-hard-lg` / `shadow-hard-sm` — sombras duras sin blur
  (`4px/8px/2px` de offset, sin difuminado). Nunca uses `shadow-*` de Tailwind por defecto
  (con blur) en este proyecto: rompe el lenguaje visual.

## 3. Componentes base (`@layer components` en global.css)

| Clase | Qué es |
| --- | --- |
| `.panel` | Tarjeta base: `bg-card` + `border-brut` + `shadow-hard` |
| `.eyebrow` | Etiqueta superior: mono, mayúsculas, tracking amplio, `text-muted` |
| `.data` | Cualquier número: mono + `tabular-nums` |
| `.btn` | Base de botón: borde duro, sombra dura, y el "aplastamiento" al interactuar |
| `.btn-primary` | Fondo `ink`, hover a `flare` — la acción principal de cada pantalla |
| `.btn-flare` | Fondo `flare` directo — acciones secundarias que igual son "de acento" (canjear, ver corrección, continuar con Google) |
| `.btn-ghost` | Fondo `card` — acciones terciarias (cerrar sesión) |
| `.field` | Input de texto: mismo borde y sombra dura que una tarjeta |

**Interacción de botón** (no es solo hover de color): al pasar el mouse, el botón se desplaza
`2px, 2px` y su sombra baja a `shadow-hard-sm`; al hacer click, se desplaza `4px, 4px` y pierde
la sombra por completo. Es el botón "presionándose" contra el papel — la sombra dura *es* la
elevación, y la interacción tiene que consumirla físicamente. Cualquier botón nuevo debe pasar
por `.btn` para heredar esto; no repliques el efecto a mano.

`.btn:disabled` pierde la sombra y baja opacidad — un botón deshabilitado no proyecta sombra
porque no está "de pie".

## 4. Patrones de layout

- Contenedor único `mx-auto max-w-4xl px-5` — toda la app vive en una sola columna, sin
  sidebar. Es una página, no un dashboard.
- Un solo breakpoint activo: `md`. Mobile-first; en `md` los headers pasan de columna a fila y
  las grillas de 1 a 3 columnas (criterios).
- Separadores de sección: `border-t-[3px] border-ink` para cortes mayores (upload → resultados
  → historial), `border-t-2 border-ink/12` para subdivisiones dentro de una tarjeta (colegas →
  sugerencias → botón de corrección). El grosor de borde comunica la jerarquía del corte.
- Padding de tarjeta escala con importancia: `p-4`/`p-5` tarjetas secundarias, `p-6 md:p-10`
  el `<main>`, `p-8` modales.

## 5. El panel de colegas — elemento distintivo

Es la pieza que diferencia a RealFeedback de un score genérico. Reglas de presentación:

- Los 5 colegas se listan en un `<ol>` (orden semántico, no decorativo — el orden en que
  "llegaron" los veredictos importa) numerados `01`–`05` en `.data` + `text-flare`.
- Cada tarjeta entra con la animación `juror-in` (`src/styles/global.css`): aparece con un
  `translateY(14px) rotate(-0.6deg)` y decanta a su posición final, con
  `animation-delay: index * 90ms` — la sensación de que las críticas llegan una tras otra, no
  todas a la vez. Se respeta `prefers-reduced-motion: reduce` (la animación se anula a 0.001ms
  globalmente, ya cubierto en el CSS base — no lo dupliques por componente).
- Cada colega muestra nombre, especialidad + reputación (en `.data`, `text-muted`), y el
  feedback en prosa corta. Nunca solo un número: el contrato (`ReviewResult.jurors[].feedback`)
  exige texto, y la UI no debería permitir mostrar un colega sin su porqué.

## 6. Modales / diálogos

Los cinco modales (`auth`, `rewards`, `corrected`, `paywall`, `alert` en `Dialogs.astro`)
comparten estructura:

- `role="dialog"` (o `alertdialog` para el aviso) + `aria-modal="true"` + `aria-labelledby`
  apuntando al `<h2>`/`<h3>` del modal.
- Fondo `bg-ink/85 backdrop-blur-sm` a pantalla completa.
- Cierre uniforme vía `data-close="<id-del-modal>"` en cualquier botón — `app.ts` delega un
  solo listener a todos los `[data-close]`. Un modal nuevo solo necesita ese atributo, no
  lógica de cierre propia.
- `Escape` cierra los modales no bloqueantes (rewards, corrected, alert) — ver el listener de
  `keydown` en `app.ts`. El modal de auth es deliberadamente la excepción: no se cierra con
  Escape porque sin sesión de Google no hay identidad.
- El modal de auth (`#auth-modal`) tiene un único control: un botón "Continuar con Google"
  (`#google-login-btn`) con el ícono `google` de `Icon.astro`. Si `PUBLIC_FIREBASE_*` no está
  configurado, el botón queda deshabilitado y aparece el aviso `#auth-unconfigured` en vez de
  fallar en silencio — mismo principio de degradación visible que ya se usa para
  `GEMINI_API_KEY` (ver `CLAUDE.md`).
- El modal de tope (`#paywall-modal`) aparece cuando `/api/review` responde `402` (tope de
  por vida) o `429` (tope diario) — se dispara desde `app.ts` al recibir esos códigos, no por
  interacción directa del usuario. Encabezado con el ícono `lock` sobre fondo `flare` (mismo
  patrón que `alert`), un botón `.btn-flare` ("Avisame cuando haya plan pago" →
  `#premium-interest-btn`, llama a `/api/premium-interest`) y un `.btn-ghost` para cerrar sin
  dejar interés. No bloquea el cierre con `Escape` —a diferencia de `auth`, llegar acá no
  significa que falte identidad, solo que se agotó la cuota.

## 7. Estados y feedback al usuario

- **Carga:** spinner (`border-4 border-flare border-t-transparent animate-spin`) +
  `role="status" aria-live="polite"` + texto que rota cada 1.1s (`LOADING_STEPS` en `app.ts`)
  para comunicar progreso sin barra de progreso real.
- **Vacío:** mensaje en cursiva `text-muted` (ver `history-list` cuando no hay envíos) — nunca
  una sección en blanco sin explicación.
- **Botón deshabilitado ≠ oculto:** `analyze-btn` siempre está visible pero deshabilitado hasta
  que hay imagen; comunica el siguiente paso en vez de esconder la acción. Mismo patrón en
  `google-login-btn` cuando Firebase no está configurado.
- **Origen de la revisión, nunca oculto:** `res-source` le dice al usuario si la crítica vino de
  Gemini o del jurado simulado. No hay "modo demo silencioso" — la interfaz no finge que hay
  colegas reales cuando no los hay.
- **Cuota, visible solo cuando importa:** `#quota-badge` en `SiteHeader.astro` (junto a
  "Puntos") muestra "2/3 hoy · 7/10 en total" y se actualiza tras cada login y cada revisión
  exitosa (`renderQuota()` en `app.ts`). Queda `hidden` cuando el backend responde
  `unmetered: true` —sin `FIREBASE_ADMIN_*` configurado— en vez de mostrar un `0/3` que no es
  real.

## 8. Accesibilidad — lo ya resuelto, no lo repitas mal

- Foco visible global: `outline: 3px solid var(--color-flare)` vía `:focus-visible` en
  `global.css`. No agregues `outline: none` en ningún componente nuevo.
- `prefers-reduced-motion: reduce` anula toda animación y transición a 0.001ms globalmente —
  está en un solo `@media` en `global.css`, no lo re-implementes por componente.
- Todo texto interpolado desde el modelo o el usuario pasa por `escapeHtml()` antes de
  `innerHTML` (ver §"Convenciones de código" en `CLAUDE.md`).
- Íconos SVG llevan `aria-hidden="true"` (son decorativos; el texto adyacente lleva el
  significado) — excepto cuando el ícono *es* el control, en cuyo caso el botón que lo envuelve
  lleva `aria-label`.
- La foto de perfil de Google (`#user-avatar`) lleva `referrerpolicy="no-referrer"` — sin eso,
  algunas URLs de `googleusercontent.com` no cargan por política de referrer del navegador.
- Inputs y campos de texto usan `.field`/estados nativos, no controles custom sin semántica.

## 9. Voz y tono de la copy

Español, en segunda persona, sin adular. La referencia formal es `REVIEW_INSTRUCTION` en
`src/lib/gemini.ts`: cada crítica explica el porqué apoyándose en algo visible en la imagen
concreta, nada de elogios genéricos ni frases de manual, los puntajes tienen que ser
coherentes con el texto (no 9/10 con tres problemas graves descritos). Esta misma vara aplica
a cualquier copy nueva de la interfaz —mensajes de error, estados vacíos, microcopy de
botones—: concreta, sin relleno, sin signos de exclamación de más.

Se usa **"colegas"**, no "pares", para referirse a los revisores — es el término natural en
español de Colombia para el caso de uso; "pares" quedó descartado en toda la copy visible y en
los comentarios de código. Si escribís texto nuevo para la interfaz, usá "colegas".

## 10. Cómo extender sin romper el sistema

- **¿Nuevo criterio de evaluación además de encuadre/iluminación/concepto?** Necesita: color
  propio en `@theme` (siguiendo la regla de §2), ícono en `Icon.astro`, entrada en el arreglo
  `criteria` de `ReviewPanel.astro`, y el campo correspondiente en `types.ts` +
  `normalizeReview()` + `buildMockReview()` + `REVIEW_INSTRUCTION` (ver `CLAUDE.md`).
- **¿Nueva recompensa?** Solo agregar un objeto a `REWARDS` en `src/lib/scoring.ts` — la UI de
  `Dialogs.astro` y la lógica de canje en `app.ts` ya iteran sobre ese arreglo.
- **¿Nuevo ícono?** Path SVG nuevo en `Icon.astro`. Los íconos de línea comparten
  `viewBox="0 0 24 24"`, `stroke-width="1.9"`, trazo en `currentColor` con `fill="none"` —
  la única excepción es `google`, que usa `fill="currentColor" stroke="none"` por path porque
  reproduce una silueta rellena, no un trazo. No mezcles ambos estilos sin una razón como esa.
- **¿Nuevo modal?** Reusar la estructura de §6 y el atributo `data-close`; no escribir un
  listener de cierre a medida.
- **¿Texto nuevo?** Nunca "rounded-*" en las clases (la red de seguridad de §2 lo anula, pero
  no lo escribas) y nunca "par"/"pares" para hablar de los revisores — "colega"/"colegas".
