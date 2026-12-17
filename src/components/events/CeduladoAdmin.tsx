import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";

type ManagedRow = { id: string; label: string; expires_at: number; revoked_at: number | null };
type Code = ManagedRow & {
  kind: "activation" | "download"; used_at: number | null; downloaded_at: number | null; download_until: number | null;
};
type Device = ManagedRow & { last_sync: number; lease_until: number };
type Group = ManagedRow & { seat_limit: number | null; used_seats: number; activation_starts_at: number };
const date = (seconds: number) => new Date(seconds * 1000).toLocaleString("es-DO", { timeZone: "America/Santo_Domingo" });

export function CeduladoAdmin({ eventId }: { eventId: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Code["kind"]>("activation");
  const [label, setLabel] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [issued, setIssued] = useState<{ code: string; expiresAt: number }>();
  const [busy, setBusy] = useState(false);
  const path = `/cedulado/events/${encodeURIComponent(eventId)}`;
  const list = useQuery({
    queryKey: ["cedulado-admin", eventId],
    queryFn: () => api<{ codes: Code[]; devices: Device[]; groups?: Group[] }>(path, { cache: "no-store" }),
    enabled: open,
    retry: false,
  });

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setIssued(undefined);
    try {
      const expiresAt = Date.parse(`${endsAt}-04:00`) / 1000;
      setIssued(await api(`${path}/codes`, {
        method: "POST", body: JSON.stringify({ kind, label, expiresAt }),
      }));
      setLabel("");
      void list.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo generar el código.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(type: "codes" | "devices" | "groups", row: ManagedRow) {
    if (!window.confirm(`¿Revocar el acceso de «${row.label}»?`)) return;
    setBusy(true);
    try {
      await api(`${path}/${type}/${row.id}`, { method: "DELETE" });
      setIssued(undefined);
      void list.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo revocar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>Administrar CedulaDO</Button>
      <Dialog open={open} onOpenChange={(visible) => { setOpen(visible); if (!visible) setIssued(undefined); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Autorizaciones de CedulaDO</DialogTitle>
            <DialogDescription>Códigos y dispositivos de este evento. Las revocaciones se aplican al volver a conectar.</DialogDescription>
          </DialogHeader>
          <p className="text-sm">
            <a href="/descargar-cedulado" className="underline">Página institucional de descarga</a>
          </p>
          <form onSubmit={(event) => void create(event)} className="grid gap-3">
            <Label htmlFor="cedulado-kind">Tipo</Label>
            <select id="cedulado-kind" className="rounded-md border bg-background p-2" value={kind}
              onChange={(event) => setKind(event.target.value === "download" ? "download" : "activation")}>
              <option value="activation">Activación de un dispositivo</option>
              <option value="download">Descarga de la APK</option>
            </select>
            <Label htmlFor="cedulado-label">Etiqueta del puesto o dispositivo</Label>
            <Input id="cedulado-label" required maxLength={100} value={label} onChange={(event) => setLabel(event.target.value)} />
            <Label htmlFor="cedulado-expiry">Vencimiento (hora de Santo Domingo)</Label>
            <Input id="cedulado-expiry" type="datetime-local" required value={endsAt} onChange={(event) => setEndsAt(event.target.value)} />
            <Button disabled={busy} type="submit">Generar código</Button>
          </form>
          {issued && (
            <div role="status" className="rounded border p-3">
              <p>Comparte este código con el operador. Vence el {date(issued.expiresAt)}.</p>
              <code className="font-bold">{issued.code}</code>
            </div>
          )}
          {list.isError && <p role="alert">No se pudieron consultar las autorizaciones.</p>}
          <h3 className="font-semibold">Códigos</h3>
          <ul className="space-y-2 text-sm">
            {list.data?.codes.map((code) => (
              <li key={code.id} className="flex items-center justify-between gap-2 border-b pb-2">
                <span>{code.label} · {code.kind === "activation" ? "Activación" : "Descarga"}<br />
                  {code.revoked_at ? "Revocado" : code.downloaded_at ? "Descargado" : code.used_at ? "Canjeado" : "Disponible"} · Vence {date(code.expires_at)}
                  {!!code.download_until && !code.downloaded_at && <> · Descarga hasta {date(code.download_until)}</>}</span>
                <Button size="sm" variant="outline" disabled={busy || !!code.revoked_at} onClick={() => void revoke("codes", code)}>Revocar</Button>
              </li>
            ))}
          </ul>
          {!!list.data?.groups?.length && <section>
            <h3 className="font-semibold">Grupos de dispositivos</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {list.data.groups.map((group) => (
                <li key={group.id} className="flex items-center justify-between gap-2 border-b pb-2">
                  <span>{group.label} · {group.seat_limit === null ? `${group.used_seats} equipos · Sin cupo máximo` :
                    `${group.used_seats}/${group.seat_limit} cupos`}<br />
                    {group.revoked_at ? "Revocado" : `Vence ${date(group.expires_at)}`}</span>
                  <Button size="sm" variant="outline" disabled={busy || !!group.revoked_at}
                    onClick={() => void revoke("groups", group)}>Revocar grupo</Button>
                </li>
              ))}
            </ul>
          </section>}
          <h3 className="font-semibold">Dispositivos y navegadores</h3>
          <ul className="space-y-2 text-sm">
            {list.data?.devices.map((device) => (
              <li key={device.id} className="flex items-center justify-between gap-2 border-b pb-2">
                <span>{device.label} · {device.id}<br />
                  {device.revoked_at ? "Revocado" : `Última sincronización ${date(device.last_sync)}`}<br />
                  Autorizado hasta {date(device.expires_at)} · Sin conexión hasta {date(device.lease_until)}</span>
                <Button size="sm" variant="outline" disabled={busy || !!device.revoked_at} onClick={() => void revoke("devices", device)}>Revocar</Button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
