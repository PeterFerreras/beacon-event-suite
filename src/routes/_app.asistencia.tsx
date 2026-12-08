import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogIn, LogOut, Search, UserCheck, Users, UserX } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { LazyCedulaQrScanner } from "@/components/common/LazyCedulaQrScanner";
import { GuestPassDetails } from "@/components/events/GuestPassDetails";
import { PartyAccess } from "@/components/events/PartyAccess";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiClient, type Guest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { eventDay, passCodeFromQr } from "@/lib/event-attendance";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/asistencia")({
  head: () => ({ meta: [{ title: "Asistencia - G-Visitantes" }] }),
  component: Asistencia,
});

function Asistencia() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const events = useQuery({ queryKey: ["events"], queryFn: apiClient.events });
  const [eventId, setEventId] = useState("");
  const [date, setDate] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [search, setSearch] = useState("");
  const [scanResult, setScanResult] = useState<{ guest: Guest; day: string } | null>(null);
  const event = events.data?.find((item) => item.id === eventId) ?? events.data?.[0];
  const id = event?.id ?? "";
  const day = eventDay(event, date);
  const scannedGuest =
    scanResult?.guest.eventoId === id && scanResult.day === day ? scanResult.guest : null;
  const sessions = event?.sesiones.filter((session) => session.dia === day) ?? [];
  const session = sessions.find((item) => item.id === sessionId);
  const canRecord = can("attendance.manage") && !!event && event.estado !== "finalizado";
  const query = useQuery({
    queryKey: ["guests", id, day],
    queryFn: () => apiClient.guests(id, day),
    enabled: !!id,
  });
  const guests = query.data ?? [];
  const term = search.trim().toLowerCase();
  const list = guests.filter(
    (guest) =>
      guest.nombre.toLowerCase().includes(term) || guest.cedula.toLowerCase().includes(term),
  );
  const confirmed = guests.filter((guest) => guest.confirmacion === "aceptado");
  const movement = useMutation({
    mutationFn: async ({ guest, entry }: { guest: Guest; entry: boolean }) => {
      if (entry) await apiClient.checkInGuest(guest.id, session?.id, day);
      else await apiClient.checkOutGuest(guest.id, session?.id, day);
    },
    onSuccess: (_, { guest, entry }) => {
      void queryClient.invalidateQueries({ queryKey: ["guests", guest.eventoId] });
      void queryClient.invalidateQueries({ queryKey: ["event", guest.eventoId] });
      void queryClient.invalidateQueries({ queryKey: ["events"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(entry ? "Entrada registrada" : "Salida registrada");
      setScanResult(null);
    },
    onError: (error) => toast.error(error.message),
  });

  async function scan(raw: string) {
    const code = passCodeFromQr(raw);
    if (code) {
      setScanResult({ guest: await apiClient.scanPass(id, code, day), day });
      return true;
    }
    let guestId = raw.trim();
    let document = raw.trim();
    try {
      const badge = JSON.parse(raw);
      guestId = String(badge?.id ?? badge?.guestId ?? "");
      document = String(badge?.cedula ?? "");
    } catch {
      // The scanner also accepts older labels containing a raw ID or document.
    }
    const normalize = (value: string) => value.replace(/[^a-z0-9]/gi, "").toUpperCase();
    const guest = guests.find(
      (item) => item.id === guestId || (document && normalize(item.cedula) === normalize(document)),
    );
    if (!guest) return false;
    setScanResult({ guest, day });
    return true;
  }

  async function lookUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("pass") ?? "");
    try {
      if (!(await scan(value))) toast.error("No se encontró el invitado en este evento.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo consultar el pase.");
    }
  }

  return (
    <div>
      <PageHeader
        title="Registro de asistencia"
        subtitle="Consulta la asistencia de cada día y registra entradas y salidas."
      />
      <PartyAccess events={events.data ?? []} />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Confirmados" value={confirmed.length} icon={Users} />
        <StatCard
          label="Registraron entrada"
          value={guests.filter((guest) => guest.llegada).length}
          icon={UserCheck}
          accent
        />
        <StatCard
          label="Ausentes"
          value={confirmed.filter((guest) => !guest.llegada).length}
          icon={UserX}
        />
      </div>
      <Card className="mt-6 overflow-hidden border-t-2 border-t-primary">
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="attendance-event">Evento</Label>
              <Select
                value={id}
                onValueChange={(value) => {
                  setEventId(value);
                  setDate("");
                  setSessionId("");
                }}
              >
                <SelectTrigger id="attendance-event">
                  <SelectValue placeholder="Seleccionar evento" />
                </SelectTrigger>
                <SelectContent>
                  {events.data?.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="attendance-day">Día</Label>
              <Input
                id="attendance-day"
                type="date"
                disabled={!event}
                min={event?.fechaInicio}
                max={event?.fechaFin}
                value={event ? day : ""}
                onChange={(change) => {
                  setDate(change.target.value);
                  setSessionId("");
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="attendance-session">Sesión del movimiento</Label>
              <Select
                value={session?.id ?? "day"}
                onValueChange={setSessionId}
                disabled={!sessions.length}
              >
                <SelectTrigger id="attendance-session">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="day">Sin sesión</SelectItem>
                  {sessions.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.nombre} ({item.inicio}–{item.fin})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {event && can("attendance.manage") && (
              <LazyCedulaQrScanner
                onRawScan={scan}
                onScan={async ({ cedula }) => {
                  if (!(await scan(cedula)))
                    throw new Error("No se encontró el invitado en este evento.");
                }}
                buttonLabel="Escanear QR"
              />
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Buscar invitado"
                value={search}
                onChange={(change) => setSearch(change.target.value)}
                placeholder="Buscar por nombre o documento"
                className="pl-9"
              />
            </div>
            {event && can("attendance.manage") && (
              <form onSubmit={lookUp} className="flex min-w-56 flex-1 gap-2">
                <Input
                  name="pass"
                  aria-label="Código de validación"
                  placeholder="Código de validación"
                  required
                />
                <Button type="submit" variant="outline">
                  Consultar pase
                </Button>
              </form>
            )}
          </div>
          {(query.error || events.error) && (
            <p role="alert" className="text-sm text-destructive">
              {(query.error ?? events.error)?.message}
            </p>
          )}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invitado</TableHead>
                <TableHead>Institución</TableHead>
                <TableHead>Confirmación</TableHead>
                <TableHead>Estado del día</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!list.length && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                    {query.isLoading || events.isPending
                      ? "Cargando asistencia..."
                      : "No hay invitados para mostrar."}
                  </TableCell>
                </TableRow>
              )}
              {list.map((guest) => (
                <TableRow key={guest.id}>
                  <TableCell>
                    <div className="font-medium">{guest.nombre}</div>
                    <div className="text-xs text-muted-foreground">{guest.cedula}</div>
                  </TableCell>
                  <TableCell>{guest.institucion}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{guest.confirmacion}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={guest.llegada && !guest.salida ? "default" : "outline"}>
                      {guest.salida ? "Salió" : guest.llegada ? "Presente" : "Sin entrada"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!canRecord || !!guest.llegada || movement.isPending}
                        onClick={() => movement.mutate({ guest, entry: true })}
                      >
                        <LogIn /> Entrada
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={
                          !canRecord || !guest.llegada || !!guest.salida || movement.isPending
                        }
                        onClick={() => movement.mutate({ guest, entry: false })}
                      >
                        <LogOut /> Salida
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Dialog open={!!scannedGuest} onOpenChange={(open) => !open && setScanResult(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pase del invitado</DialogTitle>
            <DialogDescription>Asistencia del {day}</DialogDescription>
          </DialogHeader>
          {scannedGuest && <GuestPassDetails guest={scannedGuest} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setScanResult(null)}>
              Cerrar
            </Button>
            {canRecord && scannedGuest && !scannedGuest.salida && (
              <Button
                disabled={movement.isPending}
                onClick={() =>
                  movement.mutate({ guest: scannedGuest, entry: !scannedGuest.llegada })
                }
              >
                {scannedGuest.llegada ? "Registrar salida" : "Registrar entrada"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
