import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, type KeyboardEvent, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Clock,
  FileSpreadsheet,
  Loader2,
  LogIn,
  LogOut,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Upload,
  X,
} from "lucide-react";
import * as XLSX from "xlsx";
import { PageHeader } from "@/components/common/PageHeader";
import { BadgePrintModal, type BadgeData } from "@/components/labels/BadgePrintModal";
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
import { apiClient, type GuestConfirmation, type GuestImportRow } from "@/lib/api";
import { eventDay } from "@/lib/event-attendance";
import { matchesGuestSearch } from "@/lib/guest-search";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/invitados")({
  head: () => ({ meta: [{ title: "Invitados - G-Visitantes" }] }),
  component: Invitados,
});

const confBadge: Record<GuestConfirmation, string> = {
  aceptado: "bg-success/15 text-success",
  tentativo: "bg-accent/15 text-accent",
  rechazado: "bg-destructive/10 text-destructive",
  pendiente: "bg-muted text-muted-foreground",
};

const emptyGuestForm = {
  nombre: "",
  cedula: "",
  cargo: "",
  institucion: "",
  correo: "",
  telefono: "",
  tipo: "Estandar",
  confirmacion: "pendiente" as GuestConfirmation,
};
const GUESTS_PER_PAGE = 50;

const importableFields = ["nombre", "cedula", "cargo", "institucion", "telefono", "correo", "tipo", "confirmacion"] as const;
type ImportableField = (typeof importableFields)[number];

type ImportPreview = {
  rows: GuestImportRow[];
  columns: Partial<Record<ImportableField, string>>;
  ignored: string[];
  sheets: string[];
};

const headerAliases: Record<ImportableField, string[]> = {
  nombre: ["nombre", "nombres", "nombre completo", "invitado", "persona"],
  cedula: ["cedula", "cedula documento", "documento", "identificacion", "identidad", "dni"],
  cargo: ["cargo", "puesto", "posicion", "funcion"],
  institucion: ["institucion", "institucion empresa", "empresa", "entidad", "organizacion"],
  telefono: ["telefono", "tel", "celular", "movil", "contacto"],
  correo: ["correo", "email", "e mail", "correo electronico"],
  tipo: ["tipo", "categoria", "tipo invitado"],
  confirmacion: ["confirmacion", "estado", "estatus"],
};

function normalizeHeader(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .toLowerCase();
}

function mapHeader(value: unknown): ImportableField | null {
  const normalized = normalizeHeader(value);
  if (!normalized) return null;
  const entry = importableFields.find((field) => headerAliases[field].includes(normalized));
  return entry ?? null;
}

function normalizeConfirmation(value: unknown): GuestConfirmation | undefined {
  const normalized = normalizeHeader(value);
  if (!normalized) return undefined;
  if (["aceptado", "aceptada", "confirmado", "confirmada", "si"].includes(normalized)) return "aceptado";
  if (["tentativo", "tentativa"].includes(normalized)) return "tentativo";
  if (["rechazado", "rechazada", "no"].includes(normalized)) return "rechazado";
  if (["pendiente"].includes(normalized)) return "pendiente";
  return undefined;
}

function cellText(value: unknown) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

async function parseGuestWorkbook(file: File): Promise<ImportPreview> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", cellDates: false });
  const rows: GuestImportRow[] = [];
  const columns: Partial<Record<ImportableField, string>> = {};
  const ignored = new Set<string>();
  const sheets: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: false });
    const headerIndex = matrix.findIndex((row) => row.some((cell) => mapHeader(cell)));
    if (headerIndex < 0) continue;
    sheets.push(sheetName);
    const headers = matrix[headerIndex];
    const indexes = new Map<number, ImportableField>();
    headers.forEach((header, index) => {
      const field = mapHeader(header);
      const label = cellText(header);
      if (field) {
        indexes.set(index, field);
        columns[field] = label || field;
      } else if (label) {
        ignored.add(label);
      }
    });

    for (const row of matrix.slice(headerIndex + 1)) {
      const item: GuestImportRow = { nombre: "", cedula: "" };
      indexes.forEach((field, index) => {
        const value = cellText(row[index]);
        if (!value) return;
        if (field === "confirmacion") {
          const confirmation = normalizeConfirmation(value);
          if (confirmation) item.confirmacion = confirmation;
          return;
        }
        item[field] = value;
      });
      if (item.nombre || item.cedula) rows.push(item);
    }
  }

  return { rows, columns, ignored: Array.from(ignored), sheets };
}

