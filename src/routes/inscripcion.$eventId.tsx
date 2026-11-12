import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarDays, MapPin } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { InstitutionLogos } from "@/components/common/InstitutionLogos";
import { PublicEventPass } from "@/components/events/PublicEventPass";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient, type RegistrationForm } from "@/lib/api";
import { DOMINICAN_LOCATIONS } from "@/lib/dominican-locations";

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
      <Label htmlFor={id} className="font-semibold text-slate-900">
        {label} <span className="text-[#c91f63]">*</span>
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
      <p id={descriptionId} className="text-xs leading-relaxed text-slate-600">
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

function Registration({ eventId }: { eventId: string }) {
  const [province, setProvince] = useState("");
  const requestKey = useRef("");
  const successHeadingRef = useRef<HTMLHeadingElement>(null);
  const storageKey = `event-registration-request:${eventId}`;
  const registration = useQuery({
    queryKey: ["public-registration", eventId],
    queryFn: () => apiClient.registration(eventId),
    retry: false,
  });
  const submit = useMutation({
    mutationFn: (form: RegistrationForm) => apiClient.register(eventId, form, requestKey.current),
    onSuccess: () => {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // The in-memory key still covers retries while the form stays open.
      }
    },
  });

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
  return (
    <main className="min-h-screen bg-[#071f5b] px-4 py-8 sm:py-12">
      {submit.data ? (
        <div className="mx-auto max-w-2xl space-y-4 rounded-2xl bg-white p-5 shadow-2xl sm:p-8">
          <div className="rounded-xl border-l-4 border-[#9bcf20] bg-[#eef6ff] p-4 text-center">
            <h1
              ref={successHeadingRef}
              role="status"
              tabIndex={-1}
              className="font-semibold text-[#092b75] focus:outline-none"
            >
              Registro confirmado
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Guarda tu QR para presentarlo al llegar al evento.
            </p>
          </div>
          <PublicEventPass code={submit.data.codigo} />
          <Button asChild variant="outline" className="w-full border-[#1f6ac6] text-[#092b75]">
            <Link to="/pase/$code" params={{ code: submit.data.codigo }}>
              Abrir enlace del pase
            </Link>
          </Button>
        </div>
      ) : (
        <Card className="mx-auto max-w-7xl overflow-hidden border-0 bg-white py-0 shadow-2xl">
          <div className="lg:grid lg:grid-cols-[minmax(320px,2fr)_minmax(0,3fr)]">
            <aside
              className="bg-[#06265e] p-4 sm:p-6 lg:p-8"
              aria-label="Información visual del evento"
            >
              <div className="lg:sticky lg:top-8">
                <a
                  href="/ciami-2026.png"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Abrir afiche completo de CIAMI 2026 en una nueva pestaña"
                  className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6f46b] focus-visible:ring-offset-4 focus-visible:ring-offset-[#06265e]"
                >
                  <img
                    src="/ciami-2026.png"
                    alt="Afiche oficial de CIAMI 2026, Congreso Internacional de Actualización Ministerial"
                    className="mx-auto max-h-[28rem] w-full rounded-lg object-contain shadow-xl lg:max-h-[calc(100vh-6rem)]"
                  />
                </a>
                <p className="mt-4 text-center text-xs leading-5 text-blue-100">
                  Consulta en el afiche el programa general, horarios y detalles del encuentro.
                </p>
                <p className="sr-only">
                  Datos esenciales del afiche: 11 y 12 de diciembre de 2026, precio US$75 y Becas
                  disponibles.
                </p>
                <a
                  href="/ciami-2026.png"
                  target="_blank"
                  rel="noreferrer"
                  className="mx-auto mt-3 block w-fit text-sm font-semibold text-[#d6f46b] underline decoration-[#d6f46b]/60 underline-offset-4 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6f46b]"
                >
                  Abrir afiche completo
                </a>
              </div>
            </aside>

            <div className="min-w-0 bg-white">
              <header className="border-t-8 border-[#9bcf20] bg-[#eef6ff] px-6 py-7 sm:px-10 sm:py-9 lg:px-12">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <InstitutionLogos className="h-11 w-32" />
                  {data?.registro.logo && (
                    <img
                      src={data.registro.logo}
                      alt="Logo del evento"
                      className="h-11 max-w-28 object-contain"
                      referrerPolicy="no-referrer"
                    />
                  )}
                </div>
                <div className="mt-6 border-l-4 border-[#c91f63] pl-4 sm:pl-5">
                  <p className="text-xs font-bold tracking-[0.18em] text-[#0b5fac] uppercase">
                    CIAMI 2026 · Registro en línea
                  </p>
                  <h1 className="font-display mt-2 text-3xl leading-tight font-bold text-[#092b75] [overflow-wrap:anywhere] sm:text-4xl">
                    {data?.nombre ?? "Inscripción al evento"}
                  </h1>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 [overflow-wrap:anywhere] sm:text-base">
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
              <CardContent className="space-y-7 p-6 sm:p-10 lg:px-12 lg:py-11">
                {registration.isPending && (
                  <p role="status" className="text-center text-sm text-slate-600">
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
                    <div className="border-l-4 border-[#c91f63] pl-4">
                      <h2 className="font-display text-xl font-semibold text-[#092b75]">
                        Reserva tu participación
                      </h2>
                      <p className="mt-1 text-sm leading-6 text-slate-600">
                        Completa todos los campos. La información será utilizada para validar tu
                        acceso al evento.
                      </p>
                    </div>
                    <fieldset disabled={submit.isPending} className="space-y-8">
                      <legend className="sr-only">Datos para la inscripción</legend>

                      <section aria-labelledby="personal-data-title" className="space-y-4">
                        <div className="flex items-center gap-3">
                          <h2
                            id="personal-data-title"
                            className="font-display text-lg font-semibold text-[#092b75]"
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
                              label: "Correo electrónico",
                              description: "Dirección de contacto del participante.",
                              type: "email",
                              auto: "email",
                              max: 190,
                            },
                          ].map(({ name, label, description, type, auto, max }) => {
                            const descriptionId = `${name}-description`;
                            return (
                              <div key={name} className="space-y-2.5">
                                <Label htmlFor={name} className="font-semibold text-slate-900">
                                  {label} <span className="text-[#c91f63]">*</span>
                                </Label>
                                <Input
                                  id={name}
                                  name={name}
                                  type={type}
                                  autoComplete={auto}
                                  maxLength={max}
                                  aria-describedby={descriptionId}
                                  className="h-12 rounded-lg border-slate-300 bg-white text-slate-950 focus-visible:border-[#1f6ac6] focus-visible:ring-[#9bcf20]/40"
                                  required
                                />
                                <p
                                  id={descriptionId}
                                  className="text-xs leading-relaxed text-slate-600"
                                >
                                  {description}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </section>

                      <section aria-labelledby="location-title" className="space-y-4">
                        <div className="flex items-center gap-3">
                          <h2
                            id="location-title"
                            className="font-display text-lg font-semibold text-[#092b75]"
                          >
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
                            name="sector"
                            label="Municipio o distrito municipal"
                            description="Selecciona la demarcación correspondiente a la provincia elegida."
                            options={[...(DOMINICAN_LOCATIONS[province] ?? [])]}
                            disabled={!province}
                          />
                        </div>
                      </section>

                      <section aria-labelledby="ministry-title" className="space-y-4">
                        <div className="flex items-center gap-3">
                          <h2
                            id="ministry-title"
                            className="font-display text-lg font-semibold text-[#092b75]"
                          >
                            Información ministerial
                          </h2>
                          <span className="h-px flex-1 bg-slate-200" />
                        </div>
                        <div className="grid gap-5 sm:grid-cols-2">
                          <div className="space-y-2.5">
                            <Label htmlFor="institucion" className="font-semibold text-slate-900">
                              {data.registro.etiqueta} <span className="text-[#c91f63]">*</span>
                            </Label>
                            <Input
                              id="institucion"
                              name="institucion"
                              maxLength={180}
                              aria-describedby="institucion-description"
                              className="h-12 rounded-lg border-slate-300 bg-white text-slate-950 focus-visible:border-[#1f6ac6] focus-visible:ring-[#9bcf20]/40"
                              required
                            />
                            <p
                              id="institucion-description"
                              className="text-xs leading-relaxed text-slate-600"
                            >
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
                      className="h-12 w-full bg-[#0b5fac] text-base font-bold text-white shadow-md hover:bg-[#084a88] focus-visible:ring-[#9bcf20]"
                    >
                      {submit.isPending ? "Registrando..." : "Confirmar registro"}
                    </Button>
                    <p className="text-center text-xs text-slate-500">
                      <span className="font-bold text-[#c91f63]">*</span> Todos los campos son
                      obligatorios.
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
