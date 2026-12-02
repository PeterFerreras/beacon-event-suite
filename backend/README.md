# Backend PHP - G-Visitantes

Backend REST PHP 8 + PDO MySQL.

1. Copia `backend/.env.example` a `backend/.env`.
2. Configura `DB_CONNECTION_STRING`.
3. Crea tablas:

```powershell
php backend\scripts\run-sql.php backend\database\schema.sql
```

Servidor local:

```powershell
php -S 0.0.0.0:8081 -t backend/public
```

Con el frontend en modo desarrollo, abre la URL de red que muestra Vite, por ejemplo
`http://172.16.44.79:8080`. El frontend usa `/api` en el mismo host y Vite reenvia esas
peticiones al backend PHP en `http://127.0.0.1:8081`.

## Inscripción pública y asistencia por día

En una base existente, aplica una vez la migración `database/2026-11-06-event-registration.sql` antes de actualizar el backend. El esquema de instalación nueva ya incluye sus columnas.

Para guardar el sector escrito por el participante, aplica una vez `database/2026-12-02-registration-neighborhood.sql` antes de publicar el formulario actualizado. La columna `guests.sector` conserva el municipio o distrito municipal y `guests.neighborhood` guarda el sector.

En el detalle de un evento, abre **Inscripción en línea** para habilitar el formulario, cargar las provincias con sus sectores, definir la etiqueta de institución y copiar el enlace. El logo opcional debe estar en una URL HTTPS. Para incorporarlo al PNG, aloja la imagen en el mismo sitio o permite CORS para el dominio de la aplicación.
