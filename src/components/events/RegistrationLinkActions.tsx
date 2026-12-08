import { Link } from "@tanstack/react-router";
import { Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EventItem } from "@/lib/api";
import { eventDay } from "@/lib/event-attendance";

export function RegistrationLinkActions({ event }: { event: EventItem }) {
  const [manualLink, setManualLink] = useState("");
  if (!event.registro?.habilitado || event.estado === "finalizado" || event.fechaFin < eventDay()) {
    return null;
  }

  async function copyLink() {
    const url = new URL(`/inscripcion/${encodeURIComponent(event.id)}`, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Enlace de inscripción copiado");
    } catch {
      setManualLink(url);
    }
  }

  return (
    <>
      <Button asChild variant="outline" size="sm" className="flex-auto">
        <Link to="/inscripcion/$eventId" params={{ eventId: event.id }} target="_blank" rel="noopener noreferrer">
          <ExternalLink className="h-4 w-4" /> Abrir inscripción
        </Link>
      </Button>
      <Button type="button" variant="outline" size="sm" className="flex-auto" onClick={() => void copyLink()}>
        <Copy className="h-4 w-4" /> Copiar enlace
      </Button>
      <Dialog open={!!manualLink} onOpenChange={(open) => { if (!open) setManualLink(""); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Copiar enlace de inscripción</DialogTitle>
            <DialogDescription>El navegador no permitió copiar automáticamente.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="manual-registration-link">Enlace</Label>
            <Input id="manual-registration-link" readOnly value={manualLink} onFocus={(e) => e.currentTarget.select()} />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
