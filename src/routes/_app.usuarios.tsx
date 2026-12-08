import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Plus, Save, ShieldCheck, UserCog } from "lucide-react";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiClient, type AdminUser, type PermissionKey, type UserRole } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";

const roles: UserRole[] = ["Administrador", "Gestor de eventos", "Gestor de visitantes"];
const permissionOptions: { key: PermissionKey; label: string; description: string }[] = [
  { key: "dashboard.view", label: "Ver dashboard", description: "Consultar el resumen principal." },
  {
    key: "visitors.view",
    label: "Ver visitantes",
    description: "Consultar el historial de visitantes.",
  },
  {
    key: "visitors.register",
    label: "Registrar visitantes",
    description: "Crear entradas y registrar salidas.",
  },
  {
    key: "events.view",
    label: "Ver eventos",
    description: "Consultar únicamente los eventos asignados.",
  },
  { key: "events.create", label: "Crear eventos", description: "Registrar eventos nuevos." },
  {
    key: "events.edit",
    label: "Editar eventos",
    description: "Modificar y finalizar eventos asignados.",
  },
  {
    key: "guests.view",
    label: "Ver listas de invitados",
    description: "Consultar invitados de eventos permitidos.",
  },
  {
    key: "guests.create",
    label: "Registrar invitados",
    description: "Agregar invitados nuevos.",
  },
  {
    key: "guests.edit",
    label: "Editar invitados",
    description: "Cambiar confirmaciones y datos permitidos.",
  },
  {
    key: "guests.import",
    label: "Importar invitados",
    description: "Subir listas CSV a eventos permitidos.",
  },
  {
    key: "guests.delete",
    label: "Eliminar invitados",
    description: "Eliminar registros de invitados.",
  },
  {
    key: "attendance.manage",
    label: "Gestionar asistencia",
    description: "Registrar entradas y salidas.",
  },
  {
    key: "labels.view",
    label: "Imprimir etiquetas",
    description: "Consultar e imprimir credenciales.",
  },
  { key: "reports.view", label: "Ver reportes", description: "Consultar y descargar reportes." },
  {
    key: "settings.manage",
    label: "Administrar configuración",
    description: "Modificar ajustes y tipos de invitados.",
  },
  {
    key: "users.manage",
    label: "Administrar usuarios",
    description: "Crear usuarios, permisos y contraseñas.",
  },
];

export const Route = createFileRoute("/_app/usuarios")({
  head: () => ({ meta: [{ title: "Gestión de usuarios - G-Visitantes" }] }),
  component: Usuarios,
});

