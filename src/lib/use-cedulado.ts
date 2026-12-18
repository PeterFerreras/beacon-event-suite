import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  clearOffline, loadOffline, offlineNow, offlineScope, prepareOffline, queueValidation,
  synchronizeOffline, webOfflineSupported, type OfflineEvent,
} from "@/lib/cedulado-web";

export function useCedulado(userId: string | undefined, eventId: string, allowed: boolean) {
  const supported = allowed && webOfflineSupported();
  const scope = supported && userId ? offlineScope(userId, eventId) : null;
  const [loaded, setLoaded] = useState<{ scope: string; state: OfflineEvent | null }>();
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const state = loaded && loaded.scope === scope ? loaded.state : null;
  const current = state?.eventId === eventId && offlineNow(state, clock) !== null ? state : null;

  const sync = useCallback(async (includeDirectory = true) => {
    if (!scope || !navigator.onLine) return null;
    try {
      const next = await synchronizeOffline(scope, includeDirectory);
      setOnline(true);
      setLoaded({ scope, state: next });
      return next;
    } catch {
      setOnline(false);
      return undefined;
    }
  }, [scope]);

  useEffect(() => {
    if (!scope) return;
    let disposed = false;
    function refresh() {
      if (!scope) return;
      setClock(Date.now());
      void loadOffline(scope).then((next) => {
        if (!disposed) setLoaded({ scope, state: next });
      }).catch(() => {
        if (!disposed) setLoaded({ scope, state: null });
      });
    }
    function connected() {
      setOnline(navigator.onLine);
      setClock(Date.now());
      if (navigator.onLine) void sync();
    }
    refresh();
    connected();
    const heartbeat = window.setInterval(refresh, 10000);
    const clockTick = window.setInterval(() => setClock(Date.now()), 500);
    const polling = window.setInterval(() => { if (navigator.onLine) void sync(); }, 30000);
    window.addEventListener("online", connected);
    window.addEventListener("offline", connected);
    window.addEventListener("focus", connected);
    return () => {
      disposed = true;
      window.clearInterval(heartbeat);
      window.clearInterval(clockTick);
      window.clearInterval(polling);
      window.removeEventListener("online", connected);
      window.removeEventListener("offline", connected);
      window.removeEventListener("focus", connected);
    };
  }, [scope, sync]);

  return {
    supported, online, busy, current, loading: !!scope && loaded?.scope !== scope,
    async prepare() {
      if (!scope) return;
      setBusy(true);
      try {
        setLoaded({ scope, state: await prepareOffline(scope, eventId) });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "No se pudo habilitar el modo sin conexión.");
      } finally {
        setBusy(false);
      }
    },
    async remove() {
      if (!scope || !window.confirm("¿Borrar autorización y validaciones pendientes de este navegador?")) return;
      await clearOffline(scope);
      setLoaded({ scope, state: null });
    },
    async validate(document: string) {
      if (!scope) return;
      setBusy(true);
      try {
        const queued = await queueValidation(scope, document);
        setLoaded({ scope, state: queued.state });
        const next = await sync(false);
        const receipt = next?.results.find(({ id }) => id === queued.id);
        if (receipt?.status === "entrada_autorizada") toast.success("Entrada confirmada. Coloca el cintillo.");
        else if (receipt) toast.error(receipt.status === "entrada_duplicada"
          ? "Entrada ya registrada. No entregues otro cintillo."
          : "El servidor rechazó la validación. Solicita revisión.");
        else if (next === null && navigator.onLine) toast.error("Autorización vencida o revocada.");
        else toast("Entrada pendiente de sincronizar. Espera para colocar el cintillo.");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "No se pudo guardar la validación.");
      } finally {
        setBusy(false);
      }
    },
    sync,
  };
}
