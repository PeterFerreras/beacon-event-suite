export type VisitorStatus = "dentro" | "fuera";
export type Visitor = {
  id: string;
  visitanteId?: string;
  cedula: string;
  nombre: string;
  cargo: string;
  institucion: string;
  area: string;
  telefono: string;
  correo: string;
  motivo: string;
  entrada: string;
  salida?: string | null;
  status: VisitorStatus;
  foto?: string | null;
  acompanantes: number;
};
export type EventStatus = "borrador" | "activo" | "finalizado";
export type RegistrationColors = {
  fondo: string;
  encabezado: string;
  principal: string;
  afiche?: string;
  datos?: string;
};
export type RegistrationOptions = {
  habilitado: boolean;
  etiqueta: string;
  logo: string;
  imagenes?: string[];
  mostrarLogosInstitucionales?: boolean;
  colores?: RegistrationColors;
  ubicaciones: Record<string, string[]>;
  cargos: string[];
};
export type PublicEvent = Pick<
  EventItem,
  "nombre" | "descripcion" | "fechaInicio" | "fechaFin" | "lugar"
> & {
  registro: RegistrationOptions;
};
export type PublicPass = Pick<Guest, "nombre" | "cargo" | "institucion"> & {
  evento: string;
  fechaInicio: string;
  fechaFin: string;
  logo: string;
};
export type RegistrationForm = Record<
  "cedula" | "nombre" | "telefono" | "provincia" | "municipio" | "sector" | "institucion" | "cargo",
  string
> & { correo?: string };
export type EventSession = {
  id: string;
  eventoId?: string;
  nombre: string;
  dia: string;
  inicio: string;
  fin: string;
};
export type EventItem = {
  id: string;
  nombre: string;
  descripcion?: string | null;
  fechaInicio: string;
  fechaFin: string;
  lugar: string;
  estado: EventStatus;
  requiereConfirmacion: boolean;
  invitados: number;
  confirmados: number;
  presentes: number;
  sesiones: EventSession[];
  registro?: RegistrationOptions | null;
};
export type GuestConfirmation = "aceptado" | "tentativo" | "rechazado" | "pendiente";
export type Guest = {
  departamento?: string | null;
  esPrensa?: boolean;
  funcionPrensa?: string | null;
  medioPrensa?: string | null;
  id: string;
  eventoId: string;
  nombre: string;
  cedula: string;
  cargo: string;
  institucion: string;
  correo: string;
  telefono?: string | null;
  provincia?: string | null;
  sector?: string | null;
  municipio?: string | null;
  tipo: string;
  confirmacion: GuestConfirmation;
  llegada?: string | null;
  salida?: string | null;
  esVisitante?: boolean;
};
export type PressRegistrationForm = {
  nombre: string;
  apellido: string;
  cedula: string;
  medio: string;
  cargo: string;
  telefono: string;
  correo: string;
};

export type GuestImportRow = {
  nombre: string;
  cedula: string;
  telefono?: string;
  cargo?: string;
  institucion?: string;
  correo?: string;
  tipo?: string;
  confirmacion?: string;
};
export type GuestImportResult = {
  importados: number;
  omitidos: number;
  errores: { fila: number; error: string }[];
};
export type DashboardStats = {
  visitantesHoy: number;
  eventosActivos: number;
  invitadosConfirmados: number;
  presentesHoy: number;
  visitantesDentro: number;
  proximosEventos: number;
};
export type UserRole = "Administrador" | "Gestor de eventos" | "Gestor de visitantes";
export type PermissionKey =
  | "dashboard.view"
  | "visitors.view"
  | "visitors.register"
  | "events.view"
  | "events.create"
  | "events.edit"
  | "guests.view"
  | "guests.create"
  | "guests.edit"
  | "guests.import"
  | "guests.delete"
  | "attendance.manage"
  | "labels.view"
  | "reports.view"
  | "settings.manage"
  | "users.manage";
export type AuthUser = {
  id: string;
  nombre: string;
  correo: string;
  rol: UserRole;
  permisos: Array<PermissionKey | "*">;
  accesoTodosEventos: boolean;
  eventoIds: string[];
};
export type AdminUser = AuthUser & { activo: boolean | number; creado?: string };
export type NewEventPayload = {
  nombre: string;
  descripcion?: string;
  lugar?: string;
  fecha: string;
  fechaFin?: string;
  inicio?: string | null;
  fin?: string | null;
  estado?: EventStatus;
  requiereConfirmacion?: boolean;
};
export type UpdateEventPayload = Partial<
  Pick<EventItem, "nombre" | "descripcion" | "lugar" | "estado" | "requiereConfirmacion">
