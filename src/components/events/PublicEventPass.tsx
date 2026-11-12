import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { apiClient } from "@/lib/api";

function loadLogo(src: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

async function createPassImage(code: string, logo: string) {
  const url = new URL(`/pase/${code}`, window.location.origin).href;
  const [qr, ...logos] = await Promise.all([
    QRCode.toCanvas(url, { width: 360, margin: 4, errorCorrectionLevel: "M" }),
    ...["/logo-asde.png", "/logo-cf.png", ...(logo ? [logo] : [])].map(loadLogo),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = 480;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo generar el QR.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const available = logos.filter((image): image is HTMLImageElement => !!image);
  available.forEach((image, index) => {
    const scale = Math.min(120 / image.width, 72 / image.height);
    const center = (canvas.width / (available.length + 1)) * (index + 1);
    context.drawImage(
      image,
      center - (image.width * scale) / 2,
      52 - (image.height * scale) / 2,
      image.width * scale,
      image.height * scale,
    );
  });
  context.drawImage(qr, 60, 90);
  context.fillStyle = "#172554";
  context.font = "18px monospace";
  context.textAlign = "center";
  context.fillText(code, canvas.width / 2, 474);
  return canvas.toDataURL("image/png");
}

export function PublicEventPass({ code }: { code: string }) {
  const validCode = /^[a-f0-9]{32}$/.test(code);
  const pass = useQuery({
    queryKey: ["public-pass", code],
    queryFn: () => apiClient.publicPass(code),
    enabled: validCode,
    retry: false,
  });
  const [image, setImage] = useState<{ code: string; src: string }>();
  const [imageError, setImageError] = useState(false);
  const logo = pass.data?.logo;

  useEffect(() => {
    if (logo === undefined) return;
    let active = true;
    createPassImage(code, logo).then(
      (src) => {
        if (active) {
          setImage({ code, src });
          setImageError(false);
        }
      },
      () => {
        if (active) setImageError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [code, logo]);

  if (!validCode || pass.isError)
    return <p role="alert">{pass.error?.message ?? "Pase no encontrado."}</p>;
  if (!pass.data) return <p role="status">Cargando pase...</p>;
  const { nombre, cargo, institucion, evento } = pass.data;
  const imageSrc = image?.code === code ? image.src : undefined;

  return (
    <Card className="overflow-hidden border-t-2 border-t-primary">
      <CardContent className="space-y-3 p-6 text-center">
        <p className="text-sm font-medium text-primary">{evento}</p>
        <h1 className="font-display text-3xl font-semibold">{nombre}</h1>
        <p className="text-muted-foreground">
          {cargo} · {institucion}
        </p>
        {imageSrc && (
          <img
            className="mx-auto w-full max-w-72 rounded-md"
            src={imageSrc}
            width={480}
            height={512}
            alt="Código QR del pase de acceso"
          />
        )}
        {imageError && (
          <p role="alert">
            No se pudo generar la imagen. Puedes presentar el código de validación.
          </p>
        )}
        <p className="text-sm text-muted-foreground">Código de validación</p>
        <code className="block break-all text-sm">{code}</code>
        {imageSrc && (
          <Button asChild>
            <a href={imageSrc} download={`pase-${code.slice(0, 8)}.png`}>
              <Download /> Descargar QR
            </a>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
