import { createFileRoute } from "@tanstack/react-router";
import { PublicEventPass } from "@/components/events/PublicEventPass";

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
  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <PublicEventPass code={code} />
    </main>
  );
}
