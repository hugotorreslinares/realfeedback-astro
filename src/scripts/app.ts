import type { EnhanceResult, HistoryEntry, QuotaStatus, ReviewResult } from "../lib/types";
import { MAX_UPLOAD_BYTES, REWARDS, pointsFor } from "../lib/scoring";
import { formatBytes, prepareImage, type PreparedImage } from "../lib/image";
import {
  addClaimed,
  addHistoryEntry,
  getClaimed,
  getHistory,
  getPoints,
  setPoints,
} from "../lib/storage";
import {
  type AppUser,
  describeAuthError,
  getIdToken,
  isAuthConfigured,
  onAuthChange,
  signInWithGoogle,
  signOutUser,
} from "../lib/firebase";

/* ---------------------------------------------------------------- helpers */

const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T | null;

function show(el: Element | null, visible: boolean, display = "flex") {
  if (!el) return;
  el.classList.toggle("hidden", !visible);
  if (visible && display) (el as HTMLElement).style.display = display;
  else (el as HTMLElement).style.removeProperty("display");
}

function escapeHtml(value: string): string {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

function alertUser(message: string) {
  const modal = $("alert-modal");
  const target = $("alert-message");
  if (target) target.textContent = message;
  show(modal, true);
}

/* ------------------------------------------------------------------ state */

interface AppState {
  user: AppUser | null;
  points: number;
  quota: QuotaStatus | null;
  image: PreparedImage | null;
  review: ReviewResult | null;
  correctedSrc: string | null;
}

const state: AppState = {
  user: null,
  points: 0,
  quota: null,
  image: null,
  review: null,
  correctedSrc: null,
};

/* -------------------------------------------------------------- rendering */

function renderIdentity() {
  const nameEl = $("display-user");
  const avatarEl = $("user-avatar") as HTMLImageElement | null;
  const pointsEl = $("user-points");

  if (nameEl) nameEl.textContent = state.user?.displayName ?? "—";
  if (pointsEl) pointsEl.textContent = String(state.points);

  if (avatarEl) {
    if (state.user?.photoURL) {
      avatarEl.src = state.user.photoURL;
      avatarEl.classList.remove("hidden");
    } else {
      avatarEl.removeAttribute("src");
      avatarEl.classList.add("hidden");
    }
  }

  for (const reward of REWARDS) {
    const button = document.querySelector<HTMLButtonElement>(`[data-reward-id="${reward.id}"]`);
    if (!button) continue;
    const claimed = state.user ? getClaimed(state.user.uid).includes(reward.id) : false;
    button.disabled = claimed || state.points < reward.cost;
    button.textContent = claimed ? "Canjeado" : "Canjear";
  }
}

/** true si el usuario ya no puede pedir más revisiones (por hoy o para siempre). */
function isBlocked(): boolean {
  return state.quota?.blocked != null;
}

function renderQuota() {
  const badge = $("quota-badge");
  const text = $("quota-text");

  if (!state.quota || state.quota.unmetered) {
    show(badge, false);
    return;
  }

  show(badge, true, "block");
  if (text) {
    text.textContent = `${state.quota.dailyUsed}/${state.quota.dailyLimit} hoy · ${state.quota.lifetimeUsed}/${state.quota.lifetimeLimit} en total`;
  }
}

/** Trae el estado de cuota del servidor. Solo lectura: no gasta cuota. */
async function fetchQuota() {
  if (!state.user) return;

  try {
    const token = await getIdToken();
    if (!token) return;

    const response = await fetch("/api/quota", { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) return;

    state.quota = await response.json();
    renderQuota();
  } catch {
    // La cuota es informativa: si falla la lectura, la app sigue funcionando
    // y el propio POST /api/review vuelve a chequear el límite igual.
  }
}

function renderReview(review: ReviewResult, options: { isNew: boolean }) {
  state.review = review;

  const setText = (id: string, value: string) => {
    const el = $(id);
    if (el) el.textContent = value;
  };

  setText("score-val", String(review.overallScore));
  setText("score-framing", `${review.framing.score}/10`);
  setText("desc-framing", review.framing.description);
  setText("score-lighting", `${review.lighting.score}/10`);
  setText("desc-lighting", review.lighting.description);
  setText("score-concept", `${review.concept.score}/10`);
  setText("desc-concept", review.concept.description);
  setText(
    "res-source",
    review.source === "gemini"
      ? "Panel asistido por IA · fase de arranque de la comunidad"
      : "Panel simulado · configura GEMINI_API_KEY para revisiones reales",
  );

  const jurors = $("jurors-list");
  if (jurors) {
    jurors.innerHTML = review.jurors
      .map(
        (juror, index) => `
        <li class="juror-card border-2 border-ink bg-paper/70 p-4" style="animation-delay:${index * 90}ms">
          <div class="flex items-baseline justify-between gap-3">
            <h5 class="text-sm font-semibold">
              <span class="data text-flare mr-2">0${index + 1}</span>${escapeHtml(juror.name)}
            </h5>
            <span class="data text-muted text-[0.65rem] whitespace-nowrap">${escapeHtml(juror.specialty)} · ${juror.reputation}</span>
          </div>
          <p class="text-muted mt-2 text-xs leading-relaxed">${escapeHtml(juror.feedback)}</p>
        </li>`,
      )
      .join("");
  }

  const suggestions = $("suggestions-list");
  if (suggestions) {
    suggestions.innerHTML = review.suggestions
      .map(
        (text) =>
          `<li class="flex gap-2"><span class="text-flare font-bold">→</span><span>${escapeHtml(text)}</span></li>`,
      )
      .join("");
  }

  const banner = $("points-banner");
  const earned = options.isNew ? pointsFor(review.overallScore) : 0;
  if (earned > 0 && state.user) {
    state.points += earned;
    setPoints(state.user.uid, state.points);
    renderIdentity();
  }
  show(banner, earned > 0);

  const section = $("results-section");
  show(section, true, "block");
  section?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderHistory() {
  const list = $("history-list");
  if (!list || !state.user) return;

  const uid = state.user.uid;
  const history = getHistory(uid);
  if (history.length === 0) {
    list.innerHTML = `<p class="text-muted text-xs italic">Todavía no enviaste ninguna fotografía.</p>`;
    return;
  }

  list.innerHTML = history
    .map(
      (entry) => `
      <button type="button" data-history-id="${entry.id}"
        class="shadow-hard-sm hover:bg-paper flex w-full items-center justify-between gap-4 border-2 border-ink bg-card p-3 text-left transition-colors">
        <span class="flex items-center gap-3">
          <img src="${entry.imageSrc}" alt="" class="h-12 w-12 border-2 border-ink object-cover" />
          <span>
            <span class="data text-muted block text-[0.65rem]">${escapeHtml(entry.date)}</span>
            <span class="block text-xs font-medium">Revisado por ${entry.review.jurors.length} colegas</span>
          </span>
        </span>
        <span class="data text-flare border-2 border-ink bg-paper px-2.5 py-1 text-sm font-semibold">
          ${entry.review.overallScore}/10
        </span>
      </button>`,
    )
    .join("");

  list.querySelectorAll<HTMLButtonElement>("[data-history-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const entry = getHistory(uid).find((e) => e.id === button.dataset.historyId);
      if (!entry) return;
      const preview = $("image-preview") as HTMLImageElement | null;
      if (preview) preview.src = entry.imageSrc;
      show($("upload-prompt"), false);
      show($("preview-container"), true);
      state.correctedSrc = entry.correctedSrc;
      renderReview(entry.review, { isNew: false });
    });
  });
}

