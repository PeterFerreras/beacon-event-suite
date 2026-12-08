import type { RegistrationColors } from "./api";
import { contrastingText, registrationColors } from "./registration-appearance";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function confirmationEmail({
  eventName,
  guestName,
  date,
  time,
  venue,
  colors,
  institutionLogos,
  images,
  imageIndex = Math.floor(Math.random() * images.length),
}: {
  eventName: string;
  guestName: string;
  date: string;
  time?: string;
  venue: string;
  colors: RegistrationColors;
  institutionLogos: { src: string; alt: string }[];
  images: string[];
  imageIndex?: number;
}) {
  const palette = { ...registrationColors, ...colors };
  for (const key of Object.keys(registrationColors) as (keyof typeof registrationColors)[]) {
    if (!/^#[0-9a-f]{6}$/i.test(palette[key])) palette[key] = registrationColors[key];
  }
  const image = images[imageIndex];
  const name = escapeHtml(eventName);
  return {
    subject: `Tu asistencia a ${eventName} está confirmada`,
    html: `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:${palette.fondo};font:16px/1.5 Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${palette.fondo}"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;border-top:5px solid ${palette.principal}">
<tr><td style="padding:24px;background:${palette.encabezado};color:${contrastingText(palette.encabezado)}">
${institutionLogos.map(({ src, alt }) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="64" style="width:64px;height:auto;vertical-align:middle;margin:0 12px 12px 0">`).join("")}
<p style="margin:0;font-size:14px">Asistencia confirmada</p>
<h1 style="margin:4px 0 0;font-size:25px;line-height:1.2">${name}</h1>
</td></tr>
${image ? `<tr><td align="center" style="background:${palette.afiche};padding:16px"><img src="${escapeHtml(image)}" alt="Imagen del evento" style="display:block;max-width:100%;max-height:320px;height:auto"></td></tr>` : ""}
<tr><td style="padding:24px;background:${palette.datos};color:${contrastingText(palette.datos)}">
<p style="margin-top:0">Hola, ${escapeHtml(guestName)}:</p>
<p>Te confirmamos que tu asistencia a <strong>${name}</strong> está registrada.</p>
<p style="padding-left:12px;border-left:3px solid ${palette.principal}">
<strong>Fecha</strong> · ${escapeHtml(date)}<br>
${time ? `<strong>Hora</strong> · ${escapeHtml(time)}<br>` : ""}
<strong>Lugar</strong> · ${escapeHtml(venue)}</p>
<p>Adjuntamos tu <strong>pase de acceso</strong> con el código QR. Preséntalo al llegar para registrar tu ingreso.</p>
<p>¡Nos vemos en el evento!</p>
<p><strong>Equipo organizador</strong></p>
<p style="margin-bottom:0;font-size:13px"><em>Por favor, no responder a este correo.</em></p>
</td></tr></table></td></tr></table></body></html>`,
  };
}
