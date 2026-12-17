<?php
declare(strict_types=1);

require_once __DIR__.'/dominican-locations.php';
require_once __DIR__.'/registration-confirmation.php';

function registration_options(mixed $input): ?array {
    if (!is_array($input)) return null;
    $label = is_string($input['etiqueta'] ?? null) ? trim($input['etiqueta']) : 'Iglesia';
    $logo = is_string($input['logo'] ?? null) ? trim($input['logo']) : '';
    $places = $input['ubicaciones'] ?? [];
    if ($label === '' || strlen($label) > 80 || !is_array($places) || count($places) > 40) return null;
    if ($logo !== '' && (strlen($logo) > 500 || !filter_var($logo, FILTER_VALIDATE_URL) || parse_url($logo, PHP_URL_SCHEME) !== 'https')) return null;
    $appearance = [];
    if (array_key_exists('mostrarLogosInstitucionales', $input)) {
        if (!is_bool($input['mostrarLogosInstitucionales'])) return null;
        $appearance['mostrarLogosInstitucionales'] = $input['mostrarLogosInstitucionales'];
    }
    if (array_key_exists('imagenes', $input)) {
        $images = $input['imagenes'];
        if (!is_array($images) || !array_is_list($images) || count($images) > 5) return null;
        foreach ($images as $image) {
            if ($image === '/ciami-2026.png') continue;
            $prefix = 'data:image/jpeg;base64,';
            if (!is_string($image) || strlen($image) > 360000 || !str_starts_with($image, $prefix)) return null;
            $bytes = base64_decode(substr($image, strlen($prefix)), true);
            $dimensions = $bytes === false ? false : @getimagesizefromstring($bytes);
            if (!$dimensions || $dimensions[2] !== IMAGETYPE_JPEG || max($dimensions[0], $dimensions[1]) > 1600) return null;
        }
        $appearance['imagenes'] = $images;
    }
    if (array_key_exists('colores', $input)) {
        if (!is_array($input['colores'])) return null;
        foreach (['fondo', 'encabezado', 'principal', 'afiche', 'datos'] as $key) {
            if (in_array($key, ['afiche', 'datos'], true) && !array_key_exists($key, $input['colores'])) continue;
            $color = $input['colores'][$key] ?? null;
            if (!is_string($color) || !preg_match('/^#[a-f0-9]{6}$/iD', $color)) return null;
            $appearance['colores'][$key] = strtolower($color);
        }
    }
    $normalized = [];
    foreach ($places as $province => $sectors) {
        if (!is_string($province) || trim($province) === '' || strlen($province) > 100 || !is_array($sectors) || !$sectors || count($sectors) > 150) return null;
        foreach ($sectors as $sector) {
            if (!is_string($sector) || trim($sector) === '' || strlen($sector) > 100) return null;
            $normalized[trim($province)][] = trim($sector);
        }
    }
    return [
        'habilitado' => ($input['habilitado'] ?? false) === true,
        'etiqueta' => $label,
        'logo' => $logo,
        'ubicaciones' => $normalized
            ? array_map(fn($sectors) => array_values(array_unique($sectors)), $normalized)
            : (object)[],
        'cargos' => ['Pastor Principal', 'Pastor', 'Líder'],
    ] + $appearance;
}

function registration_event(array $event, array $options): array {
    return [
        'nombre' => $event['name'],
        'descripcion' => $event['description'],
        'fechaInicio' => $event['starts_on'],
        'fechaFin' => $event['ends_on'],
        'lugar' => $event['location'],
        'registro' => $options,
    ];
}

function registered_document(Database $db, string $eventId, string $document): ?array {
    return $db->one("SELECT id FROM guests WHERE event_id=?
        AND (document_id=? OR REPLACE(REPLACE(REPLACE(document_id,'-',''),' ',''),'.','')=?)
        ORDER BY (registration_request_hash IS NOT NULL) DESC,id LIMIT 1",
        [$eventId, $document, $document]);
}

