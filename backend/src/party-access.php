<?php
declare(strict_types=1);

function party_document(mixed $value): ?string {
    if (!is_string($value) || !preg_match('/^[0-9\s-]+$/D', $value)) return null;
    $digits = preg_replace('/\D/', '', $value);
    return strlen($digits) === 11 ? $digits : null;
}

function party_event_reserved(Database $db, string $eventId): bool {
    return $db->one('SELECT s.id FROM event_sessions s JOIN party_sessions p ON p.session_id=s.id WHERE s.event_id=? LIMIT 1 LOCK IN SHARE MODE', [$eventId]) !== null;
}

function party_sessions_sql(): string {
    return 'SELECT s.id,s.event_id,s.name,s.session_date,s.starts_at,s.ends_at,e.name AS event_name,e.status,e.starts_on,e.ends_on
        FROM event_sessions s JOIN events e ON e.id=s.event_id';
}

function party_insert_batch(Database $db, string $prefix, array $rows): void {
    foreach (array_chunk($rows, 250) as $batch) {
        $tuple = '('.implode(',', array_fill(0, count($batch[0]), '?')).')';
        $db->execute($prefix.implode(',', array_fill(0, count($batch), $tuple)), array_merge(...$batch));
    }
}

function party_configuration(Database $db, array $user): void {
    require_role($user, [ROLE_ADMIN]);
    $input = request_json();
    $groups = $input['fiestas'] ?? null;
    if (!is_array($groups) || !array_is_list($groups) || count($groups) !== 3) {
        Response::error('Selecciona exactamente tres sesiones.', 422); return;
    }
    $sessions = $documents = $rows = [];
    foreach ($groups as $group) {
        if (!is_array($group)) { Response::error('Fiesta inválida.', 422); return; }
        $id = $group['sesionId'] ?? null;
        $people = $group['invitados'] ?? null;
        if (!is_string($id) || isset($sessions[$id]) || !is_array($people) || !array_is_list($people) || !$people || count($people) > 5000) {
            Response::error('Cada fiesta necesita una sesion distinta y entre 1 y 5000 invitados.', 422); return;
        }
        $sessions[$id] = true;
        foreach ($people as $index => $person) {
            if (!is_array($person)) { Response::error('Invitado inválido.', 422); return; }
            $document = party_document($person['cedula'] ?? null);
            $name = is_string($person['nombre'] ?? null) ? trim($person['nombre']) : '';
            if (!$document || !$name || strlen($name) > 180 || isset($documents[$document])) {
                Response::error('Cédula inválida o repetida, o nombre inválido, en la fiesta '.count($sessions).', fila '.($index + 1).'.', 422); return;
            }
            $documents[$document] = true;
            $rows[] = [$id, $document, $name];
        }
    }
    $pdo = $db->pdo();
    $pdo->beginTransaction();
    try {
        $byId = $days = $events = [];
        foreach (array_keys($sessions) as $id) {
            $session = $db->one(party_sessions_sql().' WHERE s.id=?', [$id]);
            if (!$session) { Response::error('Sesión no encontrada.', 404); return; }
            $byId[$id] = $session;
            $events[$session['event_id']] = true;
        }
        $eventIds = array_keys($events);
        sort($eventIds);
        foreach ($eventIds as $eventId) {
            $db->one('SELECT id FROM events WHERE id=? FOR UPDATE', [$eventId]);
            if (party_event_reserved($db, $eventId) || $db->one('SELECT id FROM guests WHERE event_id=? AND arrival_at IS NOT NULL LIMIT 1 LOCK IN SHARE MODE', [$eventId])) {
                Response::error('El evento ya tiene control de fiestas o entradas registradas.', 409); return;
            }
        }
        $campaign = new_id('party_');
        foreach ($byId as $id => $session) {
            $session = $db->one(party_sessions_sql().' WHERE s.id=? FOR UPDATE', [$id]);
            $day = $session['session_date'];
            if (isset($days[$day]) || $session['status'] === 'finalizado' || $day < $session['starts_on']
                || $day > $session['ends_on'] || $session['starts_at'] >= $session['ends_at']) {
                Response::error('Usa tres fechas distintas con horarios válidos dentro de eventos sin finalizar.', 422); return;
            }
            $days[$day] = true;
            $db->execute('INSERT INTO party_sessions (session_id,campaign_id) VALUES (?,?)', [$id,$campaign]);
        }
        $type = guest_type_id($db, 'Estandar');
        $existing = $newGuests = $confirmedGuests = $invites = [];
        foreach ($eventIds as $eventId) {
            foreach ($db->all('SELECT id,document_id FROM guests WHERE event_id=? FOR UPDATE', [$eventId]) as $guest) {
                $document = party_document(str_replace('.', '', $guest['document_id']));
                if (!$document || !isset($documents[$document])) continue;
                $existing[$eventId][$document][] = $guest['id'];
            }
        }
        foreach ($rows as [$sessionId, $document, $name]) {
            $eventId = $byId[$sessionId]['event_id'];
            $matches = $existing[$eventId][$document] ?? [];
            if (count($matches) > 1) {
                Response::error('Hay invitados duplicados en un evento. Resuélvelos antes de importar.', 409); return;
            }
            $guestId = $matches[0] ?? new_id('g_');
            if (!$matches) {
                $newGuests[] = [$guestId,$eventId,$type,$name,$document,'aceptado',$user['id'],$user['name']];
            } else {
                $confirmedGuests[] = $guestId;
            }
            $invites[] = [$campaign,$document,$sessionId,$guestId];
        }
        party_insert_batch($db, 'INSERT INTO guests (id,event_id,guest_type_id,name,document_id,confirmation,registered_by_id,registered_by_name) VALUES ', $newGuests);
        foreach (array_chunk($confirmedGuests, 250) as $guestIds) {
            $db->execute("UPDATE guests SET confirmation='aceptado' WHERE id IN (".implode(',',array_fill(0,count($guestIds),'?')).')', $guestIds);
        }
        party_insert_batch($db, 'INSERT INTO party_invites (campaign_id,document_id,session_id,guest_id) VALUES ', $invites);
        $pdo->commit();
        Response::json(['importados'=>count($rows)], 201);
    } finally {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
}

function party_in_window(array $session, DateTimeImmutable $now): bool {
    $date = $now->format('Y-m-d');
    $time = $now->format('H:i:s');
    return $date === $session['session_date'] && $date >= $session['starts_on'] && $date <= $session['ends_on']
        && $time >= $session['starts_at'] && $time < $session['ends_at'];
}

function party_admit(Database $db, array $user, string $sessionId): void {
    $data = request_json();
    $document = party_document($data['cedula'] ?? null);
    $station = is_string($data['puesto'] ?? null) ? trim($data['puesto']) : '';
    $reason = $data['motivo'] ?? '';
    if (!$document || !$station || strlen($station)>100 || !is_string($reason) || strlen(trim($reason))>255) {
        Response::error('Verifica la cédula, el puesto y el motivo.', 422, ['codigo'=>'datos_invalidos']); return;
    }
    $reason = trim($reason);
    if ($reason !== '') require_role($user, [ROLE_ADMIN]);
    $pdo = $db->pdo();
    $pdo->beginTransaction();
    try {
        $session = $db->one(party_sessions_sql().' WHERE s.id=? AND EXISTS (SELECT 1 FROM party_sessions p WHERE p.session_id=s.id) LOCK IN SHARE MODE', [$sessionId]);
        if (!$session) { Response::error('Fiesta no encontrada.', 404, ['codigo'=>'fiesta_no_encontrada']); return; }
        if (!can_access_event($user,$session['event_id'])) {
            Response::error('No tiene acceso a este evento.', 403, ['codigo'=>'evento_no_asignado']); return;
        }
        $campaign = $db->one('SELECT campaign_id FROM party_sessions WHERE session_id=?', [$sessionId]);
        $invite = $db->one('SELECT session_id,guest_id FROM party_invites WHERE campaign_id=? AND document_id=? FOR UPDATE',
            [$campaign['campaign_id'],$document]);
        if (!$invite) { Response::error('Cédula sin invitación.', 404, ['codigo'=>'sin_invitacion']); return; }
        if ($invite['session_id'] !== $sessionId) { Response::error('La persona tiene asignada otra fiesta.', 409, ['codigo'=>'otra_fiesta']); return; }
        $guest = $db->one('SELECT name,confirmation FROM guests WHERE id=? FOR UPDATE', [$invite['guest_id']]);
        if ($guest['confirmation'] !== 'aceptado') { Response::error('La invitación no está confirmada.', 409, ['codigo'=>'invitacion_no_confirmada']); return; }
        $now = event_time();
        $time = $now->format('Y-m-d H:i:s');
        $inWindow = party_in_window($session,$now);
        if ($session['status'] === 'finalizado' || $session['session_date'] < $session['starts_on'] || $session['session_date'] > $session['ends_on']) {
            Response::error('La fiesta está cerrada.', 409, ['codigo'=>'fiesta_cerrada']); return;
        }
        if ($session['session_date'] !== $now->format('Y-m-d')) {
            Response::error('Hoy no es el día de la fiesta asignada.', 409, ['codigo'=>'dia_incorrecto']); return;
        }
        if (!$inWindow && $reason === '') {
            Response::error('La fiesta está fuera de su horario autorizado.', 409, ['codigo'=>'fuera_de_horario']); return;
        }
        try {
            $db->execute('INSERT INTO party_admissions (guest_id,admitted_at,operator_id,station,exception_reason) VALUES (?,?,?,?,?)',
                [$invite['guest_id'],$time,$user['id'],$station,$inWindow ? null : $reason]);
        } catch (PDOException $error) {
            if ((int)($error->errorInfo[1] ?? 0) !== 1062) throw $error;
            Response::error('Entrada ya registrada. No autorices otro ingreso.', 409, ['codigo'=>'entrada_duplicada']); return;
        }
        $db->execute("INSERT INTO attendance_logs (id,guest_id,event_session_id,action,happened_at,attendance_date,registered_by_id,registered_by_name) VALUES (?,?,?,'entrada',?,?,?,?)",
            [new_id('att_'),$invite['guest_id'],$sessionId,$time,$session['session_date'],$user['id'],$user['name']]);
        $db->execute('UPDATE guests SET arrival_at=? WHERE id=?', [$time,$invite['guest_id']]);
        $pdo->commit();
        Response::json(['codigo'=>'entrada_autorizada','nombre'=>$guest['name'],'entrada'=>$time]);
    } finally {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
}

function party_route(Database $db, array $user, string $method, string $path): bool {
    if (str_starts_with($path, '/api/event-access/')) {
        require_once __DIR__.'/event-access.php';
        return event_access_route($db, $user, $method, $path);
    }
    if ($path !== '/api/party-access' && !str_starts_with($path, '/api/party-access/')) return false;
    header('Cache-Control: no-store');
    if ($path === '/api/party-access' && $method === 'POST') { party_configuration($db,$user); return true; }
    if ($path === '/api/party-access' && $method === 'GET') {
        require_permission($user, 'attendance.manage');
        $rows = $db->all(party_sessions_sql().' JOIN party_sessions p ON p.session_id=s.id ORDER BY s.session_date,s.starts_at');
        Response::json(array_values(array_filter($rows, fn($row) => can_access_event($user,$row['event_id']))));
        return true;
    }
    if ($method === 'POST' && preg_match('#^/api/party-access/([a-zA-Z0-9_-]+)/admitir$#', $path, $match)) {
        require_permission($user,'attendance.manage');
        party_admit($db,$user,$match[1]);
        return true;
    }
    Response::error('Ruta no encontrada.',404);
    return true;
}
