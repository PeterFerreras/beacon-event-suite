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

## Control de acceso a tres fiestas

Aplica `database/2026-12-08-party-access.sql` antes de publicar. Desde
**Asistencia > Control de fiestas**, un administrador selecciona tres sesiones
de fechas distintas e importa un Excel o CSV por sesión con columnas
`Nombre` y `Cedula`. Usa texto de 11 dígitos para preservar los ceros. La
activación valida las tres listas juntas y rechaza cédulas repetidas.

Para delegar, asigna **Ver eventos**, **Ver invitados** o **Registrar
asistencia** según haga falta y limita la cuenta en **Usuarios > Permisos >
Eventos visibles**. Para separar operadores por fiesta, usa tres eventos:
el alcance de un usuario se asigna por evento, no por sesión.

El operador coteja el documento, introduce la cédula y pulsa Enter. Una
operación registra la entrada, el operador, la hora y el puesto. La señal de
entrada autorizada indica que se puede colocar la banda. El control funciona
en línea, sin reingreso ni admisión fuera del
día asignado. El administrador puede registrar una excepción de horario
dentro del mismo día con motivo obligatorio.

## CedulaDO

Consulta [la guía de CedulaDO](../docs/cedulado.md) para aplicar las migraciones,
habilitar la validación por evento y configurar la descarga privada de la APK.

## Centro de correo

Aplica `database/2026-12-08-mail-center.sql` antes de publicar esta version.
El modulo `/correo` solo admite administradores. Permite configurar SMTP,
enviar una prueba, consultar confirmaciones pendientes y reenviar el mismo pase.
El historial distingue `enviando`, `aceptado` por SMTP y `fallido`; no acredita
entrega en la bandeja del destinatario. Los registros antiguos no tienen detalle
de errores historicos. No hay reintentos automaticos en segundo plano.

La configuracion del modulo tiene prioridad sobre MAIL_ del entorno. La
contrasena se cifra con AES-256-GCM; conserva una copia privada de
`backend/private/mail.key` junto con los respaldos de la base. Esta carpeta no
se incluye en el despliegue ni en Git. Sin esa clave, hay que volver a configurar
la contrasena SMTP. El proceso PHP necesita permiso de escritura en esa carpeta.

### Configuracion por entorno

El envio usa SMTP con cURL de PHP. Configura el servidor y las credenciales en el entorno privado. Para MonsterASP, autentica con el buzon postmaster y usa el alias eventos como remitente, si el servidor autoriza ese alias. El alias no necesita una contrasena independiente.

```dotenv
MAIL_FROM_ADDRESS=
MAIL_FROM_NAME="Alcaldía de Santo Domingo Este"
MAIL_SMTP_HOST=SERVIDOR-SMTP-DEL-PANEL
MAIL_SMTP_PORT=587
MAIL_SMTP_ENCRYPTION=starttls
MAIL_SMTP_USERNAME=postmaster@TU-DOMINIO
MAIL_SMTP_PASSWORD=
MAIL_PUBLIC_BASE_URL=https://eventos.example.com
```

Usa en MAIL_FROM_ADDRESS la direccion completa del alias eventos. MAIL_SMTP_PASSWORD corresponde al buzon postmaster. Copia del panel SMTP el host, puerto y cifrado: starttls o ssl. Sin configuracion explicita de host, la app conserva el servidor anterior smtp.office365.com. No guardes contrasenas en archivos versionados.

Desde el servidor, ejecuta este comando con una dirección tuya para enviar un correo de prueba.

```powershell
php backend/scripts/send-test-mail.php mi-correo@example.com
```

El registro público envía la confirmación con el pase completo en PNG después de guardar al participante, si indicó un correo. Configura `MAIL_PUBLIC_BASE_URL` con la dirección pública desde la que se abren los pases. Habilita cURL y GD con FreeType en el PHP que atiende el sitio e instala las dependencias del QR antes de publicar.

```powershell
composer install --working-dir=backend --no-dev
```

El ZIP de MonsterASP incluye `backend/vendor` cuando las dependencias están instaladas. Si el correo falla, el registro y el pase siguen disponibles y el formulario permite reintentar el envío desde la pantalla de confirmación.
