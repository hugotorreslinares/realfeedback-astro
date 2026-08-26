# To-do

Checklist accionable. Deriva de `docs/roadmap.md` (fases del producto), de la sección "Deuda
técnica conocida" del mismo archivo, y de lo que quedó explícitamente pendiente al implementar
Firebase Auth. Actualiza esto —y el roadmap si corresponde— cuando cierres o abras un ítem.

## Ahora — hacer real el cobro del plan pago

Firebase Auth con Google, la verificación de token en `/api/review` y el límite de uso
(3/día, 10 de por vida, Firestore) ya están implementados. Lo que dejó abierto:

- [ ] **Cobro real.** Hoy `#paywall-modal` solo registra interés (`interestedInPremium` en
      Firestore vía `/api/premium-interest`) — no hay forma de pagar todavía. Integrar Stripe
      (u otro procesador): checkout, webhook que marque al `uid` como pago, y que
      `consumeQuota()` en `src/lib/quota.ts` deje pasar a los usuarios pagos sin tope.
- [ ] **Decidir si `/api/enhance` también debería medirse.** Hoy queda afuera del límite a
      propósito (no hace falta sesión para corregir una foto ya revisada) — revisar si eso
      se vuelve un vector de abuso una vez que haya tráfico real.
- [ ] **Cuota por zona horaria del usuario, no UTC.** `dailyDate` en `src/lib/quota.ts` corta
      el día en UTC; para Colombia eso adelanta el reset ~5 horas. Bajo impacto, pero anotado.
- [ ] **Restringir "Authorized domains" en la consola de Firebase** a los dominios reales de
      producción antes de desplegar (hoy solo hace falta para `localhost`).
- [ ] **Decidir si el historial/puntos siguen en `localStorage` o pasan a Firestore.** Con
      cuentas de Google reales, tiene sentido que los puntos de una persona la sigan entre
      dispositivos — hoy `src/lib/storage.ts` sigue siendo local al navegador aunque el `uid`
      ya sea estable, y Firestore ya está en uso (solo para cuota). Ver esquema sugerido en
      `docs/arquitectura.md` §4.
- [ ] **Tests para `normalizeReview()` (`src/lib/gemini.ts`), `src/lib/scoring.ts` y
      `src/lib/quota.ts`.** Sigue siendo lo primero a cubrir: la frontera con una fuente que
      no controlamos, las reglas de puntos/recompensas, y ahora la lógica de cuota (el
      reset diario, el tope de por vida) que si falla puede bloquear a alguien injustamente o
      dejar pasar revisiones gratis de más.

## Próximo — lo que el usuario señaló como simulado

Esto es lo que motivó pasar de un nombre inventado a una cuenta real, y sigue sin resolver:

- [ ] **Notificaciones reales cuando llega una revisión.** Hoy no se avisa a nadie de nada —
      ni push, ni email, ni in-app. Con `uid` real y (eventualmente) email verificado de
      Google, ya hay con qué construirlo. Empezar simple: un email transaccional cuando la
      revisión de IA está lista: es el mismo evento que hoy dispara `addHistoryEntry()` en
      `app.ts`, solo falta engancharle un side effect en el servidor.
- [ ] **Emparejamiento real de colegas** (`docs/arquitectura.md` §4, "Emparejamiento real de
      colegas"): hoy el 100% de los paneles los arma Gemini. Pasar a un panel híbrido —
      humanos primero, IA rellena las plazas vacías— es lo que convierte "colegas" de una
      figura retórica en algo literal. Requiere: cola de revisión, perfiles con reputación
      real, y el emparejamiento por reputación superior a la del autor (ya descrito en
      `docs/roadmap.md` Fase 2).
- [ ] Persistencia en base de datos (Supabase) — condición previa para lo anterior: sin datos
      compartidos entre usuarios no hay a quién emparejar ni a quién notificar.

## Después — cierra Fase 1 (arranque)

- [ ] Subida directa a almacenamiento de objetos con URL firmada (Supabase Storage o S3),
      sacando la imagen del payload base64 del POST. Quita el límite de 7 MB y descarga la
      función serverless.
- [ ] **Campo de versión en `HistoryEntry`.** Si cambia la forma del tipo, las entradas viejas
      se leen mal y no hay migración. El cambio de clave de `localStorage` por nombre →
      `localStorage` por `uid` ya causó un reseteo de historial una vez (documentado en
      `docs/roadmap.md`); un campo de versión evita que se repita en silencio la próxima vez.
- [ ] Fijar versión de los modelos de Gemini y revisar el changelog de Google antes de cada
      release (`GEMINI_TEXT_MODEL` / `GEMINI_IMAGE_MODEL`).
- [ ] La foto corregida no persiste en el historial (se regenera cada vez que se abre el modal,
      duplicando el costo de la llamada a Gemini).

## Fase 2 — comunidad, red de reputación

- [ ] Cola de revisión: el usuario califica fotos ajenas para ganar acceso.
- [ ] Panel híbrido: humanos primero, IA rellena las plazas vacías de las cinco
      (`reviewPhoto()` en `gemini.ts` es el punto de entrada a modificar).
- [ ] `/api/moderate` para filtrar contenido antes de asignar el panel.
- [ ] Perfiles públicos con historial de críticas dadas y recibidas.
- [ ] Reportes y bloqueo de revisores abusivos.
- [ ] Métrica de corte para salir de Fase 1: % de plazas del panel cubiertas por humanos > 60%
      sostenido — instrumentar esto antes de necesitarlo.

## Fase 3 — crecimiento

- [ ] Desafíos semanales temáticos con tabla de posiciones.
- [ ] Tarjeta compartible del veredicto (Instagram, TikTok).
- [ ] Programa de embajadores: cuentas verificadas con reputación inicial alta.
- [ ] Notificaciones push/email más allá del aviso de "revisión lista" (ver "Próximo" arriba).
- [ ] Círculos de maestros como salas cerradas.