> & { fechaInicio?: string; fechaFin?: string };
export type VisitorPayload = {
  cedula: string;
  nombre: string;
  cargo: string;
  institucion: string;
  area: string;
  telefono: string;
  correo: string;
  motivo: string;
  foto?: string | null;
  acompanantes?: { nombre: string; cedula: string }[];
};
export type PadronPersona = {
  cedula: string;
  nombre: string;
  foto?: string | null;
  estado?: string | null;
  provincia?: string | null;
  municipio?: string | null;
  fechaNacimiento?: string | null;
  edad?: number | null;
  sexo?: string | null;
  nacionalidad?: string | null;
  fuente?: string;
};
export const API_URL = (import.meta.env.VITE_API_URL ?? "/api").replace(/\/$/, "");

const API_TIMEOUT_MS = 12_000;

export type MailSettings = { smtp_host: string; smtp_port: number; smtp_username: string; smtp_encryption: "ssl" | "starttls"; from_address: string; from_name: string; public_base_url: string; has_password: boolean };
export type MailMessage = { id: string; nombre: string; correo: string; evento: string; enviado: string | null; creado: string; intentos: number; ultimoError: string | null };
export type MailLog = { id: number; destinatario: string; estado: string; error: string | null; creado: string; terminado: string | null };

export class ApiUnavailable extends Error {}
export class ApiResponseError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(path: string, options: RequestInit = {}, timeoutMs = API_TIMEOUT_MS): Promise<T> {
  const token = typeof window === "undefined" ? "" : window.localStorage.getItem("cf-auth-token");
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  const abortFromCaller = () => controller.abort();
  options.signal?.addEventListener("abort", abortFromCaller, { once: true });

  try {
    const response = await fetch(`${API_URL}${path}`, {
      cache: "no-store",
      ...options,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      throw new ApiResponseError(
        response.ok
          ? "El servidor devolvió una respuesta inválida."
          : `El servidor devolvió un error HTTP ${response.status}.`, response.status,
      );
    }
    if (!response.ok) {
      const errorData = data && typeof data === "object" ? (data as Record<string, unknown>) : null;
      if (errorData?.error === "No se pudo conectar a MySQL") {
        const databaseError =
          typeof errorData.databaseError === "string" ? errorData.databaseError : null;
        throw new ApiResponseError(
          databaseError ??
            "El servidor no puede conectar con MySQL. Revisa backend/.env o backend/config/database.env.", response.status,
        );
      }
      const detail = typeof errorData?.detail === "string" ? errorData.detail : null;
      const message = typeof errorData?.error === "string" ? errorData.error : null;
      throw new ApiResponseError(detail || message || "No se pudo completar la solicitud.", response.status);
    }
    return data as T;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiUnavailable("El servidor tardó demasiado en responder. Intenta nuevamente.");
    }
    if (error instanceof TypeError) {
      throw new ApiUnavailable(
        "No se pudo comunicar con el servidor. Verifica la conexión e intenta nuevamente.",
      );
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abortFromCaller);
  }
}

