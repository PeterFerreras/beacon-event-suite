import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileUp, LogIn } from "lucide-react";
import { apiClient, type EventItem } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Invite = { nombre: string; cedula: string };
type Group = { sesionId: string; invitados: Invite[]; file: string };

async function readInvites(file: File): Promise<Invite[]> {
  if (file.size > 5 * 1024 * 1024) throw new Error("El archivo debe pesar 5 MB o menos.");
  const xlsx = await import("xlsx");
  const workbook = xlsx.read(await file.arrayBuffer(), { type: "array", raw: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error("El archivo no tiene hojas.");
  const [header, ...rows] = xlsx.utils.sheet_to_json<string[]>(sheet, {
    header: 1, defval: "", raw: false, blankrows: false,
  });
  const headers = (header ?? []).map(cell =>
    String(cell).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(),
  );
  const name = headers.findIndex(key => ["nombre", "nombre completo"].includes(key));
  const doc = headers.findIndex(key => ["cedula", "documento"].includes(key));
  if (name < 0 || doc < 0 || !rows.length) throw new Error("La primera hoja debe tener las columnas Nombre y Cédula.");
  return rows.map((row, index) => {
    const cedula = String(row[doc]).trim();
    const nombre = String(row[name]).trim();
    if (!nombre || !/^[\d\s-]+$/.test(cedula) || cedula.replace(/\D/g, "").length !== 11) {
      throw new Error(`Fila ${index + 2}: verifica el nombre y los 11 dígitos. Guarda la cédula como texto para conservar ceros iniciales.`);
    }
    return { nombre, cedula };
  });
}

export function PartyAccess({ events }: { events: EventItem[] }) {
  const { user } = useAuth();
  const admin = user?.rol === "Administrador";
  const client = useQueryClient();
  const sessions = useQuery({ queryKey: ["party-sessions"], queryFn: apiClient.partySessions, retry: false });
  const [setup, setSetup] = useState(false);
  const [groups, setGroups] = useState<Group[]>(() =>
    Array.from({ length: 3 }, () => ({ sesionId: "", invitados: [], file: "" })),
  );
  const [session, setSession] = useState("");
  const [cedula, setCedula] = useState("");
  const [puesto, setPuesto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [fileError, setFileError] = useState("");
  const [reading, setReading] = useState(false);
  const documentInput = useRef<HTMLInputElement>(null);
  const [imported, setImported] = useState<number>();
  const configure = useMutation({
    mutationFn: () => apiClient.configureParties(groups.map(({ sesionId, invitados }) => ({ sesionId, invitados }))),
    onSuccess: value => {
      setImported(value.importados);
      setSetup(false);
      setGroups(Array.from({ length: 3 }, () => ({ sesionId: "", invitados: [], file: "" })));
      void client.invalidateQueries({ queryKey: ["party-sessions"] });
      void client.invalidateQueries({ queryKey: ["events"] });
      void client.invalidateQueries({ queryKey: ["guests"] });
    },
  });
  const checkpoint = useMutation({
    mutationFn: (document: string) => apiClient.admitPartyGuest(session, {
      cedula: document, puesto, motivo: admin ? motivo : undefined,
    }),
    onSuccess: () => {
      setCedula("");
      setMotivo("");
      void client.invalidateQueries({ queryKey: ["guests"], refetchType: "none" });
    },
  });
  useEffect(() => {
    if (checkpoint.status !== "success" && checkpoint.status !== "error") return;
    documentInput.current?.focus();
    if (checkpoint.status === "error") documentInput.current?.select();
  }, [checkpoint.status]);

  function clearCheck() {
    setCedula("");
    setMotivo("");
    checkpoint.reset();
  }

  async function load(file: File | undefined, index: number) {
    setFileError("");
    setGroups(current => current.map((group, i) => i === index ? { ...group, invitados: [], file: "" } : group));
    if (!file) return;
    setReading(true);
    try {
      const invitados = await readInvites(file);
      setGroups(current => current.map((group, i) => i === index ? { ...group, invitados, file: file.name } : group));
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "No se pudo leer el archivo.");
    } finally {
      setReading(false);
    }
  }

  return (
    <Card className="mb-6">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <CardTitle>Control de fiestas</CardTitle>
        {admin && <Button variant="outline" onClick={() => setSetup(!setup)} disabled={configure.isPending}>
          <FileUp className="mr-2 h-4 w-4" /> {setup ? "Cerrar importación" : "Importar tres listas"}
        </Button>}
      </CardHeader>
      <CardContent className="space-y-4">
        {sessions.error && <p role="alert" className="text-sm text-destructive">{sessions.error.message}</p>}
        {imported !== undefined && <p role="status">{imported} invitaciones asignadas.</p>}
        {setup && (
          <form className="space-y-4 border-b pb-4" onSubmit={e => { e.preventDefault(); configure.mutate(); }}>
            <p className="text-sm text-muted-foreground">Selecciona una sesión por fecha. Carga un Excel o CSV con Nombre y Cédula para cada fiesta.</p>
            {groups.map((group, index) => (
              <div key={index} className="grid items-end gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor={`party-${index}`}>Fiesta {index + 1}</Label>
                  <Select disabled={configure.isPending} value={group.sesionId} onValueChange={sesionId =>
                    setGroups(current => current.map((item, i) => i === index ? { ...item, sesionId } : item))}>
                    <SelectTrigger id={`party-${index}`}><SelectValue placeholder="Selecciona una sesión" /></SelectTrigger>
                    <SelectContent>
                      {events.filter(event => event.estado !== "finalizado").flatMap(event =>
                        event.sesiones.map(slot => (
                          <SelectItem key={slot.id} value={slot.id}>{event.nombre} · {slot.dia} · {slot.inicio}–{slot.fin}</SelectItem>
                        )),
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`party-file-${index}`}>Lista de fiesta {index + 1}{group.file && ` · ${group.invitados.length} personas`}</Label>
                  <Input id={`party-file-${index}`} type="file" accept=".xlsx,.csv" disabled={reading || configure.isPending}
                    onChange={e => void load(e.target.files?.[0], index)} />
                </div>
              </div>
            ))}
            {(fileError || configure.error) && <p role="alert" className="text-sm text-destructive">{fileError || configure.error?.message}</p>}
            <Button type="submit" disabled={reading || configure.isPending || new Set(groups.map(group => group.sesionId)).size !== 3 || groups.some(group => !group.sesionId || !group.invitados.length)}>
              {configure.isPending ? "Importando..." : "Importar y activar control"}
            </Button>
          </form>
        )}
        {!sessions.isLoading && !sessions.error && !sessions.data?.length && <p className="text-sm text-muted-foreground">No hay fiestas de acceso controlado asignadas.</p>}
        {!!sessions.data?.length && (
          <form className="space-y-4" onSubmit={e => {
            e.preventDefault();
            if (session && puesto.trim() && cedula.trim() && !checkpoint.isPending) checkpoint.mutate(cedula);
          }}>
            <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end">
              <div className="space-y-1"><Label htmlFor="party-session">Fiesta</Label>
                <Select value={session} disabled={checkpoint.isPending} onValueChange={value => { setSession(value); clearCheck(); }}>
                  <SelectTrigger id="party-session"><SelectValue placeholder="Selecciona la fiesta" /></SelectTrigger>
                  <SelectContent>{sessions.data.map(slot => (
                    <SelectItem key={slot.id} value={slot.id}>{slot.event_name} · {slot.session_date} · {slot.starts_at.slice(0, 5)}–{slot.ends_at.slice(0, 5)}</SelectItem>
                  ))}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label htmlFor="party-station">Puesto</Label><Input id="party-station" value={puesto} maxLength={100} disabled={checkpoint.isPending} onChange={e => setPuesto(e.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="party-document">Cédula</Label><Input ref={documentInput} id="party-document" inputMode="numeric" autoComplete="off" required value={cedula} readOnly={checkpoint.isPending} onChange={e => setCedula(e.target.value)} /></div>
              <Button type="submit" disabled={!session || !puesto.trim() || !cedula.trim() || checkpoint.isPending}><LogIn className="mr-2 h-4 w-4" />{checkpoint.isPending ? "Validando..." : "Registrar entrada"}</Button>
            </div>
            {!checkpoint.isPending && checkpoint.error && <p role="alert" className="text-sm text-destructive">{checkpoint.error.message}</p>}
            {!cedula && checkpoint.data && (
              <div role="status" className="rounded-md border border-success/40 bg-success/10 p-3">
                <p className="font-semibold text-success">Entrada autorizada · {checkpoint.data.nombre}</p>
                <p className="text-sm">Coloca la banda.</p>
              </div>
            )}
            {admin && <details className="text-sm">
              <summary className="w-fit cursor-pointer">Excepción de horario</summary>
              <div className="mt-2 max-w-lg space-y-1"><Label htmlFor="party-reason">Motivo</Label>
                <Input id="party-reason" value={motivo} maxLength={255} disabled={checkpoint.isPending} onChange={e => setMotivo(e.target.value)} />
              </div>
            </details>}
          </form>
        )}
      </CardContent>
    </Card>
  );
}
