import { API_URL, api } from "@/lib/api";

export type CedulaGuest = {
  id?: string;
  document: string;
  name?: string;
  direction?: string | null;
  department?: string | null;
  status: string;
  window?: [number, number] | [];
};

type Attempt = { id: string; document: string; time: number };
type Receipt = { id: string; status: string };
type Snapshot = {
  eventId: string;
  eventName: string;
  startsOn: string;
  endsOn: string;
  deviceId: string;
  serverTime: number;
  expiresAt: number;
  authorizationEndsAt: number;
  windows: [number, number][];
  guests: CedulaGuest[];
  results: Receipt[];
};
type WireSnapshot = Omit<Snapshot, "guests"> & { guests: CedulaGuest[] | null };

export type OfflineEvent = Snapshot & {
  token: string;
  queue: Attempt[];
  wallTime: number;
  monotonicTime: number;
  timeOrigin: number;
  lastWall: number;
  uncertainty: number;
  conflicts: number;
  reviews: { document: string; status: string }[];
};

type StoredEvent = {
  scope: string;
  key: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
};

const dbName = "cedulado-event-access";
const eventStore = "authorizations";
const lockName = "cedulado-event-access";

export function webOfflineSupported() {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    import.meta.env.VITE_MONSTERASP_SPA === "true" &&
    !!navigator.serviceWorker && !!navigator.locks && !!crypto.subtle && !!window.indexedDB
  );
}

export function offlineScope(user: string, event: string) {
  return JSON.stringify([user, event]);
}

async function storage<T>(mode: IDBTransactionMode, request: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(dbName, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(eventStore, { keyPath: "scope" });
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(eventStore, mode);
      const result = request(transaction.objectStore(eventStore));
      transaction.oncomplete = () => resolve(result.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

const aad = (scope: string) => new TextEncoder().encode(scope);

export function offlineNow(state: OfflineEvent, wall = Date.now(), monotonic = performance.now(), origin = performance.timeOrigin) {
  if (wall < state.lastWall - 2000 || wall < state.wallTime - 2000) return null;
  const delta = wall - state.wallTime;
  const elapsed = monotonic - state.monotonicTime;
  if (origin === state.timeOrigin && (elapsed < 0 || Math.abs(delta - elapsed) > 120_000)) return null;
  const interval = Math.max(0, delta, origin === state.timeOrigin ? elapsed : 0);
  if (interval + state.uncertainty >= (state.expiresAt - state.serverTime) * 1000) return null;
  return state.serverTime + Math.floor(interval / 1000);
}

async function remove(scope: string) {
  await storage("readwrite", (store) => store.delete(scope));
}

async function read(scope: string) {
  const stored = await storage<StoredEvent | undefined>("readonly", (store) => store.get(scope));
  if (!stored) return null;
  try {
    const data = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: stored.iv, additionalData: aad(scope) }, stored.key, stored.data,
    );
    const state = JSON.parse(new TextDecoder().decode(data)) as OfflineEvent;
    if (offlineNow(state) !== null) return { state, key: stored.key };
  } catch {
    // Corrupted ciphertext is unusable.
  }
  await remove(scope);
  return null;
}

async function save(scope: string, state: OfflineEvent, key: CryptoKey) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad(scope) }, key, new TextEncoder().encode(JSON.stringify(state)),
  );
  const record: StoredEvent = { scope, key, iv, data };
  await storage("readwrite", (store) => store.put(record));
}

export async function loadOffline(scope: string) {
  if (!webOfflineSupported()) return null;
  return navigator.locks.request(lockName, async () => {
    const entry = await read(scope);
    if (!entry) return null;
    // Checkpoint the wall clock so a reload can detect rollback against the previous page.
    if (Date.now() - entry.state.lastWall >= 30_000) {
      entry.state.lastWall = Date.now();
      await save(scope, entry.state, entry.key);
    }
    return entry.state;
  });
}

export async function clearOffline(scope?: string) {
  if (!webOfflineSupported()) return;
  await navigator.locks.request(lockName, async () => {
    if (scope) await remove(scope);
    else await storage("readwrite", (store) => store.clear());
  });
}

export async function purgeExpiredOffline() {
  if (!webOfflineSupported()) return;
  await navigator.locks.request(lockName, async () => {
    const keys = await storage<IDBValidKey[]>("readonly", (store) => store.getAllKeys());
    for (const key of keys) if (typeof key === "string") await read(key);
  });
}