function Usuarios() {
  const { canAccess } = useAuth();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    nombre: "",
    correo: "",
    rol: "Gestor de visitantes" as UserRole,
    password: "123",
  });
  const [accessUser, setAccessUser] = useState<AdminUser | null>(null);
  const [eventScope, setEventScope] = useState("");
  const { data: users = [], isLoading } = useQuery({
    queryKey: ["users"],
    queryFn: apiClient.users,
    enabled: canAccess("usuarios"),
  });
  const { data: events = [], error: eventsError } = useQuery({
    queryKey: ["events"],
    queryFn: apiClient.events,
    enabled: canAccess("usuarios"),
  });

  const createUser = useMutation({
    mutationFn: apiClient.createUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setForm({ nombre: "", correo: "", rol: "Gestor de visitantes", password: "123" });
      setEventScope("");
      toast.success("Usuario creado");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "No se pudo crear el usuario"),
  });
  const updateUser = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Partial<AdminUser> & { activo?: boolean; rol?: UserRole };
    }) => apiClient.updateUser(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      toast.success("Usuario actualizado");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "No se pudo actualizar"),
  });
  const resetPassword = useMutation({
    mutationFn: ({ id, password }: { id: string; password: string }) =>
      apiClient.resetUserPassword(id, password),
    onSuccess: (data) => toast.success(`Contraseña reiniciada: ${data.temporaryPassword}`),
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "No se pudo reiniciar la contraseña"),
  });
  const updateAccess = useMutation({
    mutationFn: ({
      id,
      permisos,
      accesoTodosEventos,
      eventoIds,
    }: {
      id: string;
      permisos: PermissionKey[];
      accesoTodosEventos: boolean;
      eventoIds: string[];
    }) => apiClient.updateUserPermissions(id, { permisos, accesoTodosEventos, eventoIds }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setAccessUser(null);
      toast.success("Permisos y eventos actualizados");
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "No se pudieron actualizar los permisos"),
  });

  if (!canAccess("usuarios")) {
    return (
      <Card className="border-t-2 border-t-destructive p-8 text-sm text-muted-foreground">
        No tiene permisos para administrar usuarios.
      </Card>
    );
  }

  function submit() {
    if (!form.nombre.trim() || !form.correo.trim()) {
      toast.error("Nombre y correo son obligatorios");
      return;
    }
    createUser.mutate({
      ...form,
      accesoTodosEventos: eventScope === "all",
      eventoId: eventScope === "all" ? undefined : eventScope,
    });
  }

  return (
    <div>
      <PageHeader
        title="Gestión de usuarios"
        subtitle="Cree usuarios, cambie roles, active accesos y reinicie contraseñas."
      />

      <Card className="mb-6 overflow-hidden border-t-2 border-t-primary">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display text-lg">
            <UserCog className="h-5 w-5 text-primary" /> Nuevo usuario
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="lg:col-span-1">
            <Label htmlFor="new-user-name">Nombre</Label>
            <Input
              id="new-user-name"
              className="mt-1.5"
              value={form.nombre}
              onChange={(e) => setForm((c) => ({ ...c, nombre: e.target.value }))}
            />
          </div>
          <div className="lg:col-span-1">
            <Label htmlFor="new-user-email">Correo</Label>
            <Input
              id="new-user-email"
              className="mt-1.5"
              type="email"
              value={form.correo}
              onChange={(e) => setForm((c) => ({ ...c, correo: e.target.value }))}
            />
          </div>
          <div>
            <Label htmlFor="new-user-role">Rol</Label>
            <select
              id="new-user-role"
              className="mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={form.rol}
              onChange={(e) => setForm((c) => ({ ...c, rol: e.target.value as UserRole }))}
            >
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="new-user-event">Acceso a eventos</Label>
            <select
              id="new-user-event"
              className="mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={form.rol === "Administrador" ? "all" : eventScope}
              disabled={form.rol === "Administrador"}
              onChange={(e) => setEventScope(e.target.value)}
            >
              <option value="">Sin eventos asignados</option>
              <option value="all">Todos los eventos</option>
              {events.map(event => <option key={event.id} value={event.id}>{event.nombre} · {event.fechaInicio}</option>)}
            </select>
            {eventsError && <p role="alert" className="mt-1 text-xs text-destructive">No se pudo cargar la lista de eventos.</p>}
          </div>
          <div>
            <Label>Contraseña temporal</Label>
            <Input
              className="mt-1.5"
              value={form.password}
              onChange={(e) => setForm((c) => ({ ...c, password: e.target.value }))}
            />
          </div>
          <div className="flex items-end">
            <Button
              className="w-full bg-accent text-accent-foreground hover:opacity-90"
              onClick={submit}
              disabled={createUser.isPending}
            >
              <Plus className="mr-2 h-4 w-4" /> Crear
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden border-t-2 border-t-primary">
        <div className="overflow-x-auto p-4 sm:p-5">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Usuario</TableHead>
                <TableHead>Correo</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead>Acceso a eventos</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                    Cargando usuarios...
                  </TableCell>
                </TableRow>
              )}
              {!isLoading &&
                users.map((u) => (
                  <UserRow
                    key={u.id}
                    user={u}
                    eventNames={events.filter(event => u.eventoIds?.includes(event.id)).map(event => event.nombre)}
                    onSave={(payload) => updateUser.mutate({ id: u.id, payload })}
                    onReset={(password) => resetPassword.mutate({ id: u.id, password })}
                    onPermissions={() => setAccessUser(u)}
                  />
                ))}
            </TableBody>
          </Table>
        </div>
      </Card>
      <AccessDialog
        user={accessUser}
        events={events}
        open={!!accessUser}
        pending={updateAccess.isPending}
        onOpenChange={(open) => {
          if (!open) setAccessUser(null);
        }}
        onSave={(payload) => {
          if (accessUser) updateAccess.mutate({ id: accessUser.id, ...payload });
        }}
      />
    </div>
  );
}

