import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ClipboardCopy, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient, type EventItem } from "@/lib/api";

export function EventRegistrationSettings({ event }: { event: EventItem }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Link2 /> Inscripción en línea
        </Button>
      </DialogTrigger>
      {open && <SettingsForm event={event} close={() => setOpen(false)} />}
    </Dialog>
  );
}

function SettingsForm({ event, close }: { event: EventItem; close: () => void }) {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(event.registro?.habilitado ?? false);
  const url = new URL(`/inscripcion/${event.id}`, window.location.origin).href;
  const save = useMutation({
    mutationFn: (options: Parameters<typeof apiClient.updateRegistration>[1]) =>
      apiClient.updateRegistration(event.id, options),
    onSuccess: (updated) => {
      queryClient.setQueryData(["event", event.id], updated);
      void queryClient.invalidateQueries({ queryKey: ["events"] });
      void queryClient.invalidateQueries({ queryKey: ["public-registration", event.id] });
      toast.success("Configuración de inscripción guardada");
      close();
    },
  });

  function submit(submitEvent: FormEvent<HTMLFormElement>) {
    submitEvent.preventDefault();
    const form = new FormData(submitEvent.currentTarget);
    save.mutate({
      habilitado: enabled,
      etiqueta: String(form.get("etiqueta") ?? ""),
      logo: String(form.get("logo") ?? ""),
      ubicaciones: {},
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Enlace copiado");
    } catch {
      toast.error("Selecciona el enlace para copiarlo manualmente.");
    }
  }

  return (
    <DialogContent className="max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Inscripción en línea</DialogTitle>
        <DialogDescription>
          Configura el formulario público y comparte su enlace con los invitados.
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-2">
          <Checkbox
            id="registration-enabled"
            checked={enabled}
            onCheckedChange={(value) => setEnabled(value === true)}
          />
          <Label htmlFor="registration-enabled">Habilitar inscripción pública</Label>
        </div>
        <div className="space-y-2">
          <Label htmlFor="registration-label">Nombre del campo de institución</Label>
          <Input
            id="registration-label"
            name="etiqueta"
            defaultValue={event.registro?.etiqueta ?? "Iglesia"}
            maxLength={80}
            required
          />
          <p className="text-xs text-muted-foreground">
            Define la etiqueta que verá el participante, por ejemplo: Iglesia, Ministerio o
            Institución.
          </p>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <p className="text-sm font-medium">Provincia y municipio o distrito municipal</p>
          <p className="mt-1 text-xs text-muted-foreground">
            El formulario utiliza listas nacionales fijas basadas en el catálogo territorial de la
            ONE.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="registration-logo">Logo del evento o de la institución</Label>
          <Input
            id="registration-logo"
            name="logo"
            type="url"
            placeholder="https://"
            maxLength={500}
            defaultValue={event.registro?.logo}
          />
          <p className="text-xs text-muted-foreground">
            Opcional. Para incluirlo en el PNG, el servidor de la imagen debe permitir CORS.
          </p>
        </div>
        {event.registro?.habilitado && (
          <div className="space-y-2">
            <Label htmlFor="registration-link">Enlace de inscripción</Label>
            <div className="flex gap-2">
              <Input
                id="registration-link"
                readOnly
                value={url}
                onFocus={(e) => e.target.select()}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Copiar enlace"
                onClick={copyLink}
              >
                <ClipboardCopy />
              </Button>
            </div>
          </div>
        )}
        {save.error && (
          <p role="alert" className="text-sm text-destructive">
            {save.error.message}
          </p>
        )}
        <DialogFooter>
          <Button type="submit" disabled={save.isPending}>
            Guardar
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
