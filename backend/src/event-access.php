<?php
declare(strict_types=1);

function event_access_document(mixed $value): ?string {
    if (!is_string($value) || !preg_match('/^[0-9\s-]+$/D', $value)) return null;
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
    // Events without sessions use their existing date range; never create synthetic sessions.
    if (!$sessions) return ['session_id'=>null];
    $today = array_filter($sessions, fn($s) => $s['session_date'] === $day);
    if (!$today) return ['codigo'=>'dia_incorrecto', 'error'=>'El evento no tiene sesiones para hoy.'];
    foreach ($today as $session) {
        if ($time >= $session['starts_at'] && $time < $session['ends_at']) return ['session_id'=>$session['id']];
    }
    return ['codigo'=>'fuera_de_horario', 'error'=>'El evento está fuera de su horario de acceso.'];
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
        // Serialize gate requests for this event, including duplicate guest records.
        $event = $db->one('SELECT * FROM events WHERE id=? FOR UPDATE', [$match[1]]);
        if (!$event) { Response::error('Evento no encontrado.',404,['codigo'=>'evento_no_encontrado']); return true; }
        $now = event_time();
        $sessions = $db->all('SELECT * FROM event_sessions WHERE event_id=? ORDER BY session_date,starts_at', [$event['id']]);
        $window = event_access_window($event, $sessions, $now);
        if (isset($window['codigo'])) { Response::error($window['error'],409,['codigo'=>$window['codigo']]); return true; }
        $guests = $db->all("SELECT * FROM guests WHERE event_id=? AND REPLACE(REPLACE(REPLACE(REPLACE(document_id,'-',''),' ',''),'.',''),CHAR(9),'')=? FOR UPDATE", [$event['id'],$document]);
        if (!$guests) { Response::error('Esta cédula no está invitada a este evento.',404,['codigo'=>'sin_invitacion']); return true; }
        if (count($guests) !== 1) { Response::error('La cédula está repetida en este evento. Solicita revisión al supervisor.',409,['codigo'=>'invitado_duplicado']); return true; }
        $guest = $guests[0];
        if ($guest['confirmation'] === 'rechazado' || (!empty($event['requires_confirmation']) && $guest['confirmation'] !== 'aceptado')) {
            Response::error('La invitación no está confirmada.',409,['codigo'=>'invitacion_no_confirmada']); return true;
        }
        $previous = $db->one("SELECT id FROM attendance_logs WHERE guest_id=? AND action='entrada' LIMIT 1", [$guest['id']]);
        if (!empty($guest['arrival_at']) || $previous || $db->one('SELECT guest_id FROM event_access_admissions WHERE event_id=? AND document_id=?',[$event['id'],$document])) {
            Response::error('Entrada ya registrada. No autorices otro ingreso.',409,['codigo'=>'entrada_duplicada']); return true;
        }
        $time = $now->format('Y-m-d H:i:s');
        try {
            $db->execute('INSERT INTO event_access_admissions (event_id,document_id,guest_id,admitted_at,operator_id,station) VALUES (?,?,?,?,?,?)',
                [$event['id'],$document,$guest['id'],$time,$user['id'],$station]);
        } catch (PDOException $error) {
            if ((int)($error->errorInfo[1] ?? 0) !== 1062) throw $error;
            Response::error('Entrada ya registrada. No autorices otro ingreso.',409,['codigo'=>'entrada_duplicada']); return true;
        }
        $db->execute("INSERT INTO attendance_logs (id,guest_id,event_session_id,action,happened_at,attendance_date) VALUES (?,?,?,'entrada',?,?)",
            [new_id('att_'),$guest['id'],$window['session_id'],$time,$now->format('Y-m-d')]);
        $db->execute('UPDATE guests SET arrival_at=? WHERE id=?',[$time,$guest['id']]);
        $pdo->commit();
        Response::json(['codigo'=>'entrada_autorizada','nombre'=>$guest['name'],'entrada'=>$time]);
    } finally {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
    return true;
}
