import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, RefreshCw, Save, Search, Send } from "lucide-react";
import { apiClient, type MailMessage, type MailSettings } from "@/lib/api";
import { PageHeader } from "@/components/common/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/correo")({ component: MailCenter });

function MailCenter() {
  const client = useQueryClient();
  const [event, setEvent] = useState("todos");
  const [status, setStatus] = useState("pendiente");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<MailMessage | null>(null);
  const [resend, setResend] = useState<MailMessage | null>(null);
  const [form, setForm] = useState<(MailSettings & { password: string }) | null>(null);
  const [testRecipient, setTestRecipient] = useState("");
  const settings = useQuery({ queryKey: ["mail-settings"], queryFn: apiClient.mailSettings });
  const events = useQuery({ queryKey: ["mail-events"], queryFn: apiClient.mailEvents });
  const history = useQuery({ queryKey: ["mail-history"], queryFn: apiClient.mailHistory, refetchInterval: 15000 });
  useEffect(() => {
    const timer = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => { if (settings.data) setForm({ ...settings.data, password: "" }); }, [settings.data]);
  const query = new URLSearchParams({ estado: status, q: debouncedSearch, pagina: String(page) });
  if (event !== "todos") query.set("evento", event);
  const messages = useQuery({ queryKey: ["mail-messages", event, status, debouncedSearch, page], queryFn: () => apiClient.mailMessages(query), refetchInterval: 15000 });
  const logs = useQuery({ queryKey: ["mail-logs", selected?.id], queryFn: () => apiClient.mailLogs(selected!.id), enabled: !!selected, refetchInterval: selected ? 15000 : false });
  const retry = useMutation({
    mutationFn: ({ id, force }: { id: string; force: boolean }) => apiClient.retryMail(id, force),
    onSuccess: result => {
      client.invalidateQueries({ queryKey: ["mail-messages"] });
      client.invalidateQueries({ queryKey: ["mail-logs"] });
      client.invalidateQueries({ queryKey: ["mail-history"] });
      if (result.correoConfirmacion === "enviado") toast.success("El servidor SMTP acepto el correo");
      else toast.error("El envio sigue pendiente. Consulta el historial del registro.");
      setResend(null);
    },
    onError: error => toast.error(error.message),
  });
  const save = useMutation({ mutationFn: () => apiClient.saveMailSettings(form!), onSuccess: data => { client.setQueryData(["mail-settings"], data); setForm({ ...data, password: "" }); toast.success("Configuracion SMTP guardada"); }, onError: error => toast.error(error.message) });
  const test = useMutation({ mutationFn: () => apiClient.testMail(testRecipient), onSuccess: () => toast.success("El servidor SMTP acepto el correo de prueba"), onError: error => toast.error(error.message), onSettled: () => client.invalidateQueries({ queryKey: ["mail-history"] }) });
  const totalPages = Math.max(1, Math.ceil((messages.data?.total ?? 0) / 50));

  return <div>
    <PageHeader title="Centro de correo" subtitle="Confirmaciones de inscripcion y configuracion SMTP." />
    <Tabs defaultValue="messages">
      <TabsList className="mb-5 flex h-auto w-fit max-w-full flex-wrap"><TabsTrigger value="messages">Confirmaciones</TabsTrigger><TabsTrigger value="history">Historial</TabsTrigger><TabsTrigger value="settings">Configuracion SMTP</TabsTrigger></TabsList>
      <TabsContent value="messages" className="space-y-4">
        <div className="grid gap-3 md:grid-cols-[1fr_200px_1fr_auto]">
          <Select value={event} onValueChange={value => { setEvent(value); setPage(1); }}><SelectTrigger aria-label="Evento"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos">Todos los eventos</SelectItem>{events.data?.map(item => <SelectItem key={item.id} value={item.id}>{item.nombre}</SelectItem>)}</SelectContent></Select>
          <Select value={status} onValueChange={value => { setStatus(value); setPage(1); }}><SelectTrigger aria-label="Estado de correo"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="pendiente">Pendientes</SelectItem><SelectItem value="enviado">Aceptados por SMTP</SelectItem><SelectItem value="todos">Todos</SelectItem></SelectContent></Select>
          <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9" placeholder="Buscar nombre o correo..." value={search} onChange={e => setSearch(e.target.value)} /></div>
          <Button variant="outline" disabled={messages.isFetching} onClick={() => messages.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Actualizar</Button>
        </div>
        {messages.error && <p role="alert" className="text-destructive">{messages.error.message}</p>}
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table><TableHeader><TableRow><TableHead>Invitado / correo</TableHead><TableHead>Evento</TableHead><TableHead>Estado</TableHead><TableHead>Intentos</TableHead><TableHead>Ultimo error</TableHead><TableHead className="text-right">Acciones</TableHead></TableRow></TableHeader>
            <TableBody>
              {messages.isLoading && <TableRow><TableCell colSpan={6}>Cargando confirmaciones...</TableCell></TableRow>}
              {!messages.isLoading && !messages.error && !messages.data?.items.length && <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">No hay confirmaciones para esta seleccion.</TableCell></TableRow>}
              {messages.data?.items.map(item => <TableRow key={item.id}>
                <TableCell><div className="font-medium">{item.nombre}</div><div className="text-xs text-muted-foreground break-all">{item.correo}</div></TableCell>
                <TableCell>{item.evento}</TableCell><TableCell><Badge variant="outline">{item.enviado ? "Aceptado por SMTP" : "Pendiente"}</Badge>{item.enviado && <div className="mt-1 text-xs text-muted-foreground">{item.enviado}</div>}</TableCell>
                <TableCell>{item.intentos}</TableCell><TableCell className="max-w-64 whitespace-normal break-words text-xs">{item.ultimoError || (Number(item.intentos) === 0 ? "Sin historial previo" : "—")}</TableCell>
                <TableCell><div className="flex justify-end gap-1"><Button variant="ghost" size="icon" title="Ver historial" aria-label={`Historial de ${item.nombre}`} onClick={() => setSelected(item)}><History className="h-4 w-4" /></Button><Button variant="outline" size="sm" disabled={retry.isPending} onClick={() => item.enviado ? setResend(item) : retry.mutate({ id: item.id, force: false })}><Send className="mr-2 h-4 w-4" />{item.enviado ? "Reenviar" : "Reintentar"}</Button></div></TableCell>
              </TableRow>)}
            </TableBody></Table>
        </div>
        <div className="flex items-center justify-between gap-3 text-sm"><span>{messages.data?.total ?? 0} confirmaciones</span><div className="flex items-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Anterior</Button><span>{page} / {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => setPage(value => value + 1)}>Siguiente</Button></div></div>
      </TabsContent>
      <TabsContent value="history" className="space-y-3">
        <p className="text-sm text-muted-foreground">Ultimos 100 intentos, incluyendo pruebas SMTP.</p>
        {history.error && <p role="alert" className="text-destructive">{history.error.message}</p>}
        <Table><TableHeader><TableRow><TableHead>Fecha</TableHead><TableHead>Destinatario</TableHead><TableHead>Estado</TableHead><TableHead>Detalle</TableHead></TableRow></TableHeader><TableBody>
          {history.data?.length === 0 && <TableRow><TableCell colSpan={4}>Todavia no hay intentos registrados.</TableCell></TableRow>}
          {history.data?.map(log => <TableRow key={log.id}><TableCell>{log.creado}</TableCell><TableCell className="break-all">{log.destinatario}</TableCell><TableCell><Badge variant="outline">{log.estado}</Badge></TableCell><TableCell className="max-w-md whitespace-normal break-words">{log.error || (log.estado === 'aceptado' ? 'Aceptado por el servidor SMTP' : 'Envio en proceso')}</TableCell></TableRow>)}
        </TableBody></Table>
      </TabsContent>
      <TabsContent value="settings">
        {settings.error && <p role="alert" className="text-destructive">{settings.error.message}</p>}
        {!form && settings.isLoading && <p>Cargando configuracion...</p>}
        {form && <div className="max-w-3xl space-y-7">
          <form className="grid gap-5 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); save.mutate(); }}>
            {([['smtp_host','Servidor SMTP'],['smtp_username','Usuario SMTP'],['from_address','Correo remitente'],['from_name','Nombre del remitente'],['public_base_url','URL publica del sitio']] as const).map(([key,label]) => <div key={key} className={key === 'public_base_url' ? 'sm:col-span-2' : ''}><Label htmlFor={key}>{label}</Label><Input id={key} className="mt-1.5" type={key === 'from_address' ? 'email' : key === 'public_base_url' ? 'url' : 'text'} required value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} /></div>)}
            <div><Label htmlFor="smtp_port">Puerto</Label><Input id="smtp_port" className="mt-1.5" type="number" min={1} max={65535} required value={form.smtp_port} onChange={e => setForm({ ...form, smtp_port: Number(e.target.value) })} /></div>
            <div><Label>Cifrado</Label><Select value={form.smtp_encryption} onValueChange={value => setForm({ ...form, smtp_encryption: value as 'ssl' | 'starttls' })}><SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ssl">SSL/TLS</SelectItem><SelectItem value="starttls">STARTTLS</SelectItem></SelectContent></Select></div>
            <div className="sm:col-span-2"><Label htmlFor="smtp_password">Contrasena SMTP</Label><Input id="smtp_password" autoComplete="new-password" className="mt-1.5" type="password" value={form.password} placeholder={form.has_password ? 'Configurada; dejar vacio para conservar' : 'Contrasena del buzon SMTP'} onChange={e => setForm({ ...form, password: e.target.value })} /></div>
            <div><Button type="submit" disabled={save.isPending}><Save className="mr-2 h-4 w-4" />{save.isPending ? 'Guardando...' : 'Guardar configuracion'}</Button></div>
          </form>
          <form className="border-t pt-6" onSubmit={e => { e.preventDefault(); test.mutate(); }}><Label htmlFor="test_recipient">Destinatario de prueba</Label><div className="mt-1.5 flex flex-wrap gap-3"><Input id="test_recipient" type="email" className="min-w-0 flex-1 basis-60" required value={testRecipient} onChange={e => setTestRecipient(e.target.value)} /><Button type="submit" variant="outline" disabled={test.isPending || save.isPending}><Send className="mr-2 h-4 w-4" />{test.isPending ? 'Enviando...' : 'Enviar prueba'}</Button></div>{test.error && <p role="alert" className="mt-2 text-sm text-destructive">{test.error.message}</p>}</form>
        </div>}
      </TabsContent>
    </Tabs>
    <Dialog open={!!selected} onOpenChange={open => { if (!open) setSelected(null); }}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Historial de correo</DialogTitle><DialogDescription>{selected?.nombre} · {selected?.correo}</DialogDescription></DialogHeader><div className="max-h-96 overflow-y-auto">{logs.isLoading && <p>Cargando historial...</p>}{logs.error && <p role="alert" className="text-destructive">{logs.error.message}</p>}{logs.data?.length === 0 && <p>No hay intentos registrados. El historial comienza al activar el centro de correo.</p>}{logs.data?.map(log => <div key={log.id} className="border-b py-3"><div className="flex justify-between gap-3 text-sm"><Badge variant="outline">{log.estado}</Badge><span>{log.creado}</span></div>{log.error && <p className="mt-2 break-words text-sm text-destructive">{log.error}</p>}</div>)}</div></DialogContent></Dialog>
    <Dialog open={!!resend} onOpenChange={open => { if (!open) setResend(null); }}><DialogContent><DialogHeader><DialogTitle>Reenviar confirmacion</DialogTitle><DialogDescription>El servidor ya acepto un correo para {resend?.correo}. Se enviara una nueva copia del mismo pase.</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setResend(null)}>Cancelar</Button><Button disabled={retry.isPending} onClick={() => resend && retry.mutate({ id: resend.id, force: true })}><Send className="mr-2 h-4 w-4" />Reenviar</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}