function UserRow({
  user,
  eventNames,
  onSave,
  onReset,
  onPermissions,
}: {
  user: AdminUser;
  eventNames: string[];
  onSave: (payload: { rol: UserRole; activo: boolean }) => void;
  onReset: (password: string) => void;
  onPermissions: () => void;
}) {
  const [rol, setRol] = useState<UserRole>(user.rol);
  const [activo, setActivo] = useState(Boolean(Number(user.activo)));
  const [password, setPassword] = useState("123");
  return (
    <TableRow>
      <TableCell>
        <div className="font-medium text-foreground">{user.nombre}</div>
        <div className="text-xs text-muted-foreground">{user.id}</div>
      </TableCell>
      <TableCell className="text-sm">{user.correo}</TableCell>
      <TableCell>
        <select
          className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          value={rol}
          onChange={(e) => setRol(e.target.value as UserRole)}
        >
          {roles.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </TableCell>
      <TableCell className="max-w-56 whitespace-normal break-words text-sm">
        {user.rol === "Administrador" || user.accesoTodosEventos ? "Todos los eventos"
          : eventNames.length ? eventNames.join(", ") : "Sin eventos"}
      </TableCell>
      <TableCell>
        <button type="button" onClick={() => setActivo((v) => !v)}>
          <Badge
            className={
              activo
                ? "bg-success/15 text-success hover:bg-success/15"
                : "bg-destructive/15 text-destructive hover:bg-destructive/15"
            }
          >
            {activo ? "Activo" : "Inactivo"}
          </Badge>
        </button>
      </TableCell>
      <TableCell className="text-right">
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="outline" onClick={onPermissions}>
            <ShieldCheck className="mr-1 h-3 w-3" /> Eventos y permisos
          </Button>
          <Input
            className="h-9 w-32"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button size="sm" variant="outline" onClick={() => onReset(password)}>
            <KeyRound className="mr-1 h-3 w-3" /> Reset
          </Button>
          <Button size="sm" onClick={() => onSave({ rol, activo })}>
            <Save className="mr-1 h-3 w-3" /> Guardar
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

function AccessDialog({
  user,
  events,
  open,
  pending,
  onOpenChange,
  onSave,
}: {
  user: AdminUser | null;
  events: Awaited<ReturnType<typeof apiClient.events>>;
  open: boolean;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (payload: {
    permisos: PermissionKey[];
    accesoTodosEventos: boolean;
    eventoIds: string[];
  }) => void;
}) {
  const [permisos, setPermisos] = useState<PermissionKey[]>([]);
  const [allEvents, setAllEvents] = useState(true);
  const [eventIds, setEventIds] = useState<string[]>([]);

  useEffect(() => {
    if (user) {
      setPermisos((user.permisos ?? []).filter((item): item is PermissionKey => item !== "*"));
      setAllEvents(user.accesoTodosEventos === true);
      setEventIds(user.eventoIds ?? []);
    }
  }, [user]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Permisos de {user?.nombre}</DialogTitle>
          <DialogDescription>
            Controle las acciones disponibles y los eventos que puede consultar.
          </DialogDescription>
        </DialogHeader>
        {user?.rol === "Administrador" ? (
          <div className="rounded-md border bg-muted/30 p-4 text-sm">
            Los administradores tienen acceso completo a todas las funciones y eventos.
          </div>
        ) : (
          <div className="grid gap-6">
            <section>
              <h3 className="mb-3 font-medium">Acciones permitidas</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {permissionOptions.map((permission) => (
                  <label
                    key={permission.key}
                    className="flex items-start gap-3 rounded-md border p-3"
                  >
                    <Checkbox
                      checked={permisos.includes(permission.key)}
                      onCheckedChange={(checked) =>
                        setPermisos((current) =>
                          checked
                            ? [...current, permission.key]
                            : current.filter((item) => item !== permission.key),
                        )
                      }
                    />
                    <span>
                      <span className="block text-sm font-medium">{permission.label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {permission.description}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </section>
            <section>
              <h3 className="mb-3 font-medium">Eventos asignados</h3>
              <label className="mb-3 flex items-center gap-3 rounded-md border p-3">
                <Checkbox
                  checked={allEvents}
                  onCheckedChange={(checked) => setAllEvents(checked === true)}
                />
                <span className="text-sm font-medium">Puede acceder a todos los eventos</span>
              </label>
              {!allEvents && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {events.map((event) => (
                    <label key={event.id} className="flex items-start gap-3 rounded-md border p-3">
                      <Checkbox
                        checked={eventIds.includes(event.id)}
                        onCheckedChange={(checked) =>
                          setEventIds((current) =>
                            checked
                              ? [...current, event.id]
                              : current.filter((id) => id !== event.id),
                          )
                        }
                      />
                      <span className="text-sm">
                        <span className="block font-medium">{event.nombre}</span>
                        <span className="block text-xs text-muted-foreground">
                          {event.fechaInicio} · {event.lugar}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          {user?.rol !== "Administrador" && (
            <Button
              disabled={pending}
              onClick={() =>
                onSave({ permisos, accesoTodosEventos: allEvents, eventoIds: eventIds })
              }
            >
              <Save className="mr-2 h-4 w-4" /> {pending ? "Guardando..." : "Guardar permisos"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
