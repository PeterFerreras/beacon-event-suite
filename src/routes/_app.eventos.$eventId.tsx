import { ciamiEventId } from "@/lib/registration-appearance";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Printer,
  Search,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EventRegistrationSettings } from "@/components/events/EventRegistrationSettings";
import { CeduladoAdmin } from "@/components/events/CeduladoAdmin";
import { RegistrationLinkActions } from "@/components/events/RegistrationLinkActions";
import { GuestPassDetails } from "@/components/events/GuestPassDetails";
import { eventDay, passCodeFromQr } from "@/lib/event-attendance";
import { GuestImportDialog } from "@/components/events/GuestImportDialog";
import {
  LazyCedulaQrScanner as CedulaQrScanner,
  type CedulaQrResult,
} from "@/components/common/LazyCedulaQrScanner";
import { BadgePrintModal, type BadgeData } from "@/components/labels/BadgePrintModal";
import { matchesGuestSearch } from "@/lib/guest-search";
import { StatCard } from "@/components/common/StatCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiClient, type Guest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCedulado } from "@/lib/use-cedulado";
import { toast } from "sonner";

type FilterTab = "all" | "guest" | "visitor" | "pending";
type ConfirmAction = { attendee: Guest; kind: "entrada" | "salida"; offline?: boolean; rehearsal?: boolean };
const ATTENDEES_PER_PAGE = 50;
const EMPTY_ATTENDEES: Guest[] = [];
const employeePartyId = "ev_f4b5fd3b9632dda9";
export const Route = createFileRoute("/_app/eventos/$eventId")({
  head: () => ({ meta: [{ title: "Detalle de evento - G-Visitantes" }] }),
  component: () => {
    const { eventId } = Route.useParams();
    return <EventDetail key={eventId} eventId={eventId} />;
  },
});

function displayTime(value?: string | null) {
  if (!value) return "";
  return value.includes(" ") ? value.slice(11, 16) : value.slice(11, 16) || value;
}

