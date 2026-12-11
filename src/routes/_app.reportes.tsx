import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarCheck, CheckCircle2, FileSpreadsheet, FileText, Users, XCircle, Newspaper } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiClient } from "@/lib/api";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/reportes")({
  head: () => ({ meta: [{ title: "Reportes - G-Visitantes" }] }),
  component: Reportes,
});

const reportes = [
  { key: "visitantes", label: "Visitantes", desc: "Historial completo de visitas registradas.", icon: Users },
  { key: "asistencia", label: "Asistencia por evento", desc: "Registro de asistencia del evento seleccionado.", icon: CalendarCheck },
  { key: "confirmados", label: "Confirmados", desc: "Invitados confirmados del evento seleccionado.", icon: CheckCircle2 },
  { key: "prensa", label: "Personal de prensa", desc: "Listado exclusivo de prensa para entregar al equipo del evento.", icon: Newspaper },
  { key: "ausentes", label: "Ausentes", desc: "Invitados confirmados del evento seleccionado que no asistieron.", icon: XCircle },
];

function Reportes() {
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [eventId, setEventId] = useState("");
  const events = useQuery({ queryKey: ["events"], queryFn: apiClient.events });
  const selectedEvent = events.data?.find((event) => event.id === eventId);

  async function generateReport(key: string, format: "xlsx" | "pdf", label: string) {
    if (key !== "visitantes" && !selectedEvent) {
      toast.error("Seleccione un evento para generar el reporte.");
      return;
    }
    const id = `${key}-${format}`;
    setLoadingKey(id);
    try {
      await apiClient.downloadReport(key, format, key === "visitantes" ? undefined : selectedEvent?.id);
      toast.success(`${label} generado correctamente`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo generar el reporte");
    } finally {
      setLoadingKey(null);
    }
  }

  return (
    <div>
      <PageHeader title="Reportes" subtitle="Genere reportes de un evento o del historial general de visitantes." />
      <Card className="mb-4">
        <CardContent className="space-y-2 p-4">
          <Label htmlFor="report-event">Evento para reportes de invitados</Label>
          <Select value={selectedEvent?.id ?? ""} onValueChange={setEventId} disabled={events.isPending || events.isError || !events.data?.length || loadingKey !== null}>
            <SelectTrigger id="report-event" className="max-w-xl">
              <SelectValue placeholder={events.isPending ? "Cargando eventos..." : "Seleccione un evento"} />
            </SelectTrigger>
            <SelectContent>
              {events.data?.map((event) => (
                <SelectItem key={event.id} value={event.id}>
                  {event.nombre} — {event.fechaInicio}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {events.isError ? (
            <p role="alert" className="text-sm text-destructive">No se pudieron cargar los eventos. <button type="button" className="underline" onClick={() => void events.refetch()}>Reintentar</button></p>
          ) : !events.isPending && !events.data?.length ? (
            <p className="text-sm text-muted-foreground">No hay eventos disponibles.</p>
          ) : (
            <p className="text-sm text-muted-foreground">La selección aplica a asistencia, confirmados, ausentes y prensa. Visitantes conserva su historial general.</p>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {reportes.map((r) => (
          <Card key={r.key} className="overflow-hidden border-t-2 border-t-primary transition-shadow hover:shadow-md">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius)] bg-primary/10 text-primary">
                  <r.icon className="h-5 w-5" />
                </div>
                <div>
                  <CardTitle className="font-display text-lg text-foreground">{r.label}</CardTitle>
                  <p className="mt-0.5 text-xs text-muted-foreground">{r.desc}</p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="flex-1"
                disabled={loadingKey !== null || (r.key !== "visitantes" && !selectedEvent)}
                onClick={() => generateReport(r.key, "xlsx", r.label)}
              >
                <FileSpreadsheet className="mr-1 h-4 w-4" />
                Excel (.xlsx)
              </Button>
              <Button
                size="sm"
                className="flex-1 bg-accent text-accent-foreground hover:opacity-90"
                disabled={loadingKey !== null || (r.key !== "visitantes" && !selectedEvent)}
                onClick={() => generateReport(r.key, "pdf", r.label)}
              >
                <FileText className="mr-1 h-4 w-4" />
                PDF
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