function public_registration(Database $db, string $eventId, bool $submit, array $mail): void {
    header('Cache-Control: no-store');
    $readEvent = fn(string $lock = '') => $db->one('SELECT * FROM events WHERE id=?'.$lock, [$eventId]);
    $event = $readEvent();
    $options = $event ? json_decode($event['public_registration'] ?? 'null', true) : null;
    if (empty($options['habilitado']) || $event['status'] === 'finalizado' || $event['ends_on'] < event_today()) {
        Response::error('El registro en línea no está disponible.', 404);
        return;
    }
    if (!$submit) {
        Response::json(registration_event($event, $options));
        return;
    }

    $data = request_json();
    $requestKey = $data['claveSolicitud'] ?? null;
    if (!is_string($requestKey) || !preg_match('/^[a-f0-9]{32}$/D', $requestKey)) {
        Response::error('Recarga el formulario para iniciar una nueva solicitud.', 422);
        return;
    }
    $requestHash = hash('sha256', $requestKey);
    $fields = ['nombre'=>180, 'cedula'=>100, 'telefono'=>50, 'provincia'=>100, 'municipio'=>100, 'sector'=>100, 'institucion'=>180, 'cargo'=>140];
    foreach ($fields as $field => $limit) {
        $value = $data[$field] ?? null;
        if (!is_string($value) || trim($value) === '' || strlen(trim($value)) > $limit) {
            Response::error('Completa los campos obligatorios con datos válidos.', 422);
            return;
        }
        $data[$field] = trim($value);
    }
    $email = $data['correo'] ?? '';
    $email = is_string($email) ? trim($email) : $email;
    if (!is_string($email) || ($email !== '' && (strlen($email) > 190 || !valid_email($email)))) {
        Response::error('Verifica el correo electrónico.', 422);
        return;
    }
    $document = normalize_doc($data['cedula']);
    if (!$document || strlen($document) > 50 || !preg_match('/^[+() .0-9-]{7,50}$/D', $data['telefono']) || strlen(preg_replace('/\D/', '', $data['telefono'])) < 7) {
        Response::error('Verifica el documento y el teléfono.', 422);
        return;
    }
    $db->pdo()->beginTransaction();
    try {
        $lockedEvent = $readEvent(' FOR UPDATE');
        if (!$lockedEvent || $lockedEvent['public_registration'] !== $event['public_registration'] || $lockedEvent['status'] === 'finalizado' || $lockedEvent['ends_on'] < event_today()) {
            Response::error('El registro cambió. Recarga el formulario.', 409);
            return;
        }
        $existing = registered_document($db, $eventId, $document);
        if ($existing) {
            $pass = $db->one('SELECT pass_code,registration_request_hash FROM guests WHERE id=?', [$existing['id']]);
            if ($pass && $pass['pass_code'] && hash_equals($pass['registration_request_hash'] ?? '', $requestHash)) {
                $db->pdo()->commit();
                $mailStatus = send_registration_confirmation($db, $mail, $event, $options, $existing['id']);
                Response::json(['codigo'=>$pass['pass_code'], 'correoConfirmacion'=>$mailStatus]);
                return;
            }
            Response::error('Ya existe un registro para este documento. Contacta con la organización para recuperar tu pase.', 409);
            return;
        }
        if (!valid_dominican_location($data['provincia'], $data['municipio'])) {
            Response::error('Selecciona una provincia y un municipio o distrito municipal válidos.', 422);
            return;
        }
        if (!in_array($data['cargo'], $options['cargos'], true)) {
            Response::error('Selecciona un cargo válido.', 422);
            return;
        }
        $code = bin2hex(random_bytes(16));
        $type = $db->one('SELECT id FROM guest_types ORDER BY (name = ?) DESC, sort_order, id LIMIT 1', ['Estandar']);
        if (!$type) {
            Response::error('El evento todavía no admite inscripciones.', 409);
            return;
        }
        $guestId = new_id('g_');
        $db->execute("INSERT INTO guests (id,event_id,guest_type_id,name,document_id,position,institution,email,phone,province,sector,neighborhood,pass_code,registration_request_hash,confirmation,registered_by_name)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'aceptado','Formulario público')",
            [$guestId,$eventId,$type['id'],$data['nombre'],$document,$data['cargo'],$data['institucion'],$email === '' ? null : $email,$data['telefono'],$data['provincia'],$data['municipio'],$data['sector'],$code,$requestHash]);
        $db->pdo()->commit();
    } finally {
        if ($db->pdo()->inTransaction()) $db->pdo()->rollBack();
    }
    $mailStatus = $email === '' ? 'sin_correo' : send_registration_confirmation($db, $mail, $event, $options, $guestId);
    Response::json(['codigo'=>$code, 'correoConfirmacion'=>$mailStatus], 201);
}

function public_pass(Database $db, string $code): void {
    header('Cache-Control: no-store');
    $row = $db->one('SELECT g.name AS guest_name,g.position,g.institution,e.name,e.starts_on,e.ends_on,e.public_registration
        FROM guests g JOIN events e ON e.id=g.event_id WHERE g.pass_code=?', [$code]);
    if (!$row) {
        Response::error('Pase no encontrado.', 404);
        return;
    }
    $options = json_decode($row['public_registration'] ?? 'null', true) ?? [];
    Response::json([
        'nombre'=>$row['guest_name'], 'cargo'=>$row['position'], 'institucion'=>$row['institution'],
        'evento'=>$row['name'], 'fechaInicio'=>$row['starts_on'], 'fechaFin'=>$row['ends_on'],
        'logo'=>$options['logo'] ?? '',
    ]);
}
