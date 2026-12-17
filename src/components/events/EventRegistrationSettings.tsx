import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ClipboardCopy, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { InstitutionLogos } from "@/components/common/InstitutionLogos";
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
import { confirmationEmail } from "@/lib/confirmation-email";
import {
  ciamiEventId,
  legacyRegistrationPoster,
  maxRegistrationImages,
  prepareRegistrationImage,
  registrationColors,
  registrationTheme,
  suggestRegistrationColors,
} from "@/lib/registration-appearance";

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
  const [showInstitutionLogos, setShowInstitutionLogos] = useState(
    event.registro?.mostrarLogosInstitucionales ?? true,
  );
  const [colors, setColors] = useState({ ...registrationColors, ...event.registro?.colores });
  const [label, setLabel] = useState(event.registro?.etiqueta ?? "Iglesia");
  const [logo, setLogo] = useState(event.registro?.logo ?? "");
  const [previewIndex, setPreviewIndex] = useState(0);
  const [emailImageSelection, setEmailImageSelection] = useState<number | null>(null);
  const [images, setImages] = useState(
    event.registro?.imagenes ?? (event.id === ciamiEventId && event.registro ? [legacyRegistrationPoster] : []),
  );
  const [preparingImages, setPreparingImages] = useState(false);
  const [imageError, setImageError] = useState("");
  const [suggestion, setSuggestion] = useState<{
    images: string[];
    colors: Awaited<ReturnType<typeof suggestRegistrationColors>>;
  }>();
  useEffect(() => {
    if (!images.length) return;
    let current = true;
    void suggestRegistrationColors(images).then((colors) => {
      if (current) setSuggestion({ images, colors });
    });
    return () => {
      current = false;
    };
  }, [images]);
  const palette = suggestion?.images === images ? suggestion.colors : null;
  const previewImage = images[Math.min(previewIndex, images.length - 1)];
  const url = new URL(`/inscripcion/${event.id}`, window.location.origin).href;
  const email =
    emailImageSelection === null
      ? null
      : confirmationEmail({
          eventName: event.nombre,
          guestName: "[Nombre del invitado]",
          date:
            event.fechaInicio === event.fechaFin
              ? event.fechaInicio
              : `${event.fechaInicio} – ${event.fechaFin}`,
          time: event.sesiones.length === 1 ? event.sesiones[0].inicio : undefined,
          venue: event.lugar,
          colors,
          institutionLogos: showInstitutionLogos
            ? [
                { src: new URL("/logo-asde.png", url).href, alt: "Alcaldía de Santo Domingo Este" },
                { src: new URL("/logo-cf.png", url).href, alt: "Costa del Faro" },
              ]
            : [],
          images: images.map((image) => new URL(image, url).href),
          imageIndex: Math.floor(emailImageSelection * images.length),
        });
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
    if (preparingImages || save.isPending) return;
    const form = new FormData(submitEvent.currentTarget);
    save.mutate({
      habilitado: enabled,
      mostrarLogosInstitucionales: showInstitutionLogos,
      etiqueta: String(form.get("etiqueta") ?? ""),
      logo: String(form.get("logo") ?? ""),
      imagenes: images,
      colores: colors,
      ubicaciones: {},
    });
  }

  async function selectImages(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length) return;
    setImageError("");
    if (images.length + files.length > maxRegistrationImages) {
      setImageError(`Puedes seleccionar hasta ${maxRegistrationImages} imágenes.`);
      return;
    }
    setPreparingImages(true);
    try {
      const prepared: string[] = [];
      for (const file of files) prepared.push(await prepareRegistrationImage(file));
      setImages((current) => [...current, ...prepared]);
    } catch (error) {
      setImageError(
        error instanceof Error ? error.message : "No se pudieron preparar las imágenes.",
      );
    } finally {
      setPreparingImages(false);
    }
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
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-6xl">
      <DialogHeader>
        <DialogTitle>Inscripción en línea</DialogTitle>
        <DialogDescription>
          Configura el formulario público y comparte su enlace con los invitados.
        </DialogDescription>
      </DialogHeader>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <form onSubmit={submit} className="min-w-0 space-y-4">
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
              value={label}
              onChange={(event) => setLabel(event.target.value)}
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
            <div className="flex items-center gap-2">
              <Checkbox
                id="registration-institution-logos"
                checked={showInstitutionLogos}
                onCheckedChange={(value) => setShowInstitutionLogos(value === true)}
              />
              <Label htmlFor="registration-institution-logos">Mostrar logos institucionales</Label>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="registration-logo">Logo del evento o de la institución</Label>
            <Input
              id="registration-logo"
              name="logo"
              type="url"
              placeholder="https://"
              maxLength={500}
              value={logo}
              onChange={(event) => setLogo(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Opcional. Para incluirlo en el PNG, el servidor de la imagen debe permitir CORS.
            </p>
          </div>
          <fieldset className="space-y-3">
            <legend className="mb-2 text-sm font-medium">Colores del formulario</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {(
                [
                  ["fondo", "Fondo exterior"],
                  ["encabezado", "Encabezado"],
                  ["afiche", "Fondo del afiche"],
                  ["datos", "Fondo de los datos"],
                  ["principal", "Botón y detalles"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <Label htmlFor={`registration-color-${key}`}>{label}</Label>
                  <Input
                    id={`registration-color-${key}`}
                    type="color"
                    className="px-1 py-1"
                    value={colors[key] ?? registrationColors[key]}
                    onChange={(event) => setColors({ ...colors, [key]: event.target.value })}
                  />
                </div>
              ))}
            </div>
            {palette && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
                <div className="flex gap-1" aria-label="Paleta sugerida según las imágenes">
                  {Object.entries(palette).map(([key, color]) => (
                    <span
                      key={key}
                      className="size-5 rounded border"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setColors(palette)}
                >
                  Aplicar colores sugeridos
                </Button>
              </div>
            )}
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor="registration-images">Imágenes del formulario</Label>
            <Input
              id="registration-images"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              disabled={preparingImages || save.isPending}
              onChange={selectImages}
              aria-describedby="registration-images-help"
            />
            <p id="registration-images-help" className="text-xs text-muted-foreground">
              Selecciona hasta {maxRegistrationImages} imágenes. Si eliges varias, se mostrarán en
              un carrusel en el orden de selección.
            </p>
            {preparingImages && (
              <p role="status" className="text-sm">
                Preparando imágenes…
              </p>
            )}
            {imageError && (
              <p role="alert" className="text-sm text-destructive">
                {imageError}
              </p>
            )}
            {images.length > 0 && (
              <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {images.map((image, index) => (
                  <li key={index} className="overflow-hidden rounded-lg border">
                    <button
                      type="button"
                      className="block w-full focus-visible:ring-2 focus-visible:ring-inset"
                      aria-label={`Vista previa de imagen ${index + 1}`}
                      aria-pressed={
                        image === previewImage &&
                        index === Math.min(previewIndex, images.length - 1)
                      }
                      onClick={() => setPreviewIndex(index)}
                    >
                      <img
                        src={image}
                        alt={`Imagen ${index + 1}`}
                        className="h-24 w-full bg-muted object-contain"
                      />
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-full"
                      aria-label={`Quitar imagen ${index + 1}`}
                      disabled={save.isPending}
                      onClick={() => setImages((current) => current.filter((_, i) => i !== index))}
                    >
                      Quitar
                    </Button>
                  </li>
                ))}
              </ol>
            )}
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
            <Button type="submit" disabled={save.isPending || preparingImages}>
              Guardar
            </Button>
          </DialogFooter>
        </form>
        <section
          className="order-first min-w-0 space-y-2 lg:sticky lg:top-0 lg:order-none"
          aria-label="Vista previa de la inscripción y el correo"
        >
          <h3 className="text-sm font-semibold">Vista previa</h3>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={email ? "outline" : "default"}
              aria-pressed={!email}
              onClick={() => setEmailImageSelection(null)}
            >
              Formulario
            </Button>
            <Button
              type="button"
              size="sm"
              variant={email ? "default" : "outline"}
              aria-pressed={!!email}
              onClick={() => setEmailImageSelection(Math.random())}
            >
              Correo de confirmación
            </Button>
          </div>
          {email ? (
            <div className="space-y-2">
              <p className="break-words text-sm">
                <strong>Asunto</strong> · {email.subject}
              </p>
              <iframe
                title="Plantilla del correo de confirmación"
                srcDoc={email.html}
                sandbox=""
                className="h-[32rem] w-full rounded-lg border"
              />
              <p className="text-xs text-muted-foreground">Adjunto · pase.png</p>
            </div>
          ) : (
            <div style={registrationTheme(colors)} className="rounded-xl p-3">
              <div
                className={`overflow-hidden rounded-lg border-t-4 border-[var(--registration-primary)] ${previewImage ? "grid grid-cols-[2fr_3fr]" : ""}`}
              >
                {previewImage && (
                  <div className="bg-[var(--registration-poster)] p-2 text-center text-[color:var(--registration-poster-text)] sm:p-3">
                    <img
                      src={previewImage}
                      alt="Afiche en la vista previa"
                      className="mx-auto max-h-52 w-full rounded object-contain"
                    />
                    <p className="mt-2 text-xs underline">Abrir afiche completo</p>
                  </div>
                )}
                <div className="min-w-0">
                  <div className="space-y-2 bg-[var(--registration-header)] p-3 text-[color:var(--registration-header-text)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {showInstitutionLogos && <InstitutionLogos className="h-7 w-20" />}
                      {/^https:\/\//i.test(logo) && (
                        <img
                          src={logo}
                          alt="Logo del evento"
                          referrerPolicy="no-referrer"
                          className="h-7 max-w-16 object-contain"
                        />
                      )}
                    </div>
                    <p className="border-l-2 border-[var(--registration-primary)] pl-2 text-sm font-bold [overflow-wrap:anywhere]">
                      {event.nombre}
                    </p>
                    {event.descripcion && (
                      <p className="line-clamp-3 text-xs [overflow-wrap:anywhere]">
                        {event.descripcion}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2 bg-[var(--registration-fields)] p-3 text-[color:var(--registration-fields-text)]">
                    <p className="text-xs font-bold">Datos personales</p>
                    {["Cédula o documento", "Nombre completo", label.trim() || "Iglesia"].map(
                      (field, index) => (
                        <div key={index} className="space-y-1">
                          <p className="text-xs [overflow-wrap:anywhere]">{field} *</p>
                          <div className="h-6 rounded border border-slate-300 bg-white" />
                        </div>
                      ),
                    )}
                    <div className="rounded bg-[var(--registration-primary)] px-2 py-1.5 text-center text-xs font-semibold text-[color:var(--registration-button-text)]">
                      Confirmar registro
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </DialogContent>
  );
}
