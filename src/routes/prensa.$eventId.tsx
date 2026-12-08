import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import type { FormEvent } from "react";
import { InstitutionLogos } from "@/components/common/InstitutionLogos";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient, type PressRegistrationForm } from "@/lib/api";

export const Route = createFileRoute("/prensa/$eventId")({
  head: () => ({
    meta: [{ title: "Acreditación de prensa CIAMI" }, { name: "robots", content: "noindex" }],
  }),
  component: PressRegistrationPage,
});

const fields = [
  { name: "nombre", label: "Nombre", maxLength: 90, autoComplete: "given-name" },
  { name: "apellido", label: "Apellido", maxLength: 90, autoComplete: "family-name" },
  { name: "cedula", label: "Cédula", maxLength: 50 },
  { name: "medio", label: "Nombre del medio", maxLength: 180, autoComplete: "organization" },
  { name: "cargo", label: "Reportero o camarógrafo" },
  { name: "telefono", label: "Teléfono", maxLength: 50, type: "tel", autoComplete: "tel" },
  {
    name: "correo",
    label: "Correo electrónico",
    maxLength: 190,
    type: "email",
    autoComplete: "email",
  },
] as const;

function PressRegistrationPage() {
  const { eventId } = Route.useParams();
  return <PressRegistration key={eventId} eventId={eventId} />;
}

function PressRegistration({ eventId }: { eventId: string }) {
  const event = useQuery({
    queryKey: ["press-registration", eventId],
    queryFn: () => apiClient.pressRegistration(eventId),
    retry: false,
  });
  const registration = useMutation({
    mutationFn: (payload: PressRegistrationForm) => apiClient.registerPress(eventId, payload),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (registration.isPending) return;
    const data = new FormData(event.currentTarget);
    registration.mutate({
      nombre: String(data.get("nombre")).trim(),
      apellido: String(data.get("apellido")).trim(),
      cedula: String(data.get("cedula")).trim(),
      medio: String(data.get("medio")).trim(),
      cargo: String(data.get("cargo")),
      telefono: String(data.get("telefono")).trim(),
      correo: String(data.get("correo")).trim(),
    });
  }

  return (
    <main className="min-h-screen bg-muted px-4 py-8 sm:py-12">
      <Card className="mx-auto max-w-xl border-t-4 border-t-primary">
        <CardContent className="space-y-6 p-6 sm:p-8">
          <header className="space-y-3">
            <InstitutionLogos />
            <h1 className="text-2xl font-bold">Acreditación de prensa CIAMI</h1>
            {event.data && <p className="text-muted-foreground">{event.data.nombre}</p>}
          </header>

          {registration.isSuccess ? (
            <div
              role="status"
              className="flex items-center gap-3 rounded-md bg-muted p-4 font-medium"
            >
              <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
              Tu acreditación de prensa se registró correctamente.
            </div>
          ) : event.isPending ? (
            <p role="status">Cargando formulario…</p>
          ) : event.isError ? (
            <p role="alert">{event.error.message}</p>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <fieldset disabled={registration.isPending} className="grid gap-4 sm:grid-cols-2">
                {fields.map(({ name, label, ...input }) => (
                  <div key={name} className="space-y-2">
                    <Label htmlFor={name}>{label}</Label>
                    {name === "cargo" ? (
                      <select
                        id={name}
                        name={name}
                        required
                        defaultValue=""
                        className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                      >
                        <option value="">Selecciona una opción</option>
                        <option>Reportero</option>
                        <option>Camarógrafo</option>
                      </select>
                    ) : (
                      <Input id={name} name={name} required {...input} />
                    )}
                  </div>
                ))}
              </fieldset>
              {registration.isError && (
                <p role="alert" className="text-sm text-destructive">
                  {registration.error.message}
                </p>
              )}
              <Button type="submit" disabled={registration.isPending} className="w-full">
                {registration.isPending ? "Registrando…" : "Registrar acreditación"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
