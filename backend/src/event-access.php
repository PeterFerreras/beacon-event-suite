<?php
declare(strict_types=1);

function employee_party_event(?string $id): bool {
    return $id === 'ev_f4b5fd3b9632dda9';
}

function event_access_document(mixed $value): ?string {
    if (!is_string($value) || !preg_match('/^[0-9\s.\-]+$/D', $value)) return null;
    $digits = preg_replace('/\D/', '', $value);
    return strlen($digits) === 11 ? $digits : null;
}

function event_access_window(array $event, array $sessions, DateTimeImmutable $now): array {
    $day = $now->format('Y-m-d');
    $time = $now->format('H:i:s');
    if ($event['status'] !== 'activo') return ['codigo'=>'evento_cerrado', 'error'=>'El evento no está activo.'];
    if ($day < $event['starts_on'] || $day > $event['ends_on']) {
        return ['codigo'=>'dia_incorrecto', 'error'=>'Hoy no corresponde la fecha de este evento.'];
    }
    if (!$sessions) return ['session_id'=>null];
    $today = array_filter($sessions, fn($s) => $s['session_date'] === $day);
    if (!$today) return ['codigo'=>'dia_incorrecto', 'error'=>'El evento no tiene sesiones para hoy.'];
    foreach ($today as $session) {
        if ($time >= $session['starts_at'] && $time < $session['ends_at']) return ['session_id'=>$session['id']];
    }
    return ['codigo'=>'fuera_de_horario', 'error'=>'El evento está fuera de su horario de acceso.'];
}

function event_access_confirmed(array $event, array $guest): bool {
    return $guest['confirmation'] !== 'rechazado'
        && (empty($event['requires_confirmation']) || $guest['confirmation'] === 'aceptado');
}

