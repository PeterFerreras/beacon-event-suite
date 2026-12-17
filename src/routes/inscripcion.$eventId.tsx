import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Pause, Play } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { InstitutionLogos } from "@/components/common/InstitutionLogos";
import { PublicEventPass } from "@/components/events/PublicEventPass";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient, type RegistrationForm } from "@/lib/api";
import { DOMINICAN_LOCATIONS } from "@/lib/dominican-locations";
import {
  registrationTheme,
  ciamiEventId,
  legacyRegistrationPoster,
  registrationColors,
} from "@/lib/registration-appearance";

export const Route = createFileRoute("/inscripcion/$eventId")({
  head: () => ({ meta: [{ title: "Registro en línea" }, { name: "robots", content: "noindex" }] }),
  component: RegistrationPage,
});

function RegistrationSelect({
  name,
  label,
  description,
  options,
  value,
  onChange,
  disabled,
}: {
  name: string;
  label: string;
  description: string;
  options: string[];
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const descriptionId = `${id}-description`;
  return (
    <div className="space-y-2.5">
      <Label htmlFor={id} className="font-semibold">
        {label} <span className="text-inherit">*</span>
      </Label>
      <select
        id={id}
        name={name}
        aria-describedby={descriptionId}
        className="h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-950 shadow-sm outline-none transition-colors focus:border-[#1f6ac6] focus:ring-2 focus:ring-[#9bcf20]/40 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
        required
        disabled={disabled}
        value={value}
        defaultValue={value === undefined ? "" : undefined}
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
      >
        <option value="">Selecciona una opción</option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <p id={descriptionId} className="text-xs leading-relaxed">
        {description}
      </p>
    </div>
  );
}

function formatEventDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return date;
  return new Intl.DateTimeFormat("es-DO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function RegistrationPage() {
  const { eventId } = Route.useParams();
  return <Registration key={eventId} eventId={eventId} />;
}

function RegistrationImages({ images, eventName }: { images: string[]; eventName: string }) {
  const [selected, setSelected] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const index = selected % images.length;
  const image = images[index];
  const [preview, setPreview] = useState<{ image: string; url: string }>();

  useEffect(() => {
    if (images.length < 2 || paused || hovered || focused) return;
    const interval = window.setInterval(() => {
      if (!document.hidden) setSelected((current) => (current + 1) % images.length);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [images.length, paused, hovered, focused]);

  useEffect(() => {
    if (!image.startsWith("data:")) return;
    const controller = new AbortController();
    let url: string | undefined;
    void fetch(image, { signal: controller.signal })
      .then((response) => response.blob())
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setPreview({ image, url });
      })
      .catch(() => {});
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [image]);

  const previewUrl = image.startsWith("data:")
    ? preview?.image === image
      ? preview.url
      : undefined
    : image;

  return (
    <aside
      className="bg-[var(--registration-poster)] p-4 sm:p-6 lg:p-8"
      aria-label="Imágenes del evento"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <div className="space-y-3 lg:sticky lg:top-8">
        <a
          href={previewUrl}
          target="_blank"
          rel="noreferrer"
          aria-label="Abrir afiche completo en una pestaña nueva"
          className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          <img
            src={image}
            alt={`${eventName} · Imagen ${index + 1} de ${images.length}`}
            className="mx-auto max-h-[28rem] w-full rounded-lg object-contain lg:max-h-[75vh]"
          />
        </a>
        {images.length > 1 && (
          <div className="mx-auto flex w-fit items-center gap-3 rounded-full bg-white p-1 text-slate-900 shadow">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-full"
              aria-label="Imagen anterior"
              onClick={() => setSelected((index + images.length - 1) % images.length)}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <span
              className="text-sm tabular-nums"
              aria-live={paused || hovered || focused ? "polite" : "off"}
            >
              {index + 1} de {images.length}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-full"
              aria-label="Imagen siguiente"
              onClick={() => setSelected((index + 1) % images.length)}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-full"
              aria-label={paused ? "Reanudar rotación" : "Pausar rotación"}
              onClick={() => setPaused((current) => !current)}
            >
              {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            </Button>
          </div>
        )}
        <a
          href={previewUrl}
          target="_blank"
          rel="noreferrer"
          className="mx-auto block w-fit rounded px-3 py-1 text-sm font-medium text-[color:var(--registration-poster-text)] underline"
        >
          Abrir afiche completo
        </a>
      </div>
    </aside>
  );
}

function Registration({ eventId }: { eventId: string }) {
  const [province, setProvince] = useState("");
  const requestKey = useRef("");
  const successHeadingRef = useRef<HTMLHeadingElement>(null);
  const storageKey = `event-registration-request:${eventId}`;
  const passStorageKey = `event-registration-pass:${eventId}`;
  const [savedPass, setSavedPass] = useState<{ codigo: string; correoConfirmacion?: string } | null>(null);
  const registration = useQuery({
    queryKey: ["public-registration", eventId],
    queryFn: () => apiClient.registration(eventId),
    retry: false,
  });
  const submit = useMutation({
    mutationFn: (form: RegistrationForm) => apiClient.register(eventId, form, requestKey.current),
    onSuccess: saveConfirmation,
  });
  const retryEmail = useMutation({
    mutationFn: (code: string) => apiClient.retryPassEmail(code),
    onSuccess: (result) => {
      const code = submit.data?.codigo ?? savedPass?.codigo;
      if (code) saveConfirmation({ codigo: code, ...result });
    },
  });
  const confirmation = savedPass ?? submit.data;
  const mailStatus = retryEmail.data?.correoConfirmacion ?? confirmation?.correoConfirmacion;

  function saveConfirmation(result: { codigo: string; correoConfirmacion?: string }) {
    setSavedPass(result);
    try { localStorage.setItem(passStorageKey, JSON.stringify(result)); } catch { /* Storage may be disabled. */ }
    clearRequestKey(result);
  }

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(passStorageKey) ?? 'null');
      if (saved && /^[a-f0-9]{32}$/.test(saved.codigo)) setSavedPass(saved);
      else setSavedPass(null);
    } catch { setSavedPass(null); }
  }, [passStorageKey]);

  function clearRequestKey(result: { correoConfirmacion?: string }) {
    if (result.correoConfirmacion !== "pendiente") {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // The in-memory key still covers retries while the form stays open.
      }
    }
  }

  useEffect(() => {
    if (submit.data) successHeadingRef.current?.focus();
  }, [submit.data]);

  function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submit.isPending) return;
    if (!requestKey.current) {
      const generated = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      requestKey.current = generated;
      try {
        const saved = sessionStorage.getItem(storageKey);
        if (saved && /^[a-f0-9]{32}$/.test(saved)) requestKey.current = saved;
        else sessionStorage.setItem(storageKey, generated);
      } catch {
        // Registration still works if browser storage is disabled.
      }
    }
    submit.mutate(Object.fromEntries(new FormData(event.currentTarget)) as RegistrationForm);
  }

  const data = registration.data;
  const colors = data?.registro.colores ?? registrationColors;
  const images = data ? (data.registro.imagenes ?? (eventId === ciamiEventId ? [legacyRegistrationPoster] : [])) : [];
  const appearance = registrationTheme(colors);
  const showInstitutionLogos = data?.registro.mostrarLogosInstitucionales ?? true;
  return (
    <main className="min-h-screen px-4 py-8 sm:py-12" style={appearance}>
      {confirmation ? (
        <div className="mx-auto max-w-2xl space-y-4 rounded-2xl bg-white p-5 shadow-2xl sm:p-8">
          <div className="rounded-xl border-l-4 border-[#9bcf20] bg-[#eef6ff] p-4 text-center">
            <h1
              ref={successHeadingRef}
              role="status"
              tabIndex={-1}
              className="font-semibold focus:outline-none"
            >
              Registro confirmado
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Guarda tu QR para presentarlo al llegar al evento.
            </p>
            {mailStatus === "enviado" && (
              <p className="mt-1 text-sm text-slate-600">Enviamos el pase a tu correo.</p>
            )}
            {mailStatus === "pendiente" && (
              <div className="mt-2 space-y-2">
                <p aria-live="polite" className="text-sm text-slate-600">
                  {retryEmail.isPending
                    ? "Enviando la confirmación…"
                    : "La confirmación por correo está pendiente."}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={retryEmail.isPending}
                  onClick={() => retryEmail.mutate(confirmation.codigo)}
                >
                  Reintentar envío
                </Button>
                {retryEmail.isError && <p role="alert" className="text-sm text-red-700">{retryEmail.error.message}</p>}
              </div>
            )}
          </div>
          <PublicEventPass code={confirmation.codigo} />
          <Button asChild variant="outline" className="w-full border-[#1f6ac6] text-[#092b75]">
            <Link to="/pase/$code" params={{ code: confirmation.codigo }}>
              Abrir enlace del pase
            </Link>
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => {
            try { localStorage.removeItem(passStorageKey); sessionStorage.removeItem(storageKey); } catch { /* Storage may be disabled. */ }
            setSavedPass(null); submit.reset(); retryEmail.reset(); requestKey.current = '';
          }}>Registrar otra persona</Button>
        </div>
      ) : (
        <Card
          className={`mx-auto overflow-hidden border-x-0 border-t-8 border-b-0 border-[var(--registration-primary)] bg-white py-0 shadow-2xl ${images.length ? "max-w-7xl" : "max-w-3xl"}`}
        >
          <div
            className={
              images.length ? "lg:grid lg:grid-cols-[minmax(320px,2fr)_minmax(0,3fr)]" : undefined
            }
          >
            {data && images.length > 0 && (
              <RegistrationImages images={images} eventName={data.nombre} />
            )}

            <div className="min-w-0 bg-[var(--registration-fields)]">
              <header className="bg-[var(--registration-header)] px-6 py-7 text-[var(--registration-header-text)] sm:px-10 sm:py-9 lg:px-12">
                {(showInstitutionLogos || data?.registro.logo) && (
                  <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                    {showInstitutionLogos && <InstitutionLogos className="h-11 w-32" />}
                    {data?.registro.logo && (
                      <img
                        src={data.registro.logo}
                        alt="Logo del evento"
                        className="h-11 max-w-28 object-contain"
                        referrerPolicy="no-referrer"
                      />
                    )}
                  </div>
                )}
                <div className="border-l-4 border-[var(--registration-primary)] pl-4 sm:pl-5">
                  <p className="text-xs font-bold tracking-[0.18em] uppercase">Registro en línea</p>
                  <h1 className="font-display mt-2 text-3xl leading-tight font-bold [overflow-wrap:anywhere] sm:text-4xl">
                    {data?.nombre ?? "Inscripción al evento"}
                  </h1>
                  <p className="mt-3 max-w-3xl text-sm leading-6 [overflow-wrap:anywhere] sm:text-base">
                    {data?.descripcion?.trim() ||
                      "Completa este formulario para reservar tu participación en este encuentro de actualización, formación y conexión ministerial."}
                  </p>
                </div>
                {data && (
                  <div className="mt-6 grid gap-3 text-sm text-slate-700 sm:grid-cols-2">
                    <div className="flex min-w-0 items-start gap-2 rounded-lg bg-white px-3 py-3 shadow-sm">
                      <CalendarDays
                        className="mt-0.5 size-4 shrink-0 text-[#0b5fac]"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        {formatEventDate(data.fechaInicio)}
                        {data.fechaFin !== data.fechaInicio &&
                          ` al ${formatEventDate(data.fechaFin)}`}
                      </span>
                    </div>
                    <div className="flex min-w-0 items-start gap-2 rounded-lg bg-white px-3 py-3 shadow-sm">
                      <MapPin
                        className="mt-0.5 size-4 shrink-0 text-[#0b5fac]"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 [overflow-wrap:anywhere]">{data.lugar}</span>
                    </div>
                  </div>
                )}
              </header>
              <CardContent className="space-y-7 p-6 text-[color:var(--registration-fields-text)] sm:p-10 lg:px-12 lg:py-11">
                {registration.isPending && (
                  <p role="status" className="text-center text-sm">
                    Cargando formulario...
                  </p>
                )}
                {registration.isError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
                  >
                    {registration.error.message}
                  </p>
                )}
                {data && (
                  <form onSubmit={register} className="space-y-7">
                    <div className="border-l-4 border-current pl-4">
                      <h2 className="font-display text-xl font-semibold">
                        Reserva tu participación
                      </h2>
                      <p className="mt-1 text-sm leading-6">
                        Completa los campos obligatorios. La información será utilizada para validar
                        tu acceso al evento.
                      </p>
                    </div>
                    <fieldset disabled={submit.isPending} className="space-y-8">
                      <legend className="sr-only">Datos para la inscripción</legend>

                      <section aria-labelledby="personal-data-title" className="space-y-4">
                        <div className="flex items-center gap-3">
                          <h2
                            id="personal-data-title"
                            className="font-display text-lg font-semibold"
                          >
                            Datos personales
                          </h2>
                          <span className="h-px flex-1 bg-slate-200" />
                        </div>
                        <div className="grid gap-5 sm:grid-cols-2">
                          {[
                            {
                              name: "cedula",
                              label: "Cédula o documento",
                              description: "Documento que el participante presentará al ingresar.",
                              max: 100,
                            },
                            {
                              name: "nombre",
                              label: "Nombre completo",
                              description: "Nombre y apellidos como deben aparecer en el registro.",
                              auto: "name",
                              max: 180,
                            },
                            {
                              name: "telefono",
                              label: "Teléfono",
                              description:
                                "Número donde la organización puede contactar al participante.",
                              type: "tel",
                              auto: "tel",
                              max: 50,
                            },
                            {
                              name: "correo",
                              label: "Correo electrónico (opcional)",
                              description: "Dirección de contacto del participante.",
                              type: "email",
                              auto: "email",
                              max: 190,
                            },
                          ].map(({ name, label, description, type, auto, max }) => {
                            const descriptionId = `${name}-description`;
                            const required = name !== "correo";
                            return (
                              <div key={name} className="space-y-2.5">
                                <Label htmlFor={name} className="font-semibold">
                                  {label}
                                  {required && " *"}
                                </Label>
                                <Input
                                  id={name}
                                  name={name}
                                  type={type}
                                  autoComplete={auto}
                                  maxLength={max}
                                  aria-describedby={descriptionId}
                                  className="h-12 rounded-lg border-slate-300 bg-white text-slate-950 focus-visible:border-[#1f6ac6] focus-visible:ring-[#9bcf20]/40"
                                  required={required}
                                />
                                <p id={descriptionId} className="text-xs leading-relaxed">
                                  {description}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </section>

                      <section aria-labelledby="location-title" className="space-y-4">
                        <div className="flex items-center gap-3">
                          <h2 id="location-title" className="font-display text-lg font-semibold">
                            Ubicación
                          </h2>
                          <span className="h-px flex-1 bg-slate-200" />
                        </div>
                        <div className="grid gap-5 sm:grid-cols-2">
                          <RegistrationSelect
                            name="provincia"
                            label="Provincia"
                            description="Provincia donde reside o desarrolla su labor ministerial."
                            options={Object.keys(DOMINICAN_LOCATIONS)}
                            value={province}
                            onChange={setProvince}
                          />
                          <RegistrationSelect
                            key={province}
                            name="municipio"
                            label="Municipio o distrito municipal"
                            description="Selecciona la demarcación correspondiente a la provincia elegida."
                            options={[...(DOMINICAN_LOCATIONS[province] ?? [])]}
                            disabled={!province}
                          />
                          <div className="space-y-2.5">
                            <Label htmlFor="registration-sector" className="font-semibold">
                              Sector *
                            </Label>
                            <Input
                              id="registration-sector"
                              name="sector"
                              maxLength={100}
                              required
                              aria-describedby="registration-sector-description"
                              className="h-12 rounded-lg border-slate-300 bg-white text-slate-950 focus-visible:border-[#1f6ac6] focus-visible:ring-[#9bcf20]/40"
                            />
                            <p
                              id="registration-sector-description"
                              className="text-xs leading-relaxed"
                            >
                              Escribe el nombre de tu sector o barrio.
                            </p>
                          </div>
                        </div>
                      </section>

                      <section aria-labelledby="ministry-title" className="space-y-4">
                        <div className="flex items-center gap-3">
                          <h2 id="ministry-title" className="font-display text-lg font-semibold">
                            Información ministerial
                          </h2>
                          <span className="h-px flex-1 bg-slate-200" />
                        </div>
                        <div className="grid gap-5 sm:grid-cols-2">
                          <div className="space-y-2.5">
                            <Label htmlFor="institucion" className="font-semibold">
                              {data.registro.etiqueta} <span className="text-inherit">*</span>
                            </Label>
                            <Input
                              id="institucion"
                              name="institucion"
                              maxLength={180}
                              aria-describedby="institucion-description"
                              className="h-12 rounded-lg border-slate-300 bg-white text-slate-950 focus-visible:border-[#1f6ac6] focus-visible:ring-[#9bcf20]/40"
                              required
                            />
                            <p id="institucion-description" className="text-xs leading-relaxed">
                              Iglesia o institución a la que pertenece.
                            </p>
                          </div>
                          <RegistrationSelect
                            name="cargo"
                            label="Cargo"
                            description="Función que desempeña dentro de su iglesia o institución."
                            options={data.registro.cargos}
                          />
                        </div>
                      </section>
                    </fieldset>
                    {submit.isError && (
                      <p
                        role="alert"
                        className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
                      >
                        {submit.error.message}
                      </p>
                    )}
                    <Button
                      type="submit"
                      disabled={submit.isPending}
                      className="h-12 w-full bg-[var(--registration-primary)] text-base font-bold text-[var(--registration-button-text)] shadow-md hover:bg-[var(--registration-primary)] hover:brightness-95 focus-visible:ring-[var(--registration-primary)]"
                    >
                      {submit.isPending ? "Registrando..." : "Confirmar registro"}
                    </Button>
                    <p className="text-center text-xs">
                      Los campos marcados con <span className="font-bold">*</span> son obligatorios.
                    </p>
                  </form>
                )}
              </CardContent>
            </div>
          </div>
        </Card>
      )}
    </main>
  );
}