function serverSnapshot(snapshot: WireSnapshot, token: string, previous: OfflineEvent | null, started: number): OfflineEvent {
  const wall = Date.now();
  if (Math.abs(wall / 1000 - snapshot.serverTime) > 120) {
    throw new Error("Corrige la fecha y hora del dispositivo.");
  }
  if (snapshot.expiresAt <= snapshot.serverTime) throw new Error("Autorización vencida.");
  const ids = new Set(snapshot.results.map(({ id }) => id));
  const documents = new Map(previous?.queue.map(({ id, document }) => [id, document]));
  const failed = snapshot.results.flatMap(({ id, status }) => {
    const document = documents.get(id);
    return document && status !== "entrada_autorizada" ? [{ document, status }] : [];
  });
  const outcomes = new Map(snapshot.results.map(({ id, status }) => [documents.get(id), status]));
  const guests = snapshot.guests ?? (previous?.guests ?? []).flatMap((guest) => {
    const outcome = outcomes.get(guest.document);
    if (outcome === "sin_invitacion") return [];
    if (outcome === "entrada_autorizada" || outcome === "entrada_duplicada") {
      return [{ ...guest, status: "entrada_duplicada" }];
    }
    if (outcome === "invitado_duplicado" || outcome === "invitacion_no_confirmada") {
      return [{ ...guest, status: outcome }];
    }
    return [guest];
  });
  return {
    ...snapshot, guests, token,
    queue: (previous?.queue ?? []).filter(({ id }) => !ids.has(id)),
    wallTime: wall, monotonicTime: performance.now(), timeOrigin: performance.timeOrigin, lastWall: wall,
    uncertainty: performance.now() - started + 1000,
    conflicts: (previous?.conflicts ?? 0) + snapshot.results.filter(({ status }) => status !== "entrada_autorizada").length,
    reviews: [...(previous?.reviews ?? []), ...failed].slice(-100),
  };
}

export async function prepareOffline(scope: string, event: string) {
  if (!webOfflineSupported()) throw new Error("Este navegador no admite el modo sin conexión.");
  const worker = await navigator.serviceWorker.register("/cedulado-worker.js");
  if (!worker.active) {
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => setTimeout(() => reject(new Error("No se pudo preparar la aplicación sin conexión.")), 15_000)),
    ]);
  }
  return navigator.locks.request(lockName, async () => {
    const previous = await read(scope);
    if (previous) return previous.state;
    const webSession = localStorage.getItem("cf-auth-token");
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const started = performance.now();
    const payload = await api<Snapshot>(`/cedulado/events/${encodeURIComponent(event)}/web`, {
      method: "POST", cache: "no-store", body: JSON.stringify({ token }),
    });
    if (payload.eventId !== event || !webSession || webSession !== localStorage.getItem("cf-auth-token")) {
      throw new Error("Cambió la sesión de Registro de Eventos.");
    }
    const state = serverSnapshot(payload, token, null, started);
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    await save(scope, state, key);
    return state;
  });
}

const within = (time: number, windows: ReadonlyArray<ReadonlyArray<number>>) =>
  windows.some(([start, end]) => time >= start && time < end);

export async function queueValidation(scope: string, document: string) {
  return navigator.locks.request(lockName, async () => {
    const entry = await read(scope);
    const time = entry && offlineNow(entry.state);
    if (!entry || time === null) throw new Error("Autorización vencida o reloj inconsistente.");
    const { state, key } = entry;
    const guest = state.guests.find((candidate) => candidate.document === document);
    if (!guest || guest.status !== "elegible") throw new Error("La invitación requiere revisión.");
    if (!within(time, state.windows) || (guest.window && !within(time, [guest.window]))) {
      throw new Error("La validación está fuera del horario autorizado.");
    }
    if (state.queue.some((item) => item.document === document)) {
      throw new Error("Ya hay una validación pendiente para esta cédula en este navegador.");
    }
    if (state.queue.length >= 1000) throw new Error("Conéctate para sincronizar las validaciones pendientes.");
    const attempt = { id: crypto.randomUUID(), document, time };
    state.queue.push(attempt);
    state.lastWall = Date.now();
    await save(scope, state, key);
    return { state, id: attempt.id };
  });
}

export async function synchronizeOffline(scope: string, includeDirectory: boolean) {
  return navigator.locks.request(lockName, async () => {
    const entry = await read(scope);
    if (!entry) return null;
    const { state: previous, key } = entry;
    const started = performance.now();
    const response = await fetch(`${API_URL}/cedulado/sync`, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${previous.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ attempts: previous.queue.slice(0, 100), includeDirectory }),
    });
    if (response.status === 401 || response.status === 403) {
      await remove(scope);
      return null;
    }
    if (!response.ok) throw new Error("Registro de Eventos no pudo sincronizar las validaciones.");
    const payload = (await response.json()) as WireSnapshot;
    if (payload.eventId !== previous.eventId || payload.deviceId !== previous.deviceId || offlineNow(previous) === null) {
      await remove(scope);
      return null;
    }
    const updated = serverSnapshot(payload, previous.token, previous, started);
    await save(scope, updated, key);
    return updated;
  });
}
