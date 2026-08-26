import { MAX_IMAGE_EDGE } from "./scoring";
import type { ImagePayload } from "./types";

/**
 * Compresión en el navegador con Canvas API.
 *
 * Es la optimización descrita en la propuesta técnica: reducir el lado mayor
 * y recodificar a JPEG antes de subir baja el ancho de banda y el costo de
 * almacenamiento en un orden de magnitud, sin depender de una librería externa.
 */

export interface PreparedImage extends ImagePayload {
  /** Data URL lista para mostrar en pantalla. */
  previewUrl: string;
  /** Bytes aproximados después de comprimir. */
  bytes: number;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la imagen."));
    };
    img.src = url;
  });
}

export async function prepareImage(file: File, quality = 0.82): Promise<PreparedImage> {
  const img = await loadImage(file);

  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.round(img.naturalWidth * scale);
  const height = Math.round(img.naturalHeight * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Tu navegador no permite procesar la imagen.");

  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, width, height);

  const previewUrl = canvas.toDataURL("image/jpeg", quality);
  const data = previewUrl.split(",")[1] ?? "";

  return {
    mimeType: "image/jpeg",
    data,
    previewUrl,
    bytes: Math.round((data.length * 3) / 4),
  };
}

/** Convierte bytes a una etiqueta legible. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