function Invitados() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { data: events = [] } = useQuery({ queryKey: ["events"], queryFn: apiClient.events });
  const [evId, setEvId] = useState("");
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState("todos");
  const [date, setDate] = useState("");
  const [confirmationFilter, setConfirmationFilter] = useState("all");
  const [attendanceFilter, setAttendanceFilter] = useState("all");
  const [exporting, setExporting] = useState(false);
  const [badge, setBadge] = useState<BadgeData | null>(null);
  const [badgeOpen, setBadgeOpen] = useState(false);
  const [guestOpen, setGuestOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importEventId, setImportEventId] = useState("");
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importFileName, setImportFileName] = useState("");
  const [importError, setImportError] = useState("");
  const [parsingImport, setParsingImport] = useState(false);
  const [guestForm, setGuestForm] = useState(emptyGuestForm);
  const [buscandoPadron, setBuscandoPadron] = useState(false);
  const [page, setPage] = useState(1);
  const ev = events.find((e) => e.id === evId);
  const day = eventDay(ev, date);
  const importEvent = events.find((e) => e.id === importEventId);

  const { data: guestList = [], isLoading, isFetching, error: guestError, refetch } = useQuery({
    queryKey: ["guests", evId, day],
    queryFn: () => apiClient.guests(evId, day),
    enabled: !!evId,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!evId && events[0]) setEvId(events[0].id);
  }, [evId, events]);

  useEffect(() => {
    if (!importEventId && evId) setImportEventId(evId);
  }, [evId, importEventId]);

  function invalidateGuests() {
    queryClient.invalidateQueries({ queryKey: ["guests", evId] });
    queryClient.invalidateQueries({ queryKey: ["events"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }

  const createGuest = useMutation({
    mutationFn: () =>
      apiClient.createGuest(evId, {
        ...guestForm,
        cedula: guestForm.cedula.replace(/\D/g, ""),
      }),
    onSuccess: () => {
      invalidateGuests();
      setGuestOpen(false);
      setGuestForm(emptyGuestForm);
      toast.success("Invitado registrado en el evento");
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "No se pudo registrar el invitado"),
  });

  const importGuests = useMutation({
    mutationFn: () => apiClient.importGuests(importEventId, importPreview?.rows ?? []),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["guests", importEventId] });
      queryClient.invalidateQueries({ queryKey: ["events"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      if (importEventId === evId) queryClient.invalidateQueries({ queryKey: ["guests", evId] });
      setEvId(importEventId);
      setImportOpen(false);
      setImportPreview(null);
      setImportFileName("");
      toast.success(`Importacion completada: ${result.importados} agregados, ${result.omitidos} omitidos`);
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "No se pudo importar el archivo"),
  });

  const updateConfirmation = useMutation({
    mutationFn: ({ id, confirmacion }: { id: string; confirmacion: GuestConfirmation }) =>
      apiClient.updateConfirmation(id, confirmacion),
    onSuccess: () => {
      invalidateGuests();
      toast.success("Confirmacion actualizada");
    },
  });

  const checkIn = useMutation({
    mutationFn: (id: string) => apiClient.checkInGuest(id, undefined, day),
    onSuccess: () => {
      invalidateGuests();
      toast.success("Llegada registrada");
    },
    onError: (error) => toast.error(error.message),
  });

  const typeOptions = useMemo(() => Array.from(new Set(guestList.map(g => g.tipo))).filter(Boolean).sort(), [guestList]);
  const list = useMemo(() => {
    return guestList.filter(guest => matchesGuestSearch(guest, q) &&
      (typeFilter === "todos" || (typeFilter === "Prensa" ? guest.esPrensa || guest.tipo === "Prensa" : guest.tipo === typeFilter)) &&
      (confirmationFilter === "all" || guest.confirmacion === confirmationFilter) &&
      (attendanceFilter === "all" || (attendanceFilter === "presente" && !!guest.llegada && !guest.salida) || (attendanceFilter === "asistio" && !!guest.llegada) || (attendanceFilter === "salida" && !!guest.salida) || (attendanceFilter === "sin_entrada" && !guest.llegada)));
  }, [guestList, q, typeFilter, confirmationFilter, attendanceFilter]);
  const checkOut = useMutation({
    mutationFn: (id: string) => apiClient.checkOutGuest(id, undefined, day),
    onSuccess: () => { invalidateGuests(); toast.success("Salida registrada"); },
    onError: (error) => toast.error(error.message),
  });
  useEffect(() => { setTypeFilter("todos"); setDate(""); setConfirmationFilter("all"); setAttendanceFilter("all"); }, [evId]);
  async function exportList(format: "pdf" | "xlsx") {
    if (!evId || !can("reports.view")) return;
    setExporting(true);
    try {
      await apiClient.downloadReport("asistencia", format, evId, {dia: day, categoria: typeFilter === "todos" ? "" : typeFilter, confirmacion: confirmationFilter === "all" ? "" : confirmationFilter, asistencia: attendanceFilter === "all" ? "" : attendanceFilter, q});
      toast.success("Listado generado");
    } catch (error) { toast.error(error instanceof Error ? error.message : "No se pudo generar el listado"); }
    finally { setExporting(false); }
  }
  const totalPages = Math.max(1, Math.ceil(list.length / GUESTS_PER_PAGE));
  const pagedList = useMemo(
    () => list.slice((page - 1) * GUESTS_PER_PAGE, page * GUESTS_PER_PAGE),
    [list, page],
  );

  useEffect(() => {
    setPage(1);
  }, [evId, day, q, typeFilter, confirmationFilter, attendanceFilter]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);


  function setGuestField(field: keyof typeof guestForm, value: string) {
    setGuestForm((current) => ({ ...current, [field]: value }));
  }

  async function consultarPadron() {
    const cedula = guestForm.cedula.replace(/\D/g, "");
    if (cedula.length !== 11) {
      toast.error("Digite una cedula valida de 11 digitos");
      return;
    }
    setBuscandoPadron(true);
    try {
      const persona = await apiClient.padronBuscar(cedula);
      setGuestForm((current) => ({
        ...current,
        cedula,
        nombre: persona.nombre || current.nombre,
      }));
      toast.success("Datos cargados desde el padron");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se encontro en padron");
    } finally {
      setBuscandoPadron(false);
    }
  }

  function handleCedulaKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    consultarPadron();
  }

  async function handleImportFile(file: File | null) {
    setImportError("");
    setImportPreview(null);
    setImportFileName(file?.name ?? "");
    if (!file) return;
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      setImportError("Seleccione un archivo de Excel o CSV valido.");
      return;
    }
    setParsingImport(true);
    try {
      const preview = await parseGuestWorkbook(file);
      if (!preview.rows.length) {
        setImportError("No se encontraron filas con datos de invitados en el archivo.");
        return;
      }
      if (!preview.columns.nombre || !preview.columns.cedula) {
        setImportError("El archivo debe tener al menos columnas de nombre y cedula/documento.");
        return;
      }
      setImportPreview(preview);
    } catch {
      setImportError("No se pudo leer el archivo. Verifique que sea un Excel valido.");
    } finally {
      setParsingImport(false);
    }
  }

  function openImportDialog() {
    setImportEventId(evId || events[0]?.id || "");
    setImportPreview(null);
    setImportFileName("");
    setImportError("");
    setImportOpen(true);
  }

  function submitImport() {
    if (!importEventId) {
      toast.error("Seleccione el evento para importar los invitados");
      return;
    }
    if (!importPreview?.rows.length) {
      toast.error("Seleccione un archivo con invitados validos");
      return;
    }
    importGuests.mutate();
  }

  function submitGuest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!evId) {
      toast.error("Seleccione el evento antes de registrar el invitado");
      return;
    }
    if (!guestForm.nombre.trim() || !guestForm.cedula.trim()) {
      toast.error("Nombre y cedula son obligatorios");
      return;
    }
    createGuest.mutate();
  }

  return (
    <div>
      <PageHeader
        title="Invitados"
        subtitle="Administre confirmaciones tipo Outlook e imprima etiquetas de invitados."
        actions={
          <>
            <Button variant="outline" onClick={() => refetch()} disabled={!evId || isFetching}>
              <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Actualizar
            </Button>
            <Button
              variant="outline"
              onClick={openImportDialog}
              disabled={!evId || !can("guests.import")}
            >
              <Upload className="mr-2 h-4 w-4" /> Importar
            </Button>
            <Button
              className="bg-accent text-accent-foreground hover:opacity-90"
              onClick={() => setGuestOpen(true)}
              disabled={!evId || !can("guests.create")}
            >
              <Plus className="mr-2 h-4 w-4" /> Agregar invitado
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden border-t-2 border-t-primary">
        <CardContent className="p-4 sm:p-5">
          <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,280px)_minmax(0,1fr)_minmax(0,180px)]">
            <Select value={evId} onValueChange={setEvId}>
              <SelectTrigger>
                <SelectValue placeholder="Seleccione evento" />
              </SelectTrigger>
              <SelectContent>
                {events.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                maxLength={120}
                placeholder="Buscar por nombre, documento o teléfono..."
                className="pl-9"
              />
            </div>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger aria-label="Filtrar por tipo de invitado"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los tipos</SelectItem>
                <SelectItem value="Prensa">Prensa</SelectItem>
                {typeOptions.filter(type => type !== "Prensa").map(type => <SelectItem key={type} value={type}>{type}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="space-y-1"><Label htmlFor="guest-day">Día del evento</Label><Input id="guest-day" type="date" min={ev?.fechaInicio} max={ev?.fechaFin} value={ev ? day : ""} disabled={!ev} onChange={e=>setDate(e.target.value)}/></div>
            <div className="space-y-1"><Label>Confirmación</Label><Select value={confirmationFilter} onValueChange={setConfirmationFilter}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Todas</SelectItem><SelectItem value="aceptado">Confirmado</SelectItem><SelectItem value="pendiente">Pendiente</SelectItem><SelectItem value="tentativo">Tentativo</SelectItem><SelectItem value="rechazado">Rechazado</SelectItem></SelectContent></Select></div>
            <div className="space-y-1"><Label>Asistencia del día</Label><Select value={attendanceFilter} onValueChange={setAttendanceFilter}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Todos</SelectItem><SelectItem value="asistio">Con entrada</SelectItem><SelectItem value="presente">Sin salida registrada</SelectItem><SelectItem value="salida">Con salida</SelectItem><SelectItem value="sin_entrada">Sin entrada registrada</SelectItem></SelectContent></Select></div>
          </div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground">{list.length} registros · {day}</span>
            {can("reports.view") && <div className="flex gap-2"><Button size="sm" variant="outline" disabled={!evId||exporting||isLoading} onClick={()=>void exportList("xlsx")}><FileSpreadsheet className="mr-2 h-4 w-4"/>Excel filtrado</Button><Button size="sm" variant="outline" disabled={!evId||exporting||isLoading} onClick={()=>void exportList("pdf")}><Printer className="mr-2 h-4 w-4"/>PDF para imprimir</Button></div>}
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invitado</TableHead>
                <TableHead>Cedula</TableHead>
                <TableHead>Institucion</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Confirmacion</TableHead>
                <TableHead>Entrada / salida</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {guestError && (
                <TableRow>
                  <TableCell colSpan={7} role="alert" className="py-6 text-center text-destructive">
                    No se pudo actualizar la lista: {guestError.message}
                  </TableCell>
                </TableRow>
              )}
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                    Cargando invitados...
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && !guestError && list.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                    {q.trim() || typeFilter !== "todos" || confirmationFilter !== "all" || attendanceFilter !== "all" ? "No hay invitados que coincidan con los filtros." : "No hay invitados registrados en este evento."}
                  </TableCell>
                </TableRow>
              )}
              {pagedList.map((g) => (
                <TableRow key={g.id}>
                  <TableCell>
                    <div className="font-medium text-foreground">{g.nombre}</div>
                    <div className="text-xs text-muted-foreground">{g.cargo}</div>
                    {g.telefono && <div className="text-xs text-muted-foreground">{g.telefono}</div>}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{g.cedula}</TableCell>
                  <TableCell className="text-sm">{g.institucion}</TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={
                        g.tipo === "VIP" ? "border-accent/40 bg-accent/10 text-accent" : ""
                      }
                    >
                      {g.tipo}
                    </Badge>
                    {g.esPrensa && g.tipo !== "Prensa" && <Badge variant="outline" className="ml-1">Prensa</Badge>}
                  </TableCell>
                  <TableCell>
                      <div className="flex items-center gap-1">
                        <Badge className={confBadge[g.confirmacion]}>{g.confirmacion}</Badge>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          disabled={!can("guests.edit")}
                          onClick={() =>
                            updateConfirmation.mutate({ id: g.id, confirmacion: "aceptado" })
                          }
                        >
                          <Check className="h-3 w-3" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          disabled={!can("guests.edit")}
                          onClick={() =>
                            updateConfirmation.mutate({ id: g.id, confirmacion: "tentativo" })
                          }
                        >
                          <Clock className="h-3 w-3" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          disabled={!can("guests.edit")}
                          onClick={() =>
                            updateConfirmation.mutate({ id: g.id, confirmacion: "rechazado" })
                          }
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                  </TableCell>
                  <TableCell className="text-sm"><div>{g.llegada?.slice(11) ?? "—"}</div>{g.salida && <div className="text-xs text-muted-foreground">Salida: {g.salida.slice(11)}</div>}</TableCell>
                  <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Registrar entrada"
                          disabled={!can("attendance.manage") || ev?.estado === "finalizado" || !!g.llegada || checkIn.isPending || checkOut.isPending}
                          onClick={() => checkIn.mutate(g.id)}
                        >
                          <LogIn className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="ghost" title="Registrar salida" disabled={!can("attendance.manage") || ev?.estado === "finalizado" || !g.llegada || !!g.salida || checkIn.isPending || checkOut.isPending} onClick={() => checkOut.mutate(g.id)}><LogOut className="h-4 w-4" /></Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setBadge({
                              id: g.id,
                              cedula: g.cedula,
                              nombre: g.nombre,
                              cargo: g.esPrensa ? g.funcionPrensa ?? g.cargo : g.cargo,
                              institucion: g.esPrensa ? g.medioPrensa ?? g.institucion : g.institucion,
                              evento: ev?.nombre,
                              tipo: g.tipo,
                              esPrensa: g.esPrensa,
                            });
                            setBadgeOpen(true);
                          }}
                        >
                          <Printer className="h-4 w-4" />
                        </Button>
                      </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!isLoading && list.length > GUESTS_PER_PAGE && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <p className="text-sm text-muted-foreground">
                Mostrando {(page - 1) * GUESTS_PER_PAGE + 1}–
                {Math.min(page * GUESTS_PER_PAGE, list.length)} de {list.length} invitados
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page === 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Anterior
                </Button>
                <span className="text-sm">
                  Página {page} de {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page === totalPages}
                  onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Importar invitados</DialogTitle>
            <DialogDescription>
              Cargue un archivo de Excel y seleccione el evento al que se agregaran los invitados.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-5">
            <div>
              <Label>Evento destino</Label>
              <Select value={importEventId} onValueChange={setImportEventId}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="Seleccione evento" />
                </SelectTrigger>
                <SelectContent>
                  {events.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-[var(--radius)] border border-dashed border-primary/40 bg-primary/5 px-6 py-8 text-center transition hover:bg-primary/10">
              <FileSpreadsheet className="mb-3 h-9 w-9 text-primary" />
              <span className="text-sm font-semibold text-foreground">
                {importFileName || "Seleccione un archivo Excel"}
              </span>
              <span className="mt-1 text-xs text-muted-foreground">
                Se aceptan .xlsx, .xls o .csv. Las columnas no reconocidas se omiten.
              </span>
              <Input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="sr-only"
                onChange={(event) => handleImportFile(event.target.files?.[0] ?? null)}
              />
            </label>

            {parsingImport && (
              <div className="flex items-center gap-2 rounded-[var(--radius)] border bg-card px-4 py-3 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Leyendo archivo...
              </div>
            )}

            {importError && (
              <div className="rounded-[var(--radius)] border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {importError}
              </div>
            )}

            {importPreview && (
              <div className="grid gap-4 rounded-[var(--radius)] border bg-card p-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <div className="text-xs uppercase tracking-widest text-muted-foreground">Evento</div>
                    <div className="mt-1 font-medium">{importEvent?.nombre ?? "Sin seleccionar"}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-widest text-muted-foreground">Filas validas</div>
                    <div className="mt-1 text-2xl font-semibold">{importPreview.rows.length}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-widest text-muted-foreground">Hojas leidas</div>
                    <div className="mt-1 font-medium">{importPreview.sheets.join(", ")}</div>
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-sm font-medium">Columnas asociadas</div>
                  <div className="flex flex-wrap gap-2">
                    {importableFields.map((field) =>
                      importPreview.columns[field] ? (
                        <Badge key={field} variant="outline" className="border-primary/40 bg-primary/10">
                          {field}: {importPreview.columns[field]}
                        </Badge>
                      ) : null,
                    )}
                  </div>
                  {importPreview.ignored.length > 0 && (
                    <div className="mt-2 text-xs text-muted-foreground">
                      Omitidas: {importPreview.ignored.slice(0, 8).join(", ")}
                      {importPreview.ignored.length > 8 ? "..." : ""}
                    </div>
                  )}
                </div>

                <div className="max-h-48 overflow-auto rounded-[var(--radius)] border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Nombre</TableHead>
                        <TableHead>Cedula</TableHead>
                        <TableHead>Institucion</TableHead>
                        <TableHead>Cargo</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {importPreview.rows.slice(0, 5).map((row, index) => (
                        <TableRow key={`${row.cedula ?? row.nombre}-${index}`}>
                          <TableCell>{row.nombre}</TableCell>
                          <TableCell className="font-mono text-xs">{row.cedula}</TableCell>
                          <TableCell>{row.institucion ?? "-"}</TableCell>
                          <TableCell>{row.cargo ?? "-"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              className="bg-accent text-accent-foreground hover:opacity-90"
              onClick={submitImport}
              disabled={!importPreview?.rows.length || !importEventId || importGuests.isPending}
            >
              {importGuests.isPending ? "Importando..." : "Agregar invitados"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={guestOpen} onOpenChange={setGuestOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Agregar invitado</DialogTitle>
            <DialogDescription>
              El invitado quedara conectado al evento seleccionado.
            </DialogDescription>
          </DialogHeader>

          <form className="grid gap-4" onSubmit={submitGuest}>
            <div>
              <Label>Evento</Label>
              <Select value={evId} onValueChange={setEvId}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="Seleccione evento" />
                </SelectTrigger>
                <SelectContent>
                  {events.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label>Cedula / Documento</Label>
                <div className="mt-1.5 flex gap-2">
                  <Input
                    value={guestForm.cedula}
                    onChange={(e) => setGuestField("cedula", e.target.value)}
                    onKeyDown={handleCedulaKeyDown}
                    placeholder="Presione Enter para consultar"
                    required
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={consultarPadron}
                    disabled={buscandoPadron}
                    aria-label="Consultar padron"
                  >
                    {buscandoPadron ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
              <div>
                <Label>Nombre completo</Label>
                <Input
                  className="mt-1.5"
                  value={guestForm.nombre}
                  onChange={(e) => setGuestField("nombre", e.target.value)}
                  required
                />
              </div>
              <div>
                <Label>Cargo</Label>
                <Input
                  className="mt-1.5"
                  value={guestForm.cargo}
                  onChange={(e) => setGuestField("cargo", e.target.value)}
                />
              </div>
              <div>
                <Label>Institucion</Label>
                <Input
                  className="mt-1.5"
                  value={guestForm.institucion}
                  onChange={(e) => setGuestField("institucion", e.target.value)}
                />
              </div>
              <div>
                <Label>Teléfono</Label>
                <Input className="mt-1.5" type="tel" maxLength={50} value={guestForm.telefono} onChange={(e) => setGuestField("telefono", e.target.value)} />
              </div>
              <div>
                <Label>Correo</Label>
                <Input
                  className="mt-1.5"
                  type="email"
                  value={guestForm.correo}
                  onChange={(e) => setGuestField("correo", e.target.value)}
                />
              </div>
              <div>
                <Label>Tipo</Label>
                <Select
                  value={guestForm.tipo}
                  onValueChange={(value) => setGuestField("tipo", value)}
                >
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Estandar">ESTANDAR</SelectItem>
                    <SelectItem value="VIP">VIP</SelectItem>
                    <SelectItem value="Protocolo">PROTOCOLO</SelectItem>
                    <SelectItem value="Prensa">PRENSA</SelectItem>
                    <SelectItem value="Director (a)">DIRECTOR (A)</SelectItem>
                    <SelectItem value="Regidor (a)">REGIDOR (A)</SelectItem>
                    <SelectItem value="Oferente">OFERENTE</SelectItem>
                    <SelectItem value="Junta de vecinos">JUNTA DE VECINOS</SelectItem>
                    <SelectItem value="Encargado (a)">ENCARGADO (A)</SelectItem>
                    <SelectItem value="Pastor (a)">PASTOR (A)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setGuestOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                className="bg-accent text-accent-foreground hover:opacity-90"
                disabled={createGuest.isPending}
              >
                {createGuest.isPending ? "Registrando..." : "Registrar invitado"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <BadgePrintModal open={badgeOpen} onOpenChange={setBadgeOpen} data={badge} />
    </div>
  );
}
