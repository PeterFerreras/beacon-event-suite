<?php
declare(strict_types=1);

function public_press_registration(Database $db, string $eventId, bool $submit): void {
    header('Cache-Control: no-store');
    if ($eventId !== 'ev_abeac8ca6f92a44d') {
        Response::error('La acreditación de prensa no está disponible.', 404);
        return;
    }
    $today = event_today();
    $available = "id=? AND status<>'finalizado' AND ends_on>=?";
    $event = $db->one("SELECT name FROM events WHERE $available", [$eventId, $today]);
    if (!$event) {
        Response::error('La acreditación de prensa no está disponible.', 404);
        return;
    }
    if (!$submit) {
        Response::json(['nombre' => $event['name']]);
        return;
    }

    $data = request_json();
    $fields = ['nombre'=>90, 'apellido'=>90, 'cedula'=>50, 'medio'=>180, 'cargo'=>20, 'telefono'=>50, 'correo'=>190];
    $values = [];
    foreach ($fields as $field => $limit) {
        $value = is_string($data[$field] ?? null) ? trim($data[$field]) : '';
        $length = preg_match_all('/./us', $value);
        if (!$length || $length > $limit) {
            Response::error('Completa todos los campos y verifica su longitud.', 422);
            return;
        }
        $values[$field] = $value;
    }

    $document = normalize_doc($values['cedula']);
    $phone = $values['telefono'];
    if ($document === '' || !preg_match('/^[+() .0-9-]{7,50}$/D', $phone)
        || strlen(preg_replace('/\D/', '', $phone)) < 7
        || !valid_email($values['correo'])
        || !in_array($values['cargo'], ['Reportero', 'Camarógrafo'], true)) {
        Response::error('Verifica la cédula, la función, el teléfono y el correo electrónico.', 422);
        return;
    }

    try {
        $inserted = $db->execute(
            "INSERT INTO asistenciaPrensa (id,event_id,first_name,last_name,document_id,media_name,press_role,phone,email)
             SELECT ?,id,?,?,?,?,?,?,? FROM events WHERE $available",
            [new_id('pr_'), $values['nombre'], $values['apellido'], $document, $values['medio'],
             $values['cargo'], $phone, $values['correo'], $eventId, $today]
        );
    } catch (PDOException $error) {
        if ((int) ($error->errorInfo[1] ?? 0) !== 1062) throw $error;
        Response::error('Ya existe una acreditación para esta cédula en el evento.', 409);
        return;
    }

    if (!$inserted) {
        Response::error('La acreditación de prensa no está disponible.', 404);
        return;
    }
    Response::json(['registrado' => true], 201);
}
