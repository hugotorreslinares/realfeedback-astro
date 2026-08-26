import type { EnhanceResult, ImagePayload, Juror, ReviewResult } from "./types";
import { PANEL_SIZE, clampScore } from "./scoring";
import { buildMockReview } from "./mock-jury";

/**
 * Cliente de Gemini. Vive solo en el servidor: la API key nunca
 * viaja al navegador. Si la key no está configurada, cada función
 * degrada al jurado simulado en lugar de fallar.
 */

const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models";

const TEXT_MODEL = import.meta.env.GEMINI_TEXT_MODEL ?? "gemini-3.6-flash";
const IMAGE_MODEL = import.meta.env.GEMINI_IMAGE_MODEL ?? "gemini-2.5-flash-image";

const MAX_ATTEMPTS = 3;

function apiKey(): string | undefined {
  return import.meta.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || undefined;
}

export function isConfigured(): boolean {
  return Boolean(apiKey());
}

const REVIEW_INSTRUCTION = `Eres el panel de revisión de RealFeedback: ${PANEL_SIZE} fotógrafos de alta reputación que critican el trabajo de un colega.

Reglas:
- Escribe en español rioplatense neutro, en segunda persona, sin adular.
- Cada crítica debe explicar POR QUÉ, apoyándose en algo visible en la imagen concreta.
- Nada de elogios genéricos ni de frases de manual. Si algo no funciona, dilo con precisión.
- Cada jurado aporta un ángulo distinto según su especialidad; no repitan observaciones.
- Los puntajes van de 0 a 10 y deben ser coherentes con el texto: no pongas 9 y luego describas tres problemas graves.

Responde ÚNICAMENTE con un objeto JSON con esta forma exacta:
{
  "overallScore": number,
  "framing": { "score": number, "description": string },
  "lighting": { "score": number, "description": string },
  "concept": { "score": number, "description": string },
  "jurors": [
    { "name": string, "specialty": string, "reputation": number, "feedback": string }
  ],
  "suggestions": [string, string, string]
}
El arreglo "jurors" debe tener exactamente ${PANEL_SIZE} elementos y "reputation" un valor entre 8.5 y 9.8.`;

async function callGemini(model: string, body: unknown): Promise<any> {
  const key = apiKey();
  if (!key) throw new Error("GEMINI_API_KEY no configurada");

  let delay = 700;
  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(`${API_ROOT}/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
      });

      if (response.status === 429 || response.status >= 500) {
        throw new Error(`Gemini respondió ${response.status}`);
      }
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Gemini respondió ${response.status}: ${detail.slice(0, 200)}`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < MAX_ATTEMPTS - 1) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay *= 2;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Fallo al llamar a Gemini");
}

/** Normaliza la respuesta del modelo al contrato de la aplicación. */
function normalizeReview(raw: any): ReviewResult {
  const jurors: Juror[] = Array.isArray(raw?.jurors)
    ? raw.jurors.slice(0, PANEL_SIZE).map((j: any, index: number) => ({
        name: String(j?.name ?? `Colega ${index + 1}`),
        specialty: String(j?.specialty ?? "Revisor de la comunidad"),
        reputation: clampScore(j?.reputation ?? 9),
        feedback: String(j?.feedback ?? "").trim(),
      }))
    : [];

  const framing = clampScore(raw?.framing?.score);
  const lighting = clampScore(raw?.lighting?.score);
  const concept = clampScore(raw?.concept?.score);

  return {
    overallScore: clampScore(raw?.overallScore),
    framing: { score: framing, description: String(raw?.framing?.description ?? "") },
    lighting: { score: lighting, description: String(raw?.lighting?.description ?? "") },
    concept: { score: concept, description: String(raw?.concept?.description ?? "") },
    jurors,
    suggestions: Array.isArray(raw?.suggestions)
      ? raw.suggestions.slice(0, 4).map((s: any) => String(s))
      : [],
    source: "gemini",
  };
}

/** Pide al panel de colegas una revisión completa de la fotografía. */
export async function reviewPhoto(image: ImagePayload): Promise<ReviewResult> {
  if (!isConfigured()) return buildMockReview(image.data);

  try {
    const json = await callGemini(TEXT_MODEL, {
      contents: [
        {
          role: "user",
          parts: [
            { text: "Revisa esta fotografía como el panel de 5 colegas de RealFeedback." },
            { inlineData: { mimeType: image.mimeType, data: image.data } },
          ],
        },
      ],
      systemInstruction: { parts: [{ text: REVIEW_INSTRUCTION }] },
      generationConfig: { responseMimeType: "application/json", temperature: 0.8 },
    });

    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("Respuesta sin contenido");

    const parsed = normalizeReview(JSON.parse(text));
    if (parsed.jurors.length === 0) throw new Error("Respuesta sin jurados");
    return parsed;
  } catch {
    // El envío nunca se queda sin feedback: degradamos al jurado simulado.
    return buildMockReview(image.data);
  }
}

/** Genera una versión corregida de la foto aplicando las sugerencias del panel. */
export async function enhancePhoto(
  image: ImagePayload,
  suggestions: string[],
): Promise<EnhanceResult> {
  const note = suggestions.length
    ? `Correcciones aplicadas: ${suggestions.join(" ")}`
    : "Se ajustaron encuadre, iluminación y composición general.";

  if (!isConfigured()) {
    return { image: null, note, source: "mock" };
  }

  try {
    const json = await callGemini(IMAGE_MODEL, {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Reedita esta fotografía aplicando profesionalmente estas correcciones del panel: ${suggestions.join(" ")}. Conserva al sujeto y la intención original; ajusta encuadre, iluminación, color y composición. Devuelve la imagen editada.`,
            },
            { inlineData: { mimeType: image.mimeType, data: image.data } },
          ],
        },
      ],
      generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
    });

    for (const candidate of json?.candidates ?? []) {
      for (const part of candidate?.content?.parts ?? []) {
        const inline = part?.inlineData ?? part?.inline_data;
        if (inline?.data) {
          const mime = inline.mimeType ?? inline.mime_type ?? "image/png";
          return { image: `data:${mime};base64,${inline.data}`, note, source: "gemini" };
        }
      }
    }
    throw new Error("El modelo no devolvió imagen");
  } catch {
    return { image: null, note, source: "mock" };
  }
}
