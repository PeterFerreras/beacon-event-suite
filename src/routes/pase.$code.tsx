import { createFileRoute } from "@tanstack/react-router";
import { PublicEventPass } from "@/components/events/PublicEventPass";
import { useMutation } from "@tanstack/react-query";
import { apiClient } from "@/lib/api";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/pase/$code")({
  head: () => ({
    meta: [
      { title: "Pase de evento" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: PassPage,
});

function PassPage() {
  const { code } = Route.useParams();
  const email = useMutation({ mutationFn: () => apiClient.retryPassEmail(code) });
  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <PublicEventPass code={code} />
      <div className="mt-4 space-y-2 text-center">
        <Button variant="outline" onClick={() => email.mutate()} disabled={email.isPending}>
          {email.isPending ? "Enviando confirmacion..." : "Enviar confirmacion al correo registrado"}
        </Button>
        {email.data && <p role="status" className="text-sm">{email.data.correoConfirmacion === 'enviado' ? 'El pase ya fue enviado a tu correo.' : email.data.correoConfirmacion === 'sin_correo' ? 'Esta inscripcion no tiene correo registrado.' : 'El envio sigue pendiente. Tu pase permanece disponible aqui.'}</p>}
        {email.isError && <p role="alert" className="text-sm text-destructive">{email.error.message}</p>}
      </div>
    </main>
  );
}