/* ----------------------------------------------------------------- upload */

async function handleFile(file: File): Promise<boolean> {
  if (state.quota?.blocked === "lifetime") {
    show($("paywall-modal"), true);
    return false;
  }
  if (state.quota?.blocked === "daily") {
    alertUser("Llegaste a tu límite de revisiones por hoy. Volvé mañana o pasate a un plan pago.");
    return false;
  }
  if (!file.type.startsWith("image/")) {
    alertUser("Ese archivo no es una imagen. Usa JPG, PNG, WebP o AVIF.");
    return false;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    alertUser(`La imagen pesa ${formatBytes(file.size)}. El límite es 5 MB.`);
    return false;
  }

  try {
    const prepared = await prepareImage(file);
    state.image = prepared;
    state.correctedSrc = null;

    const preview = $("image-preview") as HTMLImageElement | null;
    if (preview) preview.src = prepared.previewUrl;
    const meta = $("preview-meta");
    if (meta) meta.textContent = `${formatBytes(prepared.bytes)} tras comprimir`;

    show($("upload-prompt"), false);
    show($("preview-container"), true);
    const analyze = $("analyze-btn") as HTMLButtonElement | null;
    if (analyze) analyze.disabled = isBlocked();
    return true;
  } catch (error) {
    alertUser(error instanceof Error ? error.message : "No se pudo procesar la imagen.");
    return false;
  }
}