/** Requires an active transaction and the event row locked FOR UPDATE. */
function event_access_record(Database $db, array $event, array $sessions, string $document, string $station,
    array $operator, DateTimeImmutable $now, ?array $partySessions = null): array {
    $window = event_access_window($event, $partySessions ?? $sessions, $now);
    if (isset($window['codigo'])) return [409, $window];
    $partyInvite = null;
    if ($partySessions !== null) {
        $party = $db->one('SELECT campaign_id FROM party_sessions WHERE session_id=?', [$window['session_id']]);
        $partyInvite = $party ? $db->one(
            'SELECT session_id,guest_id FROM party_invites WHERE campaign_id=? AND document_id=? FOR UPDATE',
            [$party['campaign_id'], $document]
        ) : null;
        if (!$partyInvite) return [404, ['codigo'=>'sin_invitacion','error'=>'Cédula sin invitación.']];
        if ($partyInvite['session_id'] !== $window['session_id']) {
            return [409, ['codigo'=>'otra_fiesta','error'=>'La persona tiene asignada otra fiesta.']];
        }
    }
    $guests = $db->all("SELECT * FROM guests WHERE event_id=? AND REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(document_id,'-',''),' ',''),'.',''),CHAR(9),''),CHAR(10),''),CHAR(13),'')=? FOR UPDATE", [$event['id'],$document]);
    if (!$guests) return [404, ['codigo'=>'sin_invitacion','error'=>employee_party_event($event['id']) ? 'La cédula no figura en la nómina del evento.' : 'Esta cédula no está invitada a este evento.']];
    if (count($guests) !== 1) return [409, ['codigo'=>'invitado_duplicado','error'=>'La cédula está repetida. Solicita revisión.']];
    $guest = $guests[0];
    if (employee_party_event($event['id']) &&
        (!empty($guest['is_walk_in']) || !$db->one('SELECT guest_id FROM event_employee_roster WHERE guest_id=?', [$guest['id']]))) {
        return [404, ['codigo'=>'sin_invitacion','error'=>'La cédula no figura en la nómina del evento.']];
    }
    if ($partyInvite && $partyInvite['guest_id'] !== $guest['id']) {
        return [409, ['codigo'=>'otra_fiesta','error'=>'La invitación no corresponde a esta fiesta.']];
    }
    if (!event_access_confirmed($event, $guest) || ($partyInvite && $guest['confirmation'] !== 'aceptado')) {
        return [409, ['codigo'=>'invitacion_no_confirmada','error'=>'La invitación no está confirmada.']];
    }
    $previous = $db->one("SELECT id FROM attendance_logs WHERE guest_id=? AND action='entrada' LIMIT 1 FOR UPDATE", [$guest['id']]);
    if (!empty($guest['arrival_at']) || $previous
        || $db->one('SELECT guest_id FROM event_access_admissions WHERE event_id=? AND document_id=? FOR UPDATE', [$event['id'],$document])
        || ($partyInvite && $db->one('SELECT guest_id FROM party_admissions WHERE guest_id=? FOR UPDATE', [$guest['id']]))) {
        return [409, ['codigo'=>'entrada_duplicada','error'=>'Entrada ya registrada. No autorices otro ingreso.']];
    }
    $time = $now->format('Y-m-d H:i:s');
    $db->execute('INSERT INTO event_access_admissions (event_id,document_id,guest_id,admitted_at,operator_id,station) VALUES (?,?,?,?,?,?)',
        [$event['id'],$document,$guest['id'],$time,$operator['id'],$station]);
    if ($partyInvite) {
        $db->execute('INSERT INTO party_admissions (guest_id,admitted_at,operator_id,station) VALUES (?,?,?,?)',
            [$guest['id'],$time,$operator['id'],$station]);
    }
    $db->execute("INSERT INTO attendance_logs (id,guest_id,event_session_id,action,happened_at,attendance_date,registered_by_id,registered_by_name) VALUES (?,?,?,'entrada',?,?,?,?)",
        [new_id('att_'),$guest['id'],$window['session_id'],$time,$now->format('Y-m-d'),$operator['user_id'] ?? null,$operator['name'] ?? null]);
    $db->execute('UPDATE guests SET arrival_at=? WHERE id=?',[$time,$guest['id']]);
    return [200, ['codigo'=>'entrada_autorizada','nombre'=>$guest['name'],'entrada'=>$time]];
}

function event_access_route(Database $db, array $user, string $method, string $path): bool {
    header('Cache-Control: no-store');
    if ($method !== 'POST' || !preg_match('#^/api/event-access/([a-zA-Z0-9_-]+)/admitir$#D', $path, $match)) {
        Response::error('Ruta no encontrada.', 404); return true;
    }
    require_permission($user, 'attendance.manage');
    require_event_access($user, $match[1]);
    $data = request_json();
    $document = event_access_document($data['cedula'] ?? null);
    $station = is_string($data['puesto'] ?? null) ? trim($data['puesto']) : '';
    if (!$document || !$station || strlen($station) > 100) {
        Response::error('Verifica la cédula y el puesto.', 422, ['codigo'=>'datos_invalidos']); return true;
    }
    $pdo = $db->pdo();
    $pdo->beginTransaction();
    try {
        $event = $db->one('SELECT * FROM events WHERE id=? FOR UPDATE', [$match[1]]);
        if (!$event) { Response::error('Evento no encontrado.',404,['codigo'=>'evento_no_encontrado']); return true; }
        if (party_event_reserved($db, $event['id'])) {
            Response::error('Usa el control de fiestas para autorizar la entrada.',409,['codigo'=>'evento_reservado']); return true;
        }
        $sessions = $db->all('SELECT * FROM event_sessions WHERE event_id=? ORDER BY session_date,starts_at', [$event['id']]);
        [$status, $result] = event_access_record($db, $event, $sessions, $document, $station,
            $user + ['user_id'=>$user['id']], event_time());
        if ($status === 200) $pdo->commit();
        Response::json($result, $status);
    } finally {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
    return true;
}
