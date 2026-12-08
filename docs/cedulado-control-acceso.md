# Contrato de Cédula DO para el control de acceso de ASDE

La URL base la proporciona el administrador del entorno. Utilizar `https://<host-autorizado>` fuera de las pruebas de loopback. Validar el certificado con la configuración normal de Android. Enviar JSON UTF-8 y usar `Authorization: Bearer <token>` en las solicitudes autenticadas. El token nunca va en la URL.

## 1. Sesión del operador

`POST /api/auth/login`

```json
{"correo":"operador@example.invalid","password":"<contraseña del operador>"}
```

Éxito `200`:

```json
{
  "token": "<token de sesión>",
  "user": {
    "id": "u_operador",
    "nombre": "Operador",
    "correo": "operador@example.invalid",
    "rol": "Gestor de eventos",
    "permisos": ["attendance.manage"],
    "accesoTodosEventos": false,
    "eventoIds": ["ev_fiesta_1"]
  }
}
```

Se requiere `attendance.manage` y acceso al evento. Los administradores tienen acceso global. La sesión expira a las 12 horas y se puede revocar desde la app. `GET /api/auth/me` devuelve el objeto `user` actualizado. `POST /api/auth/logout` con cuerpo `{}` revoca el token y devuelve `{"ok":true}`. Ante `401`, pedir iniciar sesión de nuevo. Mantener el token en memoria cuando sea posible y, si se conserva, protegerlo mediante Android Keystore. Excluir credenciales, tokens y cédulas de logs y telemetría.

## 2. Consultar fiestas del operador

`GET /api/party-access`

Éxito `200`. La lista puede estar vacía. La pantalla debe mostrar la fecha y la ventana horaria de cada sesión.

```json
[
  {
    "id": "ses_fiesta_1",
    "event_id": "ev_fiesta_1",
    "name": "Sesión principal",
    "session_date": "2030-01-02",
    "starts_at": "18:00:00",
    "ends_at": "21:00:00",
    "event_name": "Fiesta 1",
    "status": "activo",
    "starts_on": "2030-01-02",
    "ends_on": "2030-01-02"
  }
]
```

`id` es el identificador de sesión que se usa para admitir. Las fechas y horas corresponden a `America/Santo_Domingo`. El estado y los horarios en el cliente son informativos. El servidor consulta sus propios datos en cada ingreso.

## 3. Registrar la llegada

`POST /api/party-access/{id}/admitir`

```json
{"cedula":"001-1234567-8","puesto":"Puerta A"}
```

- `cedula` es una cadena de 11 dígitos. Se admiten guiones y espacios y se conservan los ceros iniciales.
- `puesto` es un texto obligatorio de hasta 100 bytes UTF-8. Se puede seleccionar una vez por dispositivo o turno.
- `motivo` es opcional y exclusivo de administradores. Permite una excepción de horario el mismo día. Para la operación habitual se omite.

Éxito confirmado `200`:

```json
{"codigo":"entrada_autorizada","nombre":"Invitado de ejemplo","entrada":"2030-01-02 18:27:04"}
```

Solo con esta respuesta se muestra **Entrada autorizada · Coloca la banda**. La respuesta se produce después de confirmar en la base la entrada, el operador autenticado, el puesto y la hora. La banda es física y forma parte de la atención en puerta.

Los rechazos contienen `error` con el mensaje visible. Usar `codigo` para distinguir motivos cuando esté presente.

| HTTP | Código JSON | Motivo |
| --- | --- | --- |
| 401 | Omitido | Credenciales inválidas o sesión ausente, vencida o revocada. |
| 403 | Omitido o `evento_no_asignado` | Permiso insuficiente, evento fuera del alcance o excepción reservada a administradores. |
| 404 | `fiesta_no_encontrada` | El identificador no corresponde a una fiesta habilitada. |
| 404 | `sin_invitacion` | La cédula no figura en la lista de las tres fiestas. |
| 409 | `otra_fiesta` | Cédula asignada a otra sesión. |
| 409 | `dia_incorrecto` | La fecha actual del servidor difiere de la sesión. |
| 409 | `fuera_de_horario` | La hora del servidor cae fuera de la ventana. |
| 409 | `fiesta_cerrada` | Evento finalizado o sesión fuera del rango de fechas del evento. |
| 409 | `invitacion_no_confirmada` | Invitado rechazado o pendiente. |
| 409 | `entrada_duplicada` | Una entrada ya fue registrada. Mantener bloqueada una segunda admisión. |
| 422 | `datos_invalidos` u omitido | Cédula, puesto, motivo o JSON inválido. |
| 500 | Omitido | Error del servicio. |

Ante un corte o timeout, mostrar **Entrada sin confirmar**. Una solicitud pudo haberse guardado aunque la respuesta no llegara. Consultar al supervisor o revisar Asistencia. Un reintento que devuelva duplicado no equivale a una nueva autorización. El cliente opera en línea y carece de autoridad para aprobar entradas sin respuesta.

Cédula DO puede obtener el número por lectura compatible o aceptar digitación. En ambos casos se coteja el documento de la persona. Para esta operación se transmite exclusivamente el número y el puesto. La app Android mantiene en el dispositivo cualquier foto, firma o dato adicional y no presenta la lectura como autenticación criptográfica completa. Las mismas reglas del servidor se aplican en web y Android.

## Preparación en la web

Aplicar la migración [2026-12-08-party-access.sql](../backend/database/2026-12-08-party-access.sql) antes de habilitar el flujo. La importación de **Asistencia → Control de fiestas** recibe tres archivos, uno por sesión en fechas distintas, con **Nombre** y **Cédula**. La cédula se guarda como texto en el archivo. Se reutiliza el invitado del evento si ya existe con ese documento. Una cédula repetida entre las listas detiene la importación completa.

Para operar cada fiesta con permisos propios, publicar su sesión como un evento separado y seleccionar ese evento al crear el usuario. El rol aporta permisos de acción y la asignación delimita los eventos.