function resetUpload() {
  state.image = null;
  state.review = null;
  state.correctedSrc = null;
  const input = $("file-input") as HTMLInputElement | null;
  if (input) input.value = "";
  const preview = $("image-preview") as HTMLImageElement | null;
  if (preview) preview.src = "";
  show($("preview-container"), false);
  show($("upload-prompt"), true, "block");
  const analyze = $("analyze-btn") as HTMLButtonElement | null;
  if (analyze) analyze.disabled = true;
  show($("results-section"), false);
}

/* --------------------------------------------------------------- revisión */

const LOADING_STEPS = [
  "Buscando colegas con mejor reputación que la tuya…",
  "Asignando tu foto al panel…",
  "Recogiendo las críticas argumentadas…",
];

async function submitForReview() {
  if (!state.image) return;
  if (state.quota?.blocked === "lifetime") {
    show($("paywall-modal"), true);
    return;
  }

  const analyze = $("analyze-btn") as HTMLButtonElement | null;
  const loading = $("loading-indicator");
  const loadingText = $("loading-text");

  if (analyze) analyze.disabled = true;
  show($("results-section"), false);
  show(loading, true, "block");

  let step = 0;
  const ticker = window.setInterval(() => {
    step = (step + 1) % LOADING_STEPS.length;
    if (loadingText) loadingText.textContent = LOADING_STEPS[step];
  }, 1100);
  if (loadingText) loadingText.textContent = LOADING_STEPS[0];

  try {
    const token = await getIdToken();
    const response = await fetch("/api/review", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ mimeType: state.image.mimeType, data: state.image.data }),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      if (body.quota) {
        state.quota = body.quota;
        renderQuota();
      }
      if (response.status === 402) {
        // El modal de "límite alcanzado" ya explica todo; no hace falta el alert genérico.
        show($("paywall-modal"), true);
        return;
      }
      throw new Error(body.error ?? "El panel no respondió. Vuelve a intentarlo.");
    }

    const review: ReviewResult = await response.json();
    renderReview(review, { isNew: true });
    void fetchQuota();

    if (state.user) {
      const entry: HistoryEntry = {
        id: crypto.randomUUID(),
        date: new Date().toLocaleString("es", { dateStyle: "medium", timeStyle: "short" }),
        imageSrc: state.image.previewUrl,
        correctedSrc: null,
        review,
      };
      addHistoryEntry(state.user.uid, entry);
      renderHistory();
    }
  } catch (error) {
    alertUser(error instanceof Error ? error.message : "El panel no respondió.");
  } finally {
    window.clearInterval(ticker);
    show(loading, false);
    if (analyze) analyze.disabled = isBlocked();
  }
}

/* ------------------------------------------------------------- corrección */

function createLocalCorrection(image: PreparedImage): Promise<string> {
  return new Promise((resolve, reject) => {
    const source = new Image();
    source.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = source.naturalWidth;
      canvas.height = source.naturalHeight;

      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Tu navegador no permite generar la imagen corregida."));
        return;
      }

      context.filter = "brightness(1.08) contrast(1.06) saturate(1.1)";
      context.drawImage(source, 0, 0);
      resolve(canvas.toDataURL("image/jpeg", 0.9));
    };
    source.onerror = () => reject(new Error("No se pudo generar la imagen corregida."));
    source.src = image.previewUrl;
  });
}

async function showCorrectedPhoto() {
  if (!state.image || !state.review) return;

  show($("corrected-modal"), true);
  show($("corrected-loading"), state.correctedSrc === null, "block");
  show($("corrected-result"), state.correctedSrc !== null, "block");

  const img = $("corrected-img") as HTMLImageElement | null;
  const desc = $("corrected-desc");
  const frame = $("corrected-frame");

  if (state.correctedSrc && img) {
    img.src = state.correctedSrc;
    return;
  }

  try {
    const response = await fetch("/api/enhance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mimeType: state.image.mimeType,
        data: state.image.data,
        suggestions: state.review.suggestions,
      }),
    });

    const result: EnhanceResult = await response.json();

    if (result.image) {
      state.correctedSrc = result.image;
      if (img) img.src = result.image;
      show(frame, true);
    } else {
      state.correctedSrc = await createLocalCorrection(state.image);
      if (img) img.src = state.correctedSrc;
      show(frame, true);
    }
    if (desc) desc.textContent = result.note;
  } catch {
    show(frame, false);
    if (desc) desc.textContent = "No se pudo generar la versión corregida. Las sugerencias del panel siguen disponibles arriba.";
  } finally {
    show($("corrected-loading"), false);
    show($("corrected-result"), true, "block");
  }
}

