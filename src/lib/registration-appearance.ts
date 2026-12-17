import type { CSSProperties } from "react";
import type { RegistrationColors } from "./api";

export const registrationColors: Required<RegistrationColors> = {
  fondo: "#071f5b",
  encabezado: "#eef6ff",
  principal: "#0b5fac",
  afiche: "#e6e6e6",
  datos: "#ffffff",
};

export const ciamiEventId = "ev_abeac8ca6f92a44d";
export const legacyRegistrationPoster = "/ciami-2026.png";
export const maxRegistrationImages = 5;
export const maxRegistrationImageLength = 360_000;

export function contrastingText(hex: string) {
  const channels = hex.slice(1).match(/../g) ?? [];
  const [red, green, blue] = channels.map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? "#000000" : "#ffffff";
}

export function registrationTheme(colors: RegistrationColors) {
  const poster = colors.afiche ?? registrationColors.afiche;
  const fields = colors.datos ?? registrationColors.datos;
  return {
    "--registration-primary": colors.principal,
    "--registration-header": colors.encabezado,
    "--registration-header-text": contrastingText(colors.encabezado),
    "--registration-button-text": contrastingText(colors.principal),
    "--registration-poster": poster,
    "--registration-poster-text": contrastingText(poster),
    "--registration-fields": fields,
    "--registration-fields-text": contrastingText(fields),
    backgroundColor: colors.fondo,
  } as CSSProperties;
}

export async function suggestRegistrationColors(
  images: string[],
): Promise<Required<RegistrationColors> | null> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 48;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  const buckets = new Map<string, { weight: number; sum: number[] }>();
  for (const src of images) {
    const image = new Image();
    image.src = src;
    try {
      await image.decode();
      context.clearRect(0, 0, 48, 48);
      context.drawImage(image, 0, 0, 48, 48);
      const pixels = context.getImageData(0, 0, 48, 48).data;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] < 128) continue;
        const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
        const max = Math.max(...rgb);
        const min = Math.min(...rgb);
        const key = rgb.map((channel) => channel >> 5).join(",");
        const bucket = buckets.get(key) ?? { weight: 0, sum: [0, 0, 0] };
        const weight = 0.05 + (max - min) / 255;
        bucket.weight += weight;
        rgb.forEach((channel, index) => {
          bucket.sum[index] += channel * weight;
        });
        buckets.set(key, bucket);
      }
    } catch {
      continue;
    }
  }
  const dominant = [...buckets.values()].sort((a, b) => b.weight - a.weight)[0];
  if (!dominant) return null;
  const mix = (target: number, amount: number) =>
    "#" +
    dominant.sum
      .map((channel) =>
        Math.round((channel / dominant.weight) * (1 - amount) + target * amount)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
  return {
    fondo: mix(0, 0.62),
    encabezado: mix(255, 0.82),
    principal: mix(0, 0.27),
    afiche: mix(255, 0.67),
    datos: mix(255, 0.95),
  };
}

export async function prepareRegistrationImage(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 15_000_000) {
    throw new Error("Selecciona imágenes JPG, PNG o WebP de hasta 15 MB cada una.");
  }
  const image = await createImageBitmap(file).catch(() => {
    throw new Error("No se pudo abrir una de las imágenes seleccionadas.");
  });
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("El navegador no pudo preparar la imagen.");
    for (const maxSide of [1600, 1200, 900, 600]) {
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL("image/jpeg", 0.8);
      if (encoded.length <= maxRegistrationImageLength) return encoded;
    }
    throw new Error("No se pudo reducir una de las imágenes al tamaño permitido.");
  } finally {
    image.close();
  }
}