async function download(path: string): Promise<void> {
  const token = typeof window === "undefined" ? "" : window.localStorage.getItem("cf-auth-token");
  const response = await fetch(`${API_URL}${path}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!response.ok) {
    const text = await response.text();
    let message = "No se pudo generar el reporte.";
    try {
      const data = text ? JSON.parse(text) : null;
      message = data?.detail || data?.error || message;
    } catch {
      message = text || message;
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filename = disposition.match(/filename="([^"]+)"/)?.[1] ?? "reporte";
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

// URL absoluta a la foto del padron, servida por el backend. Uso directo en <img src>.
export const padronFotoUrl = (cedula: string) => {
  const clean = (cedula ?? "").replace(/\D/g, "");
  return clean.length === 11 ? `${API_URL}/padron/foto?cedula=${clean}` : "";
};

// Reescribe fotos antiguas guardadas con localhost o una IP de otro dispositivo.
// La cédula permite pedir siempre la imagen al backend que usa el dispositivo actual.
export const visitorPhotoUrl = (photo: string | null | undefined, cedula: string) => {
  const value = photo?.trim() ?? "";
  if (!value) return padronFotoUrl(cedula);
  if (/\/api\/padron\/foto(?:\?|$)/i.test(value)) return padronFotoUrl(cedula);
  return value;
};

// Valor portátil para persistir en la base de datos sin dominio, IP ni localhost.
export const storedPadronPhotoUrl = (cedula: string) => {
  const clean = (cedula ?? "").replace(/\D/g, "");
  return clean.length === 11 ? `/api/padron/foto?cedula=${clean}` : null;
};

export const apiClient = {
  partySessions: () => api<{ id: string; event_name: string; name: string; session_date: string; starts_at: string; ends_at: string }[]>("/party-access"),
  configureParties: (fiestas: { sesionId: string; invitados: { nombre: string; cedula: string }[] }[]) =>
    api<{ importados: number }>("/party-access", { method: "POST", body: JSON.stringify({ fiestas }) }, 180_000),
  admitPartyGuest: (session: string, payload: { cedula: string; puesto: string; motivo?: string }) =>
    api<{ nombre: string; entrada: string }>(
      `/party-access/${encodeURIComponent(session)}/admitir`, { method: "POST", body: JSON.stringify(payload) },
    ),
  mailSettings: () => api<MailSettings>("/mail/settings"),
  saveMailSettings: (payload: MailSettings & { password: string }) => api<MailSettings>("/mail/settings", { method: "PATCH", body: JSON.stringify(payload) }),
  mailEvents: () => api<{ id: string; nombre: string }[]>("/mail/events"),
  mailMessages: (query: URLSearchParams) => api<{ items: MailMessage[]; total: number; pagina: number }>(`/mail/messages?${query}`),
  mailLogs: (id: string) => api<MailLog[]>(`/mail/messages/${encodeURIComponent(id)}/logs`),
  mailHistory: () => api<MailLog[]>("/mail/logs"),
  retryMail: (id: string, reenviar = false) => api<{ correoConfirmacion: string }>(`/mail/messages/${encodeURIComponent(id)}/retry`, { method: "POST", body: JSON.stringify({ reenviar }) }, 60_000),
  testMail: (correo: string) => api<{ ok: boolean }>("/mail/test", { method: "POST", body: JSON.stringify({ correo }) }, 60_000),
  login: (payload: { correo: string; password: string }) =>
    api<{ token: string; user: AuthUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  logout: () => api<{ ok: boolean }>("/auth/logout", { method: "POST", body: "{}" }),
  me: () => api<AuthUser>("/auth/me"),
  dashboard: () => api<DashboardStats>("/dashboard"),
  events: () => api<EventItem[]>("/events"),
  event: (id: string) => api<EventItem>(`/events/${id}`),
  createEvent: (payload: NewEventPayload) =>
    api<EventItem>("/events", { method: "POST", body: JSON.stringify(payload) }),
  updateEvent: (id: string, payload: UpdateEventPayload) =>
    api<EventItem>(`/events/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  guests: (eventId?: string, day?: string) =>
    api<Guest[]>(
      eventId
        ? `/events/${eventId}/guests${day ? `?dia=${encodeURIComponent(day)}` : ""}`
        : "/guests",
    ),
  registration: (id: string) =>
    api<PublicEvent>(`/public/events/${encodeURIComponent(id)}/registration`),
  guestsWithPress: (eventId: string, day: string) =>
    api<Guest[]>(
      `/events/${encodeURIComponent(eventId)}/guests?${new URLSearchParams({ dia: day, prensa: "1" })}`,
    ),
  pressRegistration: (id: string) =>
    api<{ nombre: string }>(`/public/events/${encodeURIComponent(id)}/press-registration`),
  registerPress: (id: string, payload: PressRegistrationForm) =>
    api<{ registrado: boolean }>(`/public/events/${encodeURIComponent(id)}/press-registration`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  register: (id: string, payload: RegistrationForm, claveSolicitud: string) =>
    api<{ codigo: string; correoConfirmacion?: "enviado" | "pendiente" | "sin_correo" }>(
      `/public/events/${encodeURIComponent(id)}/registration`,
      {
        method: "POST",
        body: JSON.stringify({ ...payload, claveSolicitud }),
      },
      60_000,
    ),
  retryPassEmail: (code: string) => api<{ correoConfirmacion: string }>(
    `/public/passes/${encodeURIComponent(code)}/email`, { method: "POST", body: "{}" }, 60_000,
  ),
  updateRegistration: (id: string, payload: Omit<RegistrationOptions, "cargos">) =>
    api<EventItem>(`/events/${id}/registration`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  publicPass: (code: string) => api<PublicPass>(`/public/passes/${code}`),
  scanPass: (id: string, code: string, day: string) =>
    api<Guest>(`/events/${id}/passes/${code}?dia=${encodeURIComponent(day)}`),
  createGuest: (eventId: string, payload: Partial<Guest>) =>
    api<Guest>(`/events/${eventId}/guests`, { method: "POST", body: JSON.stringify(payload) }),
  importGuests: (eventId: string, invitados: GuestImportRow[]) =>
    api<GuestImportResult>(`/events/${eventId}/guests/import`, {
      method: "POST",
      body: JSON.stringify({ invitados }),
    }),
  createWalkIn: (eventId: string, payload: Partial<Guest> & { dia?: string }) =>
    api<Guest>(`/events/${eventId}/walk-ins`, { method: "POST", body: JSON.stringify(payload) }),
  updateConfirmation: (id: string, confirmacion: GuestConfirmation) =>
    api<{ updated: boolean }>(`/guests/${id}/confirmation`, {
      method: "PATCH",
      body: JSON.stringify({ confirmacion }),
    }),
  admitEmployee: (eventId: string, cedula: string) =>
    api<{ codigo: string; entrada: string }>(`/event-access/${encodeURIComponent(eventId)}/admitir`, {
      method: "POST", body: JSON.stringify({ cedula, puesto: "Registro web" }),
    }),
  checkInGuest: (id: string, sesionId?: string, dia?: string) =>
    api<{ updated: boolean; llegada: string }>(`/guests/${id}/check-in`, {
      method: "POST",
      body: JSON.stringify({ sesionId, dia }),
    }),
  checkOutGuest: (id: string, sesionId?: string, dia?: string) =>
    api<{ updated: boolean; salida: string }>(`/guests/${id}/check-out`, {
      method: "POST",
      body: JSON.stringify({ sesionId, dia }),
    }),
  deleteGuest: (id: string) => api<{ deleted: boolean }>(`/guests/${id}`, { method: "DELETE" }),
  visitors: (status = "todos") => api<Visitor[]>(`/visitors?status=${encodeURIComponent(status)}`),
  searchVisitors: (q: string) => api<Visitor[]>(`/visitors/search?q=${encodeURIComponent(q)}`),
  createVisitor: (payload: VisitorPayload) =>
    api<Visitor>("/visitors", { method: "POST", body: JSON.stringify(payload) }),
  exitVisitor: (id: string) =>
    api<{ updated: boolean }>(`/visitors/${id}/exit`, { method: "POST", body: "{}" }),
  settings: () => api<Record<string, string>>("/settings"),
  updateSettings: (payload: Record<string, string>) =>
    api<Record<string, string>>("/settings", { method: "PATCH", body: JSON.stringify(payload) }),
  users: () => api<AdminUser[]>("/users"),
  createUser: (payload: { nombre: string; correo: string; rol: UserRole; password?: string; eventoId?: string; accesoTodosEventos?: boolean }) =>
    api<AdminUser>("/users", { method: "POST", body: JSON.stringify(payload) }),
  updateUser: (
    id: string,
    payload: Partial<{ nombre: string; correo: string; rol: UserRole; activo: boolean }>,
  ) => api<AdminUser>(`/users/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  resetUserPassword: (id: string, password: string) =>
    api<{ updated: boolean; temporaryPassword: string }>(`/users/${id}/reset-password`, {
      method: "POST",
      body: JSON.stringify({ password }),
    }),
  updateUserPermissions: (
    id: string,
    payload: {
      permisos: PermissionKey[];
      accesoTodosEventos: boolean;
      eventoIds: string[];
    },
  ) =>
    api<AdminUser>(`/users/${id}/permissions`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  guestTypes: () => api<{ id: string; nombre: string; color?: string }[]>("/guest-types"),
  createGuestType: (nombre: string) =>
    api<{ id: string; nombre: string }>("/guest-types", {
      method: "POST",
      body: JSON.stringify({ nombre }),
    }),
  report: (tipo: string, eventId?: string) =>
    api<{ tipo: string; items: unknown[] }>(`/reports/${tipo}${eventId ? `?event_id=${encodeURIComponent(eventId)}` : ""}`),
  downloadReport: (tipo: string, format: "csv" | "xlsx" | "pdf", eventId?: string, filters: { dia?: string; sesion_id?: string; categoria?: string; confirmacion?: string; asistencia?: string; q?: string } = {}) => {
    const params = new URLSearchParams({ format });
    if (eventId) params.set("event_id", eventId);
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    return download(`/reports/${tipo}?${params}`);
  },
  // Padron
  padronBuscar: (cedula: string) =>
    api<PadronPersona>(`/padron/buscar?cedula=${encodeURIComponent(cedula.replace(/\D/g, ""))}`),
  padronFotoUrl,
};
