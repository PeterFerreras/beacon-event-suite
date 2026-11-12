import type { EventItem } from "@/lib/api";

export function eventDay(event?: EventItem, selected?: string) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo" }).format();
  if (!event) return today;
  if (selected && selected >= event.fechaInicio && selected <= event.fechaFin) return selected;
  return today >= event.fechaInicio && today <= event.fechaFin ? today : event.fechaInicio;
}

export function passCodeFromQr(value: string) {
  const text = value.trim();
  if (/^[a-f0-9]{32}$/i.test(text)) return text.toLowerCase();
  try {
    const { pathname } = new URL(text);
    return /\/pase\/([a-f0-9]{32})\/?$/i.exec(pathname)?.[1].toLowerCase();
  } catch {
    return undefined;
  }
}
