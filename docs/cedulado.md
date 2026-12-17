# CedulaDO en Registro de Eventos

## Auditoría de la integración

- Registro de Eventos usa React, TanStack Router y PHP/PDO con MySQL. El detalle de evento ya comparte `matchesGuestSearch` con Invitados. El modo de validación conserva ese buscador y su tabla.
- El commit `d2f25ed6314ae5ec5def10190d46f51c22ba7059` aportó control de fechas, sesiones, confirmación, permisos y una escritura transaccional de entrada por evento y cédula. CedulaDO usa esa misma operación de registro y conserva la asignación por sesión de las fiestas especiales.
- CedulaDO 1.8 usaba ML Kit con el modelo OCR empaquetado y cifraba el directorio local. Su flujo de fiesta llamaba a `/fiesta-cedulado.php`, cuya implementación no figura en los repositorios auditados. La app podía reabrir ese directorio sin vigencia. La versión 1.9 elimina ese archivo y su clave antigua al iniciar y obtiene la lista autorizada de Registro de Eventos.

## Preparar un ambiente de pruebas

1. En una base aislada, aplica el esquema normal y sus migraciones pendientes. Para esta integración aplica, en orden, `2026-12-08-party-access.sql`, `2026-12-10-event-access.sql` y `2026-12-17-cedulado.sql`. Revisa también que la base existente tenga las columnas de auditoría de asistencia de `2026-12-11-registration-audit.sql`. La migración de CedulaDO agrega cuatro tablas y no transforma los registros existentes.
2. Compila Registro de Eventos con `npm run build:monsterasp`. Sirve la aplicación y su API por HTTPS. El service worker de ese destino guarda el HTML de la aplicación y sus recursos estáticos. IndexedDB conserva la autorización, el directorio mínimo y las validaciones pendientes cifrados con AES-GCM y una clave no extraíble de Web Crypto. Las respuestas de la API se excluyen de la caché.
3. Compila CedulaDO para el servidor de pruebas con `gradlew.bat :app:assembleDebug -PceduladoEventsServer=https://HOST-DE-PRUEBAS`. Debe usar un certificado confiable en el dispositivo. Para una actualización de la APK instalada, usa la firma institucional correspondiente.
4. En MonsterASP, guarda la APK como `private/CedulaDO.apk` en la carpeta privada que está al mismo nivel que `wwwroot`. Para usar otra ubicación, configura `CEDULADO_APK_PATH` con la ruta absoluta de la APK fuera de la raíz pública y del árbol de la aplicación. IIS también bloquea solicitudes directas a archivos con extensión `.apk`.
5. Configura el evento, sus sesiones y la lista oficial en Registro de Eventos. Desde **Administrar CedulaDO** genera un código de activación por dispositivo y un código distinto por descarga. Se requieren permisos de editar eventos y gestionar asistencia en ese evento. La emisión de un código de activación vigente habilita el modo web para operadores con permiso de asistencia y acceso a ese evento.
6. En `/descargar-cedulado` el usuario introduce el código y confirma la descarga. La autorización dura como máximo dos minutos y se consume con un único POST. Las descargas interrumpidas necesitan un código nuevo.
7. Con conexión, activa la APK o pulsa **Preparar validación sin conexión** en el detalle del evento. La sesión de Android queda asociada a ese evento. En la web, la autorización también queda asociada a la sesión del operador. La vigencia sin conexión se renueva al sincronizar, hasta un máximo de 12 horas por renovación y con el fin del evento, sesión final o autorización como límite.

## Operación y límites

- La validación local queda pendiente. Al sincronizar, la API reevalúa el permiso, el invitado, la hora declarada, la sesión, la confirmación y las entradas existentes. La primera transacción válida registra la entrada. Las demás devuelven conflicto, y repetir el mismo identificador devuelve el resultado ya guardado. El recibo registra el instante de recepción, separado de la hora declarada por el dispositivo.
- Un equipo desconectado conoce la última autorización que recibió. Las revocaciones se aplican en su próxima conexión. Al vencer la vigencia local, se bloquea el acceso y se borran el directorio, la cola y sus claves. Las validaciones que sigan pendientes al vencer se pierden. Android programa además la eliminación con una alarma del sistema, sujeta a la planificación del dispositivo. Si el sistema suspende o cierra el cliente, el vencimiento se comprueba al volver a ejecutarlo.
- Android usa Android Keystore, reloj monotónico y contador de arranque. Un reinicio o una inconsistencia que invalide la referencia de tiempo requiere un código nuevo. La web detecta desviaciones contra el reloj monotónico de la página y retrocesos contra la última referencia persistida. Un navegador reiniciado depende del reloj local y de esa referencia. El servidor decide la aceptación final. [Relojes de Android](https://developer.android.com/reference/android/os/SystemClock) y [CryptoKey en Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/CryptoKey).
- El directorio autorizado guarda solo nombre, cédula, identificador de invitación, estado y, cuando aplica, su ventana de acceso. Los registros del servidor conservan la auditoría existente. Los conflictos recientes se pueden revisar antes de que venza la autorización.
- En los eventos sin CedulaDO, los flujos normales de asistencia e invitados siguen disponibles en línea.

## Pruebas

- `php backend/tests/cedulado.php`, `php backend/tests/event-access.php` y `php backend/tests/party-access.php`.
- `npm run build:monsterasp` y `npx tsc --noEmit`.
- `node tests/cedulado-integration.cjs` requiere `CEDULADO_TEST_WORK` (carpeta de trabajo), `CEDULADO_TEST_MARIADB_BIN` (binarios de MariaDB para Windows) y `CEDULADO_TEST_PHP` (ruta al ejecutable PHP con PDO MySQL). Crea su propia base e instancias HTTP de loopback. Para la prueba de navegador, define además `CEDULADO_TEST_PLAYWRIGHT` (ruta al módulo Playwright) y `CEDULADO_TEST_BROWSER` (ejecutable Chromium o Edge).
- En Android, ejecuta `gradlew.bat :app:testDebugUnitTest :app:assembleDebug`. En un dispositivo con ambiente de pruebas, verifica OCR, modo avión, recuperación de conexión, reinicio, cambio de reloj y vencimiento en primer plano y al volver a abrir la aplicación.

