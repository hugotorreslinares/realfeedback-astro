# Roadmap

La propuesta define tres fases implícitas. Esta es la lectura técnica de cada una.

## Fase 1 — Arranque · **estado actual**

La comunidad todavía no existe, así que la IA cubre el 100% de los paneles. El objetivo es
que nadie suba una foto y se quede sin respuesta.

- [x] Panel de 5 colegas con puntajes desglosados y crítica argumentada
- [x] Reputación: +10 puntos al superar 6/10
- [x] Tienda de recompensas con 3 beneficios
- [x] Historial de envíos
- [x] Versión corregida de la foto
- [x] API key protegida en el servidor
- [x] Degradación a jurado simulado ante cualquier fallo
- [x] Autenticación real — Firebase Auth con Google (`src/lib/firebase.ts`)
- [x] Verificar el ID token de Firebase en `/api/review` (`src/lib/firebase-admin.ts`) — `/api/enhance` queda sin verificar a propósito
- [x] Límite de uso real: 3 revisiones/día, 10 de por vida, server-side vía Firestore (`src/lib/quota.ts`), con aviso de plan pago al llegar al tope
- [ ] Persistencia en base de datos (puntos e historial — Firestore hoy solo guarda cuota)
- [ ] Subida directa a almacenamiento de objetos con URL firmada
- [ ] Cobro real del plan pago (hoy el paywall solo registra interés, ver `todo.md`)

## Fase 2 — Comunidad · red de reputación

La IA baja de jurado principal a moderadora. Aquí entra el mecanismo de retención descrito
en la propuesta: para desbloquear beneficios hay que revisar el trabajo de otros.

- [ ] Cola de revisión: el usuario califica fotos ajenas para ganar acceso
- [ ] Emparejamiento por reputación — solo revisan colegas con puntaje superior al del autor
- [ ] Panel híbrido: humanos primero, IA rellena las plazas vacías de las cinco
- [ ] `/api/moderate` para filtrar contenido antes de asignar el panel
- [ ] Perfiles públicos con historial de críticas dadas y recibidas
- [ ] Reportes y bloqueo de revisores abusivos

Métrica de corte para pasar de fase: **porcentaje de plazas del panel cubiertas por humanos**.
Cuando supere el 60% de forma sostenida, la IA deja de ser el jurado por defecto.

## Fase 3 — Crecimiento

- [ ] Desafíos semanales temáticos con tabla de posiciones
- [ ] Tarjeta compartible del veredicto, para Instagram y TikTok
- [ ] Programa de embajadores: cuentas verificadas con reputación inicial alta
- [ ] Notificaciones cuando llega una revisión
- [ ] Círculos de maestros como salas cerradas

## Deuda técnica conocida

- **Sin pruebas automatizadas.** Lo primero a cubrir: `normalizeReview()` en `gemini.ts`
  —es la frontera con una fuente que no controlamos— y las reglas de `scoring.ts`.
- **`localStorage` sin migración de esquema.** Si cambia la forma de `HistoryEntry`, las
  entradas viejas se leen mal. Falta un campo de versión.
- **Sin límite de peticiones.** `/api/review` no tiene rate limiting; en producción con key
  real es un vector de gasto.
- **Los nombres de modelo de Gemini se deprecian.** Están en variables de entorno
  precisamente por eso, pero conviene fijar versiones y revisar el changelog de Google. Ya
  pasó una vez: `gemini-2.5-flash` dejó de estar disponible para cuentas nuevas y el default
  de `GEMINI_TEXT_MODEL` pasó a `gemini-3.6-flash`. El síntoma es engañoso —con la key bien
  puesta, `/api/review` sigue respondiendo `"source":"mock"` sin ningún error visible, porque
  `reviewPhoto()` degrada en silencio ante cualquier fallo de Gemini (ver §2 de
  `docs/arquitectura.md`). Para diagnosticarlo, probar la key contra
  `models/<nombre>:generateContent` directo con `curl` antes de sospechar de otra cosa.
- **La foto corregida no se guarda en el historial.** Se regenera cada vez que se abre el
  modal, lo que duplica el costo.
- **`/api/enhance` no verifica quién llama.** `/api/review` ya comprueba el token (ver arriba);
  `/api/enhance` sigue sin hacerlo a propósito, porque no consume cuota. Si algún día se
  vuelve un vector de abuso, meterlo bajo el mismo gate es la primera opción.
- **El paywall no cobra de verdad.** Al llegar al tope de 10, la interfaz solo registra
  interés (`interestedInPremium` en Firestore) — falta integrar un cobro real (Stripe u otro).
- **La cuota se resetea por UTC, no por la zona horaria del usuario.** El "día" en
  `dailyCount`/`dailyDate` (`src/lib/quota.ts`) corta a medianoche UTC, así que alguien en
  Colombia (UTC-5) recupera su cupo diario 5 horas antes de su propia medianoche. Aceptable
  por ahora, pero conviene documentarlo si genera confusión.
- **El historial de antes de Firebase Auth queda huérfano.** Los envíos guardados bajo el
  nombre escrito a mano (versión anterior) no se migran a las cuentas de Google —las claves
  de `localStorage` cambiaron de `realfeedback:history:<nombre>` a
  `realfeedback:history:<uid>`. Es un reseteo esperado, una sola vez, no un bug.