/* ------------------------------------------------------------------- auth */

async function handleGoogleLogin() {
  const error = $("auth-error");
  const button = $("google-login-btn") as HTMLButtonElement | null;

  if (error) error.classList.add("hidden");
  if (button) button.disabled = true;

  try {
    await signInWithGoogle();
    // El listener de onAuthChange se encarga de actualizar la UI.
  } catch (err) {
    if (error) {
      error.textContent = describeAuthError(err);
      error.classList.remove("hidden");
    }
  } finally {
    if (button) button.disabled = false;
  }
}

/** Reacciona a cada cambio de sesión de Firebase (login, logout, sesión restaurada). */
function handleAuthChange(user: AppUser | null) {
  const hadUser = Boolean(state.user);
  state.user = user;

  if (user) {
    state.points = getPoints(user.uid);
    show($("auth-modal"), false);
    renderIdentity();
    renderHistory();
    void fetchQuota();
    return;
  }

  if (hadUser) resetUpload();
  state.points = 0;
  state.quota = null;
  renderIdentity();
  renderQuota();
  show($("paywall-modal"), false);
  show($("auth-modal"), true);
}

/** "Hazte premium" en el modal de tope alcanzado: registra el interés, no cobra nada todavía. */
async function handlePremiumInterest() {
  const button = $("premium-interest-btn") as HTMLButtonElement | null;
  if (button) {
    button.disabled = true;
    button.textContent = "¡Listo! Te avisamos apenas esté";
  }

  try {
    const token = await getIdToken();
    if (token) {
      await fetch("/api/premium-interest", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    }
  } catch {
    // El botón ya cambió de estado para la persona; si falla el registro server-side
    // no hay nada más que mostrarle acá.
  }
}

/* ------------------------------------------------------------------ arranque */

function bindEvents() {
  $("google-login-btn")?.addEventListener("click", () => void handleGoogleLogin());

  $("file-input")?.addEventListener("change", (event) => {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) {
      void handleFile(file).then((prepared) => {
        if (prepared) void submitForReview();
      });
    }
  });

  const dropZone = $("drop-zone");
  dropZone?.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropZone.classList.add("border-flare");
  });
  dropZone?.addEventListener("dragleave", () => dropZone.classList.remove("border-flare"));
  dropZone?.addEventListener("drop", (event) => {
    event.preventDefault();
    dropZone.classList.remove("border-flare");
    const file = (event as DragEvent).dataTransfer?.files?.[0];
    if (file) {
      void handleFile(file).then((prepared) => {
        if (prepared) void submitForReview();
      });
    }
  });

  $("remove-image")?.addEventListener("click", (event) => {
    event.stopPropagation();
    resetUpload();
  });

  $("analyze-btn")?.addEventListener("click", () => void submitForReview());
  $("enhance-btn")?.addEventListener("click", () => void showCorrectedPhoto());

  $("open-rewards")?.addEventListener("click", () => show($("rewards-modal"), true));

  $("logout")?.addEventListener("click", () => void signOutUser());

  $("premium-interest-btn")?.addEventListener("click", () => void handlePremiumInterest());

  document.querySelectorAll<HTMLElement>("[data-close]").forEach((button) => {
    button.addEventListener("click", () => show($(button.dataset.close!), false));
  });

  document.querySelectorAll<HTMLButtonElement>("[data-reward-id]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!state.user) return;
      const cost = Number(button.dataset.rewardCost);
      const name = button.dataset.rewardName ?? "la recompensa";
      if (state.points < cost) {
        alertUser(`Te faltan ${cost - state.points} puntos para ${name}.`);
        return;
      }
      state.points -= cost;
      setPoints(state.user.uid, state.points);
      addClaimed(state.user.uid, button.dataset.rewardId!);
      renderIdentity();
      show($("rewards-modal"), false);
      alertUser(`Canjeaste ${name}. Ya está activo en tu perfil.`);
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    ["rewards-modal", "corrected-modal", "alert-modal", "paywall-modal"].forEach((id) =>
      show($(id), false),
    );
  });
}

function start() {
  bindEvents();

  if (!isAuthConfigured()) {
    // Sin variables PUBLIC_FIREBASE_* no hay forma de iniciar sesión: se lo
    // decimos a la persona en vez de dejar el botón de Google roto en silencio.
    show($("auth-modal"), true);
    show($("auth-unconfigured"), true, "block");
    const button = $("google-login-btn") as HTMLButtonElement | null;
    if (button) button.disabled = true;
    return;
  }

  onAuthChange(handleAuthChange);
}

start();
