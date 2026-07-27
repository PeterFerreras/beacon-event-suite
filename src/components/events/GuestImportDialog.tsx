import { useMemo, useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { apiClient, type EventItem, type GuestImportRow, type GuestImportResult } from "@/lib/api";
import { toast } from "sonner";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  events: EventItem[];
  onEventChange: (eventId: string) => void;
  onImported: (result: GuestImportResult) => void;
};

const aliases: Record<string, keyof GuestImportRow> = {
  nombre: "nombre",
  "nombre completo": "nombre",
  cedula: "cedula",
  cédula: "cedula",
  documento: "cedula",
  cargo: "cargo",
  institucion: "institucion",
  institución: "institucion",
  correo: "correo",
  email: "correo",
  tipo: "tipo",
  confirmacion: "confirmacion",
  confirmación: "confirmacion",
};

function parseCsvLine(line: string, separator: string) {
  const cells: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (char === separator && !quoted) {
      cells.push(value.trim());
      value = "";
    } else value += char;
  }
  cells.push(value.trim());
  return cells;
}

function parseCsv(text: string): GuestImportRow[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim());
  if (lines.length < 2)
    throw new Error("El archivo debe incluir encabezados y al menos un invitado.");
  const separator =
    (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const headers = parseCsvLine(lines[0], separator).map(
    (header) => aliases[header.trim().toLowerCase()] ?? null,
  );
  if (!headers.includes("nombre") || !headers.includes("cedula")) {
    throw new Error('El CSV debe contener las columnas "nombre" y "cedula".');
  }
  return lines.slice(1).map((line) => {
    const cells = parseCsvLine(line, separator);
    return headers.reduce<GuestImportRow>(
      (row, key, index) => {
        if (key) row[key] = cells[index] ?? "";
        return row;
      },
      { nombre: "", cedula: "" },
    );
  });
}

export function GuestImportDialog({
  open,
  onOpenChange,
  eventId,
  events,
  onEventChange,
  onImported,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<GuestImportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const preview = useMemo(() => rows.slice(0, 5), [rows]);
  const selectedEvent = events.find((event) => event.id === eventId);

  function reset() {
    setFileName("");
    setRows([]);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function chooseFile(file?: File) {
    reset();
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      toast.error("Seleccione un archivo CSV.");
      return;
    }
    if (file.size > 2_000_000) {
      toast.error("El archivo supera el límite de 2 MB.");
      return;
    }
    try {
      const parsed = parseCsv(await file.text());
      if (parsed.length > 1000) throw new Error("Se permiten hasta 1,000 invitados por archivo.");
      setRows(parsed);
      setFileName(file.name);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo leer el archivo.");
    }
  }

  function downloadTemplate() {
    const content =
      "\uFEFFnombre,cedula,cargo,institucion,correo,tipo,confirmacion\r\n" +
      "Ana Pérez,00112345678,Directora,Institución Ejemplo,ana@ejemplo.com,VIP,pendiente\r\n";
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "plantilla-invitados.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importRows() {
    if (!eventId) {
      toast.error("Seleccione el evento al que se importarán los invitados.");
      return;
    }
    setLoading(true);
    try {
      const result = await apiClient.importGuests(eventId, rows);
      onImported(result);
      if (result.importados) toast.success(`${result.importados} invitados importados.`);
      if (result.omitidos) toast.warning(`${result.omitidos} filas fueron omitidas.`);
      reset();
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo importar la lista.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar lista de invitados</DialogTitle>
          <DialogDescription>
            Seleccione el evento exacto al que pertenecerá esta lista.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div>
            <Label htmlFor="guest-import-event">Evento de destino</Label>
            <select
              id="guest-import-event"
              className="mt-1.5 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20"
              value={eventId}
              onChange={(event) => onEventChange(event.target.value)}
              required
            >
              <option value="">Seleccione un evento</option>
              {events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.nombre} — {event.fechaInicio} — {event.lugar}
                </option>
              ))}
            </select>
            {selectedEvent && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                La lista se importará únicamente a {selectedEvent.nombre}.
              </p>
            )}
          </div>
          <div className="rounded-md border bg-muted/30 p-3 text-sm">
            Columnas requeridas: <strong>nombre, cedula</strong>. Opcionales: cargo, institucion,
            correo, tipo y confirmacion.
          </div>
          <div>
            <Label htmlFor="guest-import-file">Archivo CSV</Label>
            <Input
              ref={inputRef}
              id="guest-import-file"
              className="mt-1.5"
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => chooseFile(event.target.files?.[0])}
            />
          </div>
          {rows.length > 0 && (
            <div className="rounded-md border p-3 text-sm">
              <div className="mb-2 flex items-center gap-2 font-medium">
                <FileSpreadsheet className="h-4 w-4" /> {fileName} · {rows.length} filas
              </div>
              <div className="max-h-36 overflow-auto text-xs text-muted-foreground">
                {preview.map((row, index) => (
                  <div key={`${row.cedula}-${index}`} className="border-t py-1.5">
                    {row.nombre || "(sin nombre)"} · {row.cedula || "(sin documento)"} ·{" "}
                    {row.institucion || "Sin institución"}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="ghost" onClick={downloadTemplate}>
            <Download className="mr-2 h-4 w-4" /> Descargar plantilla
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={importRows}
              disabled={!eventId || !rows.length || loading}
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="mr-2 h-4 w-4" />
              )}
              Importar {rows.length || ""}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
