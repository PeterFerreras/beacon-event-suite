# Publicacion en MonsterASP

## Publicar desde tu PC

Guarda una sola vez el perfil WebDeploy del hosting como
`deploy/monsterasp/site.publishSettings`. Esta excluido de Git porque contiene
credenciales. Requiere Windows, Node.js, PHP 8.2 o posterior con GD/ZIP y Microsoft Web Deploy 3.

Desde la raiz del proyecto:

```powershell
npm.cmd run deploy:check
npm.cmd run deploy
```

El primer comando compila y muestra los cambios sin subirlos. El segundo compila,
prepara las dependencias PHP, publica y comprueba la salud del sitio y MySQL.
Composer se descarga y verifica automaticamente la primera vez. Se conservan los
archivos existentes del hosting y su configuracion privada de base de datos.

El comando publica tu copia local. Para incorporar cambios de GitHub antes de
publicar, ejecuta `git pull --ff-only` con tu trabajo guardado.
Las migraciones SQL se aplican por separado cuando una actualizacion las requiere.
No ejecutes el esquema de instalacion nueva sobre una base existente.

Si la URL pública difiere de la que aparece en el perfil, el argumento
`-PublicBaseUrl https://registroeventos.runasp.net/` selecciona la URL de
verificación. La conexión de Web Deploy sigue usando el servidor y el sitio
del perfil. Para preparar una revisión, ejecuta `publish.ps1` con
`-ProfilePath`, `-PublicBaseUrl` y `-DryRun`.

La [guía de CedulaDO](../../docs/cedulado.md) describe la ubicación privada de
la APK y las migraciones incluidas como `11-acceso-evento.sql` y
`12-cedulado.sql`.

## Generar el paquete

Desde PowerShell, en la raiz del proyecto:

```powershell
powershell -ExecutionPolicy Bypass -File deploy\monsterasp\build-package.ps1
```

El resultado es `deploy/monsterasp/beacon-event-suite-monsterasp.zip`. El ZIP contiene directamente los archivos que deben quedar en `wwwroot`.

## Preparar MonsterASP

1. Crea el sitio y una base de datos MySQL desde el panel.
2. En `Websites > Manage > Scripting`, habilita PHP 8.2 o una version posterior.
3. Importa `backend/database/schema.sql` y luego `backend/database/seed.sql` desde tu copia local usando WebMySQL.
4. Sube y extrae el ZIP dentro de `wwwroot`.
5. Copia `wwwroot/backend/.env.example` como `wwwroot/backend/.env` y completa los datos MySQL reales y el dominio HTTPS.
6. Activa el certificado HTTPS desde el panel y reinicia el sitio.
7. Comprueba `https://TU-DOMINIO/api/health` antes de iniciar sesion.

Nunca subas el archivo `backend/.env` local ni publiques sus credenciales en Git.
