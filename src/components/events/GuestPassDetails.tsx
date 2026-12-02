import type { Guest } from "@/lib/api";

export function GuestPassDetails({ guest }: { guest: Guest }) {
  const details = [
    ["Documento", guest.cedula],
    ["Cargo", guest.cargo],
    ["Institución", guest.institucion],
    ["Tipo", guest.tipo],
    ["Confirmación", guest.confirmacion],
    ["Correo", guest.correo],
    ["Teléfono", guest.telefono],
    ["Provincia", guest.provincia],
    ["Municipio o distrito municipal", guest.municipio],
    ["Sector", guest.sector],
    ["Entrada", guest.llegada],
    ["Salida", guest.salida],
  ].filter(([, value]) => !!value);
  return (
    <div className="space-y-2 rounded-md border bg-muted/30 p-4">
      <p className="font-medium">{guest.nombre}</p>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        {details.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