function EventDetail({ eventId }: { eventId: string }) {
  const { user, can } = useAuth();
  const employeeParty = eventId === employeePartyId;
  const cedulado = useCedulado(user?.id, eventId, can("attendance.manage"));
  const offlineEvent = cedulado.current;
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [direction, setDirection] = useState("");
  const [department, setDepartment] = useState("");
  const [rehearsal, setRehearsal] = useState(false);
  const [doorResult, setDoorResult] = useState<{ message: string; success: boolean } | null>(null);
  const [tab, setTab] = useState<FilterTab>("all");
  const [visitorOpen, setVisitorOpen] = useState(false);
  const [badgeOpen, setBadgeOpen] = useState(false);
  const [badge, setBadge] = useState<BadgeData | null>(null);
  const [visitorForm, setVisitorForm] = useState({
    nombre: "",
    cedula: "",
    cargo: "",
    institucion: "",
    correo: "",
    telefono: "",
  });
  const [buscandoPadron, setBuscandoPadron] = useState(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [passScan, setPassScan] = useState<{ guest: Guest; day: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importEventId, setImportEventId] = useState(eventId);
  const [page, setPage] = useState(1);
  const [selectedDays, setSelectedDays] = useState<Record<string, string>>({});

  const eventQuery = useQuery({
    queryKey: ["event", eventId],
    queryFn: () => apiClient.event(eventId),
  });
  const eventsQuery = useQuery({
    queryKey: ["events"],
    queryFn: apiClient.events,
  });
  const event = eventQuery.data ?? (offlineEvent && {
    id: eventId, nombre: offlineEvent.eventName, fechaInicio: offlineEvent.startsOn,
    fechaFin: offlineEvent.endsOn, estado: "activo" as const, lugar: "",
    requiereConfirmacion: false, invitados: offlineEvent.guests.length,
    confirmados: 0, presentes: 0, sesiones: [],
  });
  const day = eventDay(event ?? undefined, selectedDays[eventId]);
  const scannedPass =
    passScan?.guest.eventoId === eventId && passScan.day === day ? passScan.guest : null;
  const attendeesQuery = useQuery({
    queryKey: ["guests", eventId, day, eventId === ciamiEventId ? "prensa" : "invitados"],
    queryFn: () => eventId === ciamiEventId
      ? apiClient.guestsWithPress(eventId, day)
      : apiClient.guests(eventId, day),
    enabled: !!eventQuery.data && !offlineEvent && cedulado.online,
  });

  const attendees = useMemo<Guest[]>(() => {
    if (!offlineEvent) return cedulado.online ? attendeesQuery.data ?? EMPTY_ATTENDEES : EMPTY_ATTENDEES;
    return offlineEvent.guests.map((guest) => ({
      id: guest.id ?? guest.document, eventoId: eventId, nombre: guest.name ?? "Invitación duplicada",
      cedula: guest.document, cargo: "", institucion: guest.direction ?? "", departamento: guest.department, correo: "", tipo: employeeParty ? "Empleado" : "Invitado",
      confirmacion: guest.status === "invitacion_no_confirmada" ? "pendiente" : "aceptado",
    }));
  }, [attendeesQuery.data, cedulado.online, employeeParty, eventId, offlineEvent]);
  const accessStatus = useMemo(() => new Map(offlineEvent?.guests.map((guest) => [guest.document, guest.status])), [offlineEvent]);
  const queuedDocuments = useMemo(() => new Set(offlineEvent?.queue.map((attempt) => attempt.document)), [offlineEvent]);
  const finalized = event?.estado === "finalizado";

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ["event", eventId] });
    queryClient.invalidateQueries({ queryKey: ["guests", eventId] });
    queryClient.invalidateQueries({ queryKey: ["events"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }

  const checkIn = useMutation({
    async mutationFn(attendee: Guest) {
      if (employeeParty) await apiClient.admitEmployee(eventId, attendee.cedula);
      else await apiClient.checkInGuest(attendee.id, undefined, day);
    },
    onSuccess: (_, attendee) => {
      invalidate();
      if (employeeParty) {
        setDoorResult({ message: attendee.nombre + " · Entrada confirmada. Coloca el cintillo.", success: true });
        if (offlineEvent) void cedulado.sync();
        return;
      }
      setBadge({
        id: attendee.id,
        cedula: attendee.cedula,
        nombre: attendee.nombre,
        cargo: attendee.cargo,
        institucion: attendee.institucion,
        evento: event?.nombre,
        tipo: attendee.tipo,
      });
      setBadgeOpen(true);
      toast.success(`Entrada registrada: ${attendee.nombre}`);
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "No se pudo registrar la entrada";
      if (employeeParty) {
        setDoorResult({ message, success: false });
        invalidate();
        if (offlineEvent) void cedulado.sync();
      } else toast.error(message);
    },
  });

  const checkOut = useMutation({
    mutationFn: (attendee: Guest) => apiClient.checkOutGuest(attendee.id, undefined, day),
    onSuccess: (_, attendee) => {
      invalidate();
      toast.success(`Salida registrada: ${attendee.nombre}`);
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "No se pudo registrar la salida"),
  });

  const removeGuest = useMutation({
    mutationFn: apiClient.deleteGuest,
    onSuccess: () => {
      invalidate();
      toast.success("Registro eliminado");
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "No se pudo eliminar el registro"),
  });

  const createWalkIn = useMutation({
    mutationFn: (payload: typeof visitorForm) =>
      apiClient.createWalkIn(eventId, { ...payload, dia: day }),
    onSuccess: (next) => {
      invalidate();
      setVisitorOpen(false);
      setVisitorForm({
        nombre: "",
        cedula: "",
        cargo: "",
        institucion: "",
        correo: "",
        telefono: "",
      });
      setBadge({
        id: next.id,
        cedula: next.cedula,
        nombre: next.nombre,
        cargo: next.cargo,
        institucion: next.institucion,
        evento: event?.nombre,
        tipo: "Visitante",
      });
      setBadgeOpen(true);
      toast.success(`Visitante registrado: ${next.nombre}`);
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "No se pudo registrar el visitante"),
  });

  const finalizeEvent = useMutation({
    mutationFn: () => apiClient.updateEvent(eventId, { estado: "finalizado" }),
    onSuccess: () => {
      invalidate();
      setFinalizeOpen(false);
      toast.success("Evento finalizado");
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "No se pudo finalizar el evento"),
  });
  const stats = useMemo(
    () => ({
      total: attendees.length,
      guests: attendees.filter((item) => item.tipo !== "Protocolo").length,
      visitors: attendees.filter((item) => item.tipo === "Protocolo").length,
      checkedIn: offlineEvent ? offlineEvent.guests.filter((guest) => guest.status === "entrada_duplicada").length
        : attendees.filter((item) => !!item.llegada).length,
      pending: offlineEvent ? offlineEvent.guests.filter((guest) => guest.status === "elegible").length
        : attendees.filter((item) => !item.esPrensa && !item.llegada).length,
    }),
    [attendees, offlineEvent],
  );

  const directions = useMemo(() => Array.from(new Set(attendees.map((item) => item.institucion?.trim()).filter(Boolean)))
    .sort((a, b) => (a ?? "").localeCompare(b ?? "", "es")), [attendees]);
  const departments = useMemo(() => Array.from(new Set(attendees
    .filter((item) => !direction || item.institucion?.trim() === direction)
    .map((item) => item.departamento?.trim()).filter(Boolean)))
    .sort((a, b) => (a ?? "").localeCompare(b ?? "", "es")), [attendees, direction]);

  const filtered = useMemo(() => {
    let list = attendees;
    if (direction) list = list.filter((item) => item.institucion?.trim() === direction);
    if (department) list = list.filter((item) => item.departamento?.trim() === department);
    if (tab === "guest") list = list.filter((item) => item.tipo !== "Protocolo");
    if (tab === "visitor") list = list.filter((item) => item.tipo === "Protocolo");
    if (tab === "pending") list = list.filter((item) =>
      offlineEvent ? accessStatus.get(item.cedula) === "elegible" : !item.esPrensa && !item.llegada);

    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter((item) => matchesGuestSearch(item, q));
    }
    return list;
  }, [accessStatus, attendees, department, direction, offlineEvent, query, tab]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / ATTENDEES_PER_PAGE));
  const pagedAttendees = useMemo(
    () => filtered.slice((page - 1) * ATTENDEES_PER_PAGE, page * ATTENDEES_PER_PAGE),
    [filtered, page],
  );

  useEffect(() => {
    setPage(1);
  }, [department, direction, eventId, query, tab]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  if (!event && (eventQuery.isLoading || cedulado.loading)) {
    return (
      <Card className="border-t-2 border-t-primary p-10 text-center text-sm text-muted-foreground">
        Cargando evento...
      </Card>
    );
  }

  if (!event) {
    return (
      <div>
        <Button asChild variant="ghost" className="mb-4">
          <Link to="/eventos">
            <ArrowLeft className="h-4 w-4" /> Eventos
          </Link>
        </Button>
        <Card className="border-t-2 border-t-primary p-10 text-center text-sm text-muted-foreground">
          {cedulado.online ? "Evento no encontrado." : "Este evento no tiene una autorización sin conexión vigente."}
        </Card>
      </div>
    );
  }

  const mainSession = event.sesiones.find((session) => session.dia === day);
  const tabs: { key: FilterTab; label: string; count: number }[] = [
    { key: "all", label: "Todos", count: stats.total },
    { key: "guest", label: "Invitados", count: stats.guests },
    { key: "visitor", label: "Visitantes", count: stats.visitors },
    { key: "pending", label: "Pendientes", count: stats.pending },
  ];

  function requestToggle(attendee: Guest) {
    if (employeeParty) {
      const alreadyEntered = !!attendee.llegada || accessStatus.get(attendee.cedula) === "entrada_duplicada";
      if (alreadyEntered || queuedDocuments.has(attendee.cedula)) {
        setDoorResult({ message: attendee.nombre + (alreadyEntered
          ? " · Entrada ya registrada. No entregues otro cintillo."
          : " · Entrada pendiente de confirmación."), success: false });
        return;
      }
      if (finalized) {
        setDoorResult({ message: "El evento está finalizado.", success: false });
        return;
      }
      setDoorResult(null);
      setConfirmAction({ attendee, kind: "entrada", offline: !cedulado.online && !!offlineEvent, rehearsal });
      return;
    }
    if (offlineEvent) {
      if (accessStatus.get(attendee.cedula) === "elegible" && !queuedDocuments.has(attendee.cedula)) {
        setConfirmAction({ attendee, kind: "entrada", offline: true });
      }
      return;
    }
    if (!cedulado.online) return;
    if (finalized) {
      toast.error("El evento está finalizado. No se pueden registrar movimientos.");
      return;
    }
    if (attendee.llegada && attendee.salida) {
      toast("Este invitado ya registró entrada y salida.");
      return;
    }
    setConfirmAction({ attendee, kind: attendee.llegada ? "salida" : "entrada" });
  }

  function performToggle() {
    if (!confirmAction) return;
    if (confirmAction.rehearsal) {
      setDoorResult({ message: confirmAction.attendee.nombre + " · Prueba correcta. No se registró asistencia.", success: true });
      setConfirmAction(null);
      return;
    }
    if (confirmAction.offline) {
      void cedulado.validate(confirmAction.attendee.cedula);
      if (employeeParty) setDoorResult({ message: "Entrada pendiente de sincronizar. Espera para colocar el cintillo.", success: false });
    } else if (!cedulado.online) {
      toast.error("Este evento no tiene una autorización sin conexión vigente.");
    } else if (confirmAction.kind === "entrada") {
      checkIn.mutate(confirmAction.attendee);
    } else {
      checkOut.mutate(confirmAction.attendee);
    }
    setConfirmAction(null);
  }

  function setVisitorField(key: keyof typeof visitorForm, value: string) {
    setVisitorForm((current) => ({ ...current, [key]: value }));
  }

  async function handleEventQr(rawText: string) {
    const code = passCodeFromQr(rawText);
    if (code) {
      const attendee = await apiClient.scanPass(eventId, code, day);
      setPassScan({ guest: attendee, day });
      return true;
    }
    let qrId = rawText.trim();
    let qrCedula = "";
    let qrNombre = "";
    let qrCargo = "";
    let qrInstitucion = "";
    let qrCorreo = "";
    try {
      const data = JSON.parse(rawText) as Record<string, unknown>;
      qrId = String(data.id ?? data.guestId ?? data.invitadoId ?? data.codigo ?? "").trim();
      qrCedula = String(data.cedula ?? data.documento ?? "").replace(/\D/g, "");
      qrNombre = String(data.nombre ?? data.nombres ?? "").trim();
      qrCargo = String(data.cargo ?? data.puesto ?? "").trim();
      qrInstitucion = String(data.institucion ?? data.empresa ?? "").trim();
      qrCorreo = String(data.correo ?? data.email ?? "").trim();
    } catch {
      try {
        const url = new URL(rawText);
        qrId = url.searchParams.get("id") ?? url.searchParams.get("guestId") ?? rawText.trim();
        qrCedula = (url.searchParams.get("cedula") ?? "").replace(/\D/g, "");
        qrNombre = url.searchParams.get("nombre") ?? "";
        qrCargo = url.searchParams.get("cargo") ?? "";
        qrInstitucion = url.searchParams.get("institucion") ?? "";
        qrCorreo = url.searchParams.get("correo") ?? url.searchParams.get("email") ?? "";
      } catch {
        qrCedula = rawText.replace(/\D/g, "").length === 11 ? rawText.replace(/\D/g, "") : "";
      }
    }

    const matchesDocument = (item: Guest) =>
      !!qrCedula && item.cedula.replace(/\D/g, "") === qrCedula;
    const attendee =
      attendees.find((item) => item.id.toLowerCase() === qrId.toLowerCase()) ??
      attendees.find((item) => !item.esPrensa && matchesDocument(item)) ??
      attendees.find(matchesDocument);
    if (finalized) throw new Error("El evento está finalizado.");

    if (!attendee) {
      const nextVisitor = {
        nombre: qrNombre,
        cedula: qrCedula,
        cargo: qrCargo,
        institucion: qrInstitucion,
        correo: qrCorreo,
        telefono: "",
      };
      setVisitorForm(nextVisitor);
      setVisitorOpen(true);
      toast.info("QR nuevo detectado. Completa el teléfono para registrar al visitante.");
      return true;
    }

    if (attendee.esPrensa) throw new Error("Esta persona está acreditada como prensa.");
    if (!attendee.llegada) await checkIn.mutateAsync(attendee);
    else if (!attendee.salida) await checkOut.mutateAsync(attendee);
    else toast.info(`${attendee.nombre} ya tiene entrada y salida registradas.`);
    return true;
  }

  async function handleVisitorCedula(result: CedulaQrResult) {
    if (employeeParty) {
      const document = result.cedula.replace(/[^0-9]/g, "");
      const matches = attendees.filter((item) => item.cedula.replace(/[^0-9]/g, "") === document);
      if (!document || matches.length !== 1) {
        setDoorResult({ message: matches.length > 1 ? "Cédula duplicada. Solicita revisión."
          : "La cédula no figura en la nómina del evento.", success: false });
      } else requestToggle(matches[0]);
      return;
    }
    setVisitorForm((current) => ({
      ...current,
      cedula: result.cedula,
      nombre: result.nombre || current.nombre,
    }));
    if (!result.nombre) {
      try {
        const persona = await apiClient.padronBuscar(result.cedula);
        setVisitorForm((current) => ({ ...current, nombre: persona.nombre || current.nombre }));
      } catch {
        toast.info("Cédula leída. Complete el nombre manualmente.");
      }
    }
    toast.success("Cédula escaneada correctamente");
  }
  async function consultarCedula() {
    if (!visitorForm.cedula.trim()) {
      toast.error("Ingrese una cédula");
      return;
    }

    try {
      setBuscandoPadron(true);

      const persona = await apiClient.padronBuscar(visitorForm.cedula);

      setVisitorForm((current) => ({
        ...current,
        nombre: persona.nombre || current.nombre,
      }));

      toast.success("Datos cargados desde el padrón");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se encontró la cédula en el padrón");
    } finally {
      setBuscandoPadron(false);
    }
  }

  function registerWalkIn() {
    if (finalized) {
      toast.error("El evento está finalizado.");
      return;
    }
    if (!visitorForm.nombre.trim()) {
      toast.error("El nombre es obligatorio");
      return;
    }
    if (!visitorForm.telefono.trim()) {
      toast.error("El teléfono es obligatorio");
      return;
    }
    createWalkIn.mutate(visitorForm);
  }

  return (
    <div>
      <Button asChild variant="ghost" className="mb-4">
        <Link to="/eventos">
          <ArrowLeft className="h-4 w-4" /> Eventos
        </Link>
      </Button>

      <PageHeader
        title={event.nombre}
        subtitle={employeeParty ? "Busca al empleado, revisa su ficha y registra una sola entrada." : "Gestiona la lista de invitados, visitantes y registro de llegada."}
        actions={cedulado.online && eventQuery.data ? <div className="flex flex-wrap gap-2 empty:hidden">
          <RegistrationLinkActions event={eventQuery.data} />
          {can("events.edit") && can("attendance.manage") && <CeduladoAdmin key={eventId} eventId={eventId} />}
        </div> : undefined}
      />

      {employeeParty && <Card className="mb-5 border-t-4 border-t-primary p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Control de cintillos</h2>
            <p className="text-sm text-muted-foreground">{rehearsal
              ? "Modo de prueba. Los registros son simulados y no autorizan cintillos."
              : "Coloca el cintillo cuando la entrada esté confirmada."}</p>
          </div>
          {can("attendance.manage") && !finalized && <div className="flex flex-wrap gap-2">
            <Button variant={rehearsal ? "default" : "outline"} aria-pressed={rehearsal} onClick={() => {
              setRehearsal(!rehearsal);
              setDoorResult(null);
              setConfirmAction(null);
            }}>{rehearsal ? "Salir del modo de prueba" : "Modo de prueba"}</Button>
            <CedulaQrScanner onScan={handleVisitorCedula} buttonLabel="Escanear cédula del empleado" />
          </div>}
        </div>
        {doorResult && <p role="status" className={doorResult.success
          ? "mt-3 rounded-lg bg-success/15 p-3 font-semibold text-success"
          : "mt-3 rounded-lg bg-muted p-3 font-medium"}>{doorResult.message}</p>}
      </Card>}

      {cedulado.supported && <Card className="mb-5 flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="space-y-1 text-sm">
          <p>{cedulado.online ? "Con conexión" : "Sin conexión"}</p>
          {offlineEvent && <>
            <p>Última sincronización {new Date(offlineEvent.serverTime * 1000).toLocaleString("es-DO")}</p>
            <p>Vigencia sin conexión hasta {new Date(offlineEvent.expiresAt * 1000).toLocaleString("es-DO")}</p>
            <p>{offlineEvent.queue.length} pendientes de sincronizar · {offlineEvent.conflicts} requieren revisión</p>
            {!!offlineEvent.reviews.length && <details>
              <summary>Últimos conflictos de sincronización</summary>
              <ul className="mt-1 space-y-1">
                {offlineEvent.reviews.map((review, index) => <li key={index}>
                  {review.document} · {review.status === "entrada_duplicada" ? "Entrada ya registrada" :
                    review.status === "fuera_de_vigencia" ? "Fuera de vigencia" : "Validación rechazada por el servidor"}
                </li>)}
              </ul>
            </details>}
          </>}
          {!offlineEvent && !cedulado.online && <p>Autorización sin conexión no disponible o vencida.</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {offlineEvent ? <>
            <Button variant="outline" disabled={cedulado.busy || !cedulado.online} onClick={() => void cedulado.sync()}>Sincronizar</Button>
            <Button variant="outline" disabled={cedulado.busy} onClick={() => void cedulado.remove()}>Borrar autorización local</Button>
          </> : <Button variant="outline" disabled={cedulado.busy || !cedulado.online || finalized}
            onClick={() => void cedulado.prepare()}>Preparar validación sin conexión</Button>}
        </div>
      </Card>}

      {!offlineEvent && cedulado.online && <div
        role="group"
        aria-label="Acciones del evento"
        className="mb-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center max-sm:[&>button]:w-full max-sm:[&>a]:w-full"
      >
        <>
          {!employeeParty && can("attendance.manage") && (
            <CedulaQrScanner
              onScan={handleVisitorCedula}
              onRawScan={handleEventQr}
              buttonLabel="Escanear entrada / salida"
            />
          )}
          {!employeeParty && <Button
            onClick={() => setVisitorOpen(true)}
            disabled={finalized || !can("guests.create")}
          >
            <UserPlus className="mr-2 h-4 w-4" /> Registrar visitante
          </Button>}
          {can("events.edit") && (event.id === ciamiEventId || event.registro?.habilitado) && (
            <EventRegistrationSettings key={event.id} event={event} />
          )}
          {!finalized && event.id === ciamiEventId && (
            <Button variant="outline" asChild>
              <Link
                to="/prensa/$eventId"
                params={{ eventId: event.id }}
                target="_blank"
                rel="noopener"
              >
                Formulario de prensa
              </Link>
            </Button>
          )}
          {!employeeParty && <Button
            variant="outline"
            onClick={() => setImportOpen(true)}
            disabled={finalized || !can("guests.import")}
          >
            <Upload className="mr-2 h-4 w-4" /> Importar lista
          </Button>}
          {finalized ? (
            <Button variant="outline" disabled>
              <Lock className="mr-2 h-4 w-4" /> Evento finalizado
            </Button>
          ) : (
            <Button
              variant="destructive"
              onClick={() => setFinalizeOpen(true)}
              disabled={!can("events.edit")}
            >
              <Lock className="mr-2 h-4 w-4" /> Finalizar evento
            </Button>
          )}
        </>
      </div>}

      <Card className="mb-6 overflow-hidden border-t-2 border-t-primary p-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <CalendarDays className="h-4 w-4 text-primary" /> {event.fechaInicio}
            {event.fechaFin !== event.fechaInicio && " a " + event.fechaFin}
          </span>
          {mainSession && (
            <span className="flex items-center gap-1.5">
              {mainSession.inicio === "00:00" && mainSession.fin === "23:59" ? (
                <Sun className="h-4 w-4 text-primary" />
              ) : (
                <Clock className="h-4 w-4 text-primary" />
              )}
              {mainSession.inicio === "00:00" && mainSession.fin === "23:59"
                ? "Todo el dia"
                : `${mainSession.inicio} - ${mainSession.fin}`}
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-primary" /> {event.lugar}
          </span>
          {finalized ? (
            <Badge className="bg-destructive/15 text-destructive hover:bg-destructive/15">
              finalizado
            </Badge>
          ) : (
            <Badge className="bg-success/15 text-success hover:bg-success/15">{event.estado}</Badge>
          )}
        </div>
      </Card>

      {!offlineEvent && event.fechaInicio !== event.fechaFin && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <Label htmlFor="event-attendance-day">Día de asistencia</Label>
          <Input
            id="event-attendance-day"
            className="w-auto"
            type="date"
            value={day}
            min={event.fechaInicio}
            max={event.fechaFin}
            onChange={(e) => {
              setSelectedDays({ ...selectedDays, [eventId]: e.target.value });
              setPage(1);
            }}
          />
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Total" value={stats.total} icon={Users} />
        <StatCard label="Registrados" value={stats.checkedIn} icon={CheckCircle2} accent />
        <StatCard label={employeeParty ? "Empleados" : "Invitados"} value={stats.guests} icon={UserPlus} />
        <StatCard label="Pendientes" value={stats.pending} icon={Clock} accent />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {tabs.filter((item) => !employeeParty || item.key === "all" || item.key === "pending").map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                tab === item.key
                  ? "bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground shadow-card-soft hover:bg-muted"
              }`}
            >
              {item.label}
              <span
                className={`rounded-full px-1.5 text-xs ${tab === item.key ? "bg-primary-foreground/20" : "bg-muted"}`}
              >
                {item.count}
              </span>
            </button>
          ))}
        </div>
        {employeeParty && <div className="flex w-full flex-wrap items-end gap-3">
          <div className="grid min-w-48 gap-1">
            <Label htmlFor="employee-direction">Dirección</Label>
            <select id="employee-direction" className="h-9 rounded-md border bg-background px-2 text-sm"
              value={direction} onChange={(event) => { setDirection(event.target.value); setDepartment(""); }}>
              <option value="">Todas las direcciones</option>
              {directions.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          <div className="grid min-w-48 gap-1">
            <Label htmlFor="employee-department">Departamento</Label>
            <select id="employee-department" className="h-9 rounded-md border bg-background px-2 text-sm"
              value={department} onChange={(event) => setDepartment(event.target.value)}>
              <option value="">Todos los departamentos</option>
              {departments.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          <span aria-live="polite" className="text-sm text-muted-foreground">{filtered.length} empleados</span>
        </div>}
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(inputEvent) => setQuery(inputEvent.target.value)}
            placeholder="Buscar por nombre, cedula..."
            className="pl-9"
          />
        </div>
      </div>

      <Card className="overflow-hidden border-t-2 border-t-primary">
        {(!offlineEvent && attendeesQuery.isLoading) || filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            {!offlineEvent && attendeesQuery.isLoading
              ? "Cargando asistentes..."
              : "No hay asistentes que coincidan."}
          </div>
        ) : (
          <div className="overflow-x-auto p-4 sm:p-5">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Estado</TableHead>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Contacto</TableHead>
                  <TableHead>{employeeParty ? "Departamento" : "Tipo"}</TableHead>
                  <TableHead>Entrada</TableHead>
                  {!employeeParty && <TableHead>Salida</TableHead>}
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedAttendees.map((attendee) => {
                  const permission = accessStatus.get(attendee.cedula);
                  const queued = queuedDocuments.has(attendee.cedula);
                  const hasEntry = !!attendee.llegada;
                  const hasExit = !!attendee.salida;
                  const btnClass = hasExit
                    ? "border-destructive/30 bg-destructive/15 text-destructive"
                    : hasEntry
                      ? "border-success/30 bg-success/15 text-success"
                      : "border-border bg-card text-muted-foreground hover:bg-muted";
                  const btnIcon =
                    hasEntry && !hasExit ? (
                      <LogOut className="h-4 w-4" />
                    ) : (
                      <LogIn className="h-4 w-4" />
                    );
                  const btnLabel = employeeParty && (hasEntry || permission === "entrada_duplicada")
                    ? "Entrada ya registrada"
                    : hasExit
                    ? `${attendee.nombre} ya registró salida`
                    : hasEntry
                      ? `Registrar salida de ${attendee.nombre}`
                      : `Registrar entrada de ${attendee.nombre}`;
                  return (
                    <TableRow key={attendee.id}>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => requestToggle(attendee)}
                          disabled={
                            attendee.esPrensa || finalized || !can("attendance.manage") || (employeeParty && hasEntry) ||
                            (offlineEvent ? permission !== "elegible" || queued || cedulado.busy : !cedulado.online || (hasEntry && hasExit))
                          }
                          className={`grid h-8 w-8 place-items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${btnClass}`}
                          aria-label={btnLabel}
                          title={btnLabel}
                        >
                          {btnIcon}
                        </button>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-foreground">{attendee.nombre}</div>
                        <div className="text-xs text-muted-foreground">{attendee.institucion}</div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        <div>{attendee.correo}</div>
                        <div className="text-xs">{attendee.cedula}</div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            attendee.tipo === "VIP"
                              ? "border-accent/40 bg-accent/10 text-accent"
                              : ""
                          }
                        >
                          {employeeParty ? attendee.departamento || "Sin departamento" : attendee.tipo}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {offlineEvent ? (
                          <span>{queued ? "Pendiente de sincronizar" : permission === "entrada_duplicada" ? "Entrada registrada"
                            : permission === "elegible" ? "Sin registrar" : "Requiere revisión"}</span>
                        ) : attendee.esPrensa ? (
                          <Badge variant="outline">Acreditado</Badge>
                        ) : attendee.llegada ? (
                          <span className="inline-flex items-center gap-1.5 text-success">
                            <CheckCircle2 className="h-4 w-4" /> {displayTime(attendee.llegada)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Sin registrar</span>
                        )}
                      </TableCell>
                      {!employeeParty && <TableCell>
                        {attendee.salida ? (
                          <span className="inline-flex items-center gap-1.5 text-destructive">
                            <LogOut className="h-4 w-4" /> {displayTime(attendee.salida)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </TableCell>}
                      <TableCell className="text-right">
                        {!employeeParty && !offlineEvent && cedulado.online && <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Etiqueta ${attendee.nombre}`}
                            disabled={attendee.esPrensa}
                            onClick={() => {
                              setBadge({
                                id: attendee.id,
                                cedula: attendee.cedula,
                                nombre: attendee.nombre,
                                cargo: attendee.cargo,
                                institucion: attendee.institucion,
                                evento: event.nombre,
                                tipo: attendee.tipo,
                              });
                              setBadgeOpen(true);
                            }}
                          >
                            <Printer className="h-4 w-4 text-muted-foreground" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Eliminar ${attendee.nombre}`}
                            disabled={attendee.esPrensa || finalized || !can("guests.delete")}
                            onClick={() => removeGuest.mutate(attendee.id)}
                          >
                            <Trash2 className="h-4 w-4 text-muted-foreground" />
                          </Button>
                        </div>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {filtered.length > ATTENDEES_PER_PAGE && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                <p className="text-sm text-muted-foreground">
                  Mostrando {(page - 1) * ATTENDEES_PER_PAGE + 1}–
                  {Math.min(page * ATTENDEES_PER_PAGE, filtered.length)} de {filtered.length}{" "}
                  asistentes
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
          </div>
        )}
      </Card>

      <Dialog open={visitorOpen} onOpenChange={setVisitorOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Registrar visitante al evento</DialogTitle>
            <DialogDescription>
              Use este flujo para alguien que llego y no estaba en la lista de invitados.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* <div className="sm:col-span-2">
              <CedulaQrScanner onScan={handleVisitorCedula} buttonLabel="Escanear cédula" />
            </div> */}
            <div className="sm:col-span-2">
              <Label>Nombre completo</Label>
              <Input
                value={visitorForm.nombre}
                onChange={(inputEvent) => setVisitorField("nombre", inputEvent.target.value)}
                className="mt-1.5"
                autoFocus
              />
            </div>
            <div>
              <Label htmlFor="walk-in-document">Cédula / Documento (opcional)</Label>

              <div className="mt-1.5 flex gap-2">
                <Input
                  id="walk-in-document"
                  value={visitorForm.cedula}
                  onChange={(inputEvent) => setVisitorField("cedula", inputEvent.target.value)}
                  onKeyDown={(inputEvent) => {
                    if (inputEvent.key !== "Enter") return;
                    inputEvent.preventDefault();
                    consultarCedula();
                  }}
                />

                <Button
                  type="button"
                  variant="outline"
                  onClick={consultarCedula}
                  disabled={buscandoPadron || !visitorForm.cedula.trim()}
                  aria-label="Buscar por cédula"
                >
                  <Search className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div>
              <Label>Cargo</Label>
              <Input
                value={visitorForm.cargo}
                onChange={(inputEvent) => setVisitorField("cargo", inputEvent.target.value)}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label>Institucion</Label>
              <Input
                value={visitorForm.institucion}
                onChange={(inputEvent) => setVisitorField("institucion", inputEvent.target.value)}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label>Correo</Label>
              <Input
                value={visitorForm.correo}
                onChange={(inputEvent) => setVisitorField("correo", inputEvent.target.value)}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="walk-in-phone">Número de teléfono (obligatorio)</Label>
              <Input
                id="walk-in-phone"
                type="tel"
                autoComplete="tel"
                maxLength={50}
                value={visitorForm.telefono}
                required
                onChange={(inputEvent) => setVisitorField("telefono", inputEvent.target.value)}
                className="mt-1.5"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setVisitorOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-accent text-accent-foreground hover:opacity-90"
              onClick={registerWalkIn}
              disabled={createWalkIn.isPending}
            >
              Registrar llegada y etiqueta
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!scannedPass} onOpenChange={(open) => !open && setPassScan(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Pase del invitado</DialogTitle>
            <DialogDescription>Asistencia del {day}</DialogDescription>
          </DialogHeader>
          {scannedPass && <GuestPassDetails guest={scannedPass} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPassScan(null)}>
              Cerrar
            </Button>
            {scannedPass && !finalized && !scannedPass.salida && (
              <Button
                disabled={checkIn.isPending || checkOut.isPending}
                onClick={() => {
                  if (scannedPass.llegada) checkOut.mutate(scannedPass);
                  else checkIn.mutate(scannedPass);
                  setPassScan(null);
                }}
              >
                {scannedPass.llegada ? "Registrar salida" : "Registrar entrada"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmAction} onOpenChange={(open) => !open && setConfirmAction(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {confirmAction?.rehearsal ? "Simular entrada" : confirmAction?.kind === "entrada" ? "Registrar entrada" : "Confirmar salida"}
            </DialogTitle>
            <DialogDescription>
              {employeeParty ? "Coteja la cédula física del empleado antes de registrar su entrada." :
                "¿Está seguro de registrar la " + confirmAction?.kind + " del siguiente invitado?"}
            </DialogDescription>
          </DialogHeader>
          {confirmAction && (employeeParty ? <dl className="grid gap-2 rounded-md bg-muted p-4 text-sm">
            <div><dt className="text-muted-foreground">Empleado</dt><dd className="font-semibold">{confirmAction.attendee.nombre}</dd></div>
            <div><dt className="text-muted-foreground">Cédula</dt><dd>{confirmAction.attendee.cedula}</dd></div>
            <div><dt className="text-muted-foreground">Dirección</dt><dd>{confirmAction.attendee.institucion || "Sin asignar"}</dd></div>
            <div><dt className="text-muted-foreground">Departamento</dt><dd>{confirmAction.attendee.departamento || "Sin asignar"}</dd></div>
          </dl> : <GuestPassDetails guest={confirmAction.attendee} />)}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmAction(null)}>
              Cancelar
            </Button>
            <Button
              className={
                confirmAction?.kind === "salida"
                  ? "bg-destructive text-destructive-foreground hover:opacity-90"
                  : ""
              }
              onClick={performToggle}
              disabled={checkIn.isPending || checkOut.isPending}
            >
              {employeeParty ? (confirmAction?.rehearsal ? "Simular entrada" : "Registrar entrada") : "Confirmar " + confirmAction?.kind}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={finalizeOpen} onOpenChange={setFinalizeOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Finalizar evento</DialogTitle>
            <DialogDescription>
              Una vez finalizado no se podrán registrar entradas ni salidas, ni agregar nuevos
              invitados. Esta acción no se puede deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFinalizeOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={() => finalizeEvent.mutate()}
              disabled={finalizeEvent.isPending}
            >
              <Lock className="mr-2 h-4 w-4" /> Finalizar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BadgePrintModal open={badgeOpen} onOpenChange={setBadgeOpen} data={badge} />
      <GuestImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        eventId={importEventId}
        events={eventsQuery.data ?? [event]}
        onEventChange={setImportEventId}
        onImported={() => {
          invalidate();
          queryClient.invalidateQueries({ queryKey: ["guests", importEventId] });
          queryClient.invalidateQueries({ queryKey: ["event", importEventId] });
        }}
      />
    </div>
  );
}
