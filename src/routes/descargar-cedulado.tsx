import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { InstitutionLogos } from "@/components/common/InstitutionLogos";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { API_URL, api } from "@/lib/api";

export const Route = createFileRoute("/descargar-cedulado")({
  head: () => ({ meta: [{ title: "Descargar CedulaDO · Ayuntamiento de Santo Domingo Este" }] }),
  component: DownloadCedulado,
});

type GroupEnrollment = {
  activationCode: string;
  activationStartsAt: number;
  directoryStartsAt: number;
  eventName: string;
  ticket: string | null;
};

function DownloadCedulado() {
  const [code, setCode] = useState("");
  const [invite, setInvite] = useState("");
  const [enrollment, setEnrollment] = useState<GroupEnrollment | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("grupo");
    if (value && /^[a-f0-9]{64}$/.test(value)) setInvite(value);
  }, []);

  async function requestAccess(shouldDownload: boolean) {
    setBusy(true);
    setMessage("");
    try {
      let ticket: string | null;
      if (invite) {
        const storageKey = `cedulado-claim-${invite}`;
        const claim = localStorage.getItem(storageKey) ??
          Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
        localStorage.setItem(storageKey, claim);
        const result = await api<GroupEnrollment>("/cedulado/group-enroll", {
          method: "POST", cache: "no-store", body: JSON.stringify({ invite, claim, code, download: shouldDownload }),
        });
        setEnrollment(result);
        ticket = result.ticket;
      } else {
        ({ ticket } = await api<{ ticket: string }>("/cedulado/download-ticket", {
          method: "POST", cache: "no-store", body: JSON.stringify({ code }),
        }));
      }
      if (!invite) setCode("");
      if (!shouldDownload) return;
      if (!ticket) { setMessage("Vuelve a solicitar la descarga desde este navegador."); return; }
      const response = await fetch(`${API_URL}/cedulado/download`, {
        method: "POST", cache: "no-store", body: new URLSearchParams({ ticket }),
      });
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith("application/vnd.android.package-archive")) {
        throw new Error("No se pudo iniciar la descarga. Vuelve a pulsar Descargar o actualizar APK.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "CedulaDO.apk";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage("Descarga iniciada.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo descargar la APK.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background p-6">
      <Card className="w-full max-w-md space-y-6 border-t-4 border-t-primary p-7">
        <InstitutionLogos className="h-14 w-36" />
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">Ayuntamiento de Santo Domingo Este</p>
          <h1 className="font-display text-3xl font-bold">Descargar CedulaDO</h1>
          <p className="text-sm text-muted-foreground">
            {invite ? "Introduce la clave del grupo desde el teléfono que vas a usar."
              : "Introduce el código de descarga de Registro de Eventos."}
          </p>
        </div>
        <form onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void requestAccess(!invite);
        }} className="space-y-3">
          <Label htmlFor="download-code">{invite ? "Clave del grupo" : "Código de descarga"}</Label>
          <Input id="download-code" type="password" autoComplete="off" value={code}
            onChange={(event) => {
              setEnrollment(null);
              setCode(invite ? event.target.value.slice(0, 64)
                : event.target.value.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, 20));
            }} required />
          <Button type="submit" disabled={busy || (invite ? !code.trim() : code.length !== 20)} className="w-full">
            {busy ? "Cargando…" : invite ? "Ver código de activación" : "Descargar APK"}
          </Button>
        </form>
        {enrollment && <div className="space-y-2 rounded-md border p-3 text-sm">
          <p className="font-semibold">{enrollment.eventName}</p>
          <p>Código de activación para este teléfono</p>
          <code className="block select-all font-bold">{enrollment.activationCode}</code>
          {enrollment.activationStartsAt <= Date.now() / 1000 ? <p>Puedes activar CedulaDO ahora.</p> :
            <p>Activa CedulaDO a partir de {new Date(enrollment.activationStartsAt * 1000).toLocaleString("es-DO", {
              timeZone: "America/Santo_Domingo", dateStyle: "medium", timeStyle: "short",
            })} (hora de Santo Domingo).</p>}
          {enrollment.activationStartsAt < enrollment.directoryStartsAt && <p>Abre la app con internet y sincroniza el listado a partir de {new Date(enrollment.directoryStartsAt * 1000).toLocaleString("es-DO", {
            timeZone: "America/Santo_Domingo", dateStyle: "medium", timeStyle: "short",
          })} (hora de Santo Domingo).</p>}
          <Button type="button" className="w-full" disabled={busy}
            onClick={() => void requestAccess(true)}>Descargar o actualizar APK</Button>
          <p>Si ya activaste CedulaDO, instala la actualización sobre la versión anterior para conservar el acceso.</p>
          <Button type="button" variant="outline" onClick={() => {
            void navigator.clipboard.writeText(enrollment.activationCode).then(
              () => setMessage("Código de activación copiado."),
              () => setMessage("Mantén pulsado el código para copiarlo."),
            );
          }}>Copiar código de activación</Button>
        </div>}
        {message && <p role="status" className="text-sm">{message}</p>}
      </Card>
    </main>
  );
}
