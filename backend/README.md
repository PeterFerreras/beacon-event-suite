# Backend PHP - G-Visitantes

Backend REST PHP 8 + PDO MySQL.

1. Copia `backend/.env.example` a `backend/.env`.
2. Configura `DB_CONNECTION_STRING`.
3. Crea tablas:

```powershell
php backend\scripts\run-sql.php backend\database\schema.sql
```

Servidor local con cURL y GD habilitadas para el envío y el QR:

```powershell
$env:MAIL_PUBLIC_BASE_URL = 'http://localhost:8080'
php -d extension=curl -d extension=gd -S 127.0.0.1:8081 -t backend/public
```

Con el frontend en modo desarrollo, abre la URL de red que muestra Vite, por ejemplo
`http://172.16.44.79:8080`. El frontend usa `/api` en el mismo host y Vite reenvia esas
peticiones al backend PHP en `http://127.0.0.1:8081`.

## Inscripción pública y asistencia por día

En una base existente, aplica una vez la migración `database/2026-11-06-event-registration.sql` antes de actualizar el backend. El esquema de instalación nueva ya incluye sus columnas.

Para guardar el sector escrito por el participante, aplica una vez `database/2026-12-02-registration-neighborhood.sql` antes de publicar el formulario actualizado. La columna `guests.sector` conserva el municipio o distrito municipal y `guests.neighborhood` guarda el sector.

### Acreditación de prensa

Para bases existentes, aplica `database/2026-12-07-press-registration.sql` antes de publicar. En el detalle de un evento en borrador o activo, abre **Formulario de prensa** para obtener su enlace público.

En el detalle de un evento, abre **Inscripción en línea** para habilitar el formulario, cargar las provincias con sus sectores, definir la etiqueta de institución y copiar el enlace. El logo opcional debe estar en una URL HTTPS. Para incorporarlo al PNG, aloja la imagen en el mismo sitio o permite CORS para el dominio de la aplicación.

## Envío básico de correo

La prueba usa `smtp.office365.com:587` con STARTTLS y requiere la extensión cURL de PHP. Define el buzón de Microsoft 365 y su contraseña en el entorno del servidor o en `backend/.env`.

```dotenv
MAIL_FROM_ADDRESS=
MAIL_FROM_NAME="Alcaldía de Santo Domingo Este"
MAIL_SMTP_PASSWORD=
MAIL_PUBLIC_BASE_URL=https://eventos.example.com
```

El buzón debe tener habilitado SMTP AUTH y la organización debe permitir la autenticación básica. Consulta la [configuración de SMTP AUTH de Microsoft](https://learn.microsoft.com/en-us/exchange/clients-and-mobile-in-exchange-online/authenticated-client-smtp-submission).

Desde el servidor, ejecuta este comando con una dirección tuya para enviar un correo de prueba.

```powershell
php backend/scripts/send-test-mail.php mi-correo@example.com
```

El registro público envía la confirmación con el pase completo en PNG después de guardar al participante, si indicó un correo. Configura `MAIL_PUBLIC_BASE_URL` con la dirección pública desde la que se abren los pases. Habilita cURL y GD con FreeType en el PHP que atiende el sitio e instala las dependencias del QR antes de publicar.

```powershell
composer install --working-dir=backend --no-dev
```

El ZIP de MonsterASP incluye `backend/vendor` cuando las dependencias están instaladas. Si el correo falla, el registro y el pase siguen disponibles y el formulario permite reintentar el envío desde la pantalla de confirmación.
