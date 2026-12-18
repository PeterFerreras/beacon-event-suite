<?php
declare(strict_types=1);

function attendance_legacy_columns(): string {
    return "NOT EXISTS (SELECT 1 FROM attendance_logs a WHERE a.guest_id=g.id AND a.action='entrada' AND a.happened_at=g.arrival_at) AS legacy_entry,
            NOT EXISTS (SELECT 1 FROM attendance_logs a
                LEFT JOIN event_sessions s ON s.id=a.event_session_id AND s.event_id=g.event_id
                WHERE a.guest_id=g.id AND a.action='salida' AND a.happened_at=g.departure_at
                  AND (a.attendance_date IS NOT NULL OR s.id IS NOT NULL)) AS legacy_exit";
}

function event_time(): DateTimeImmutable {
    return new DateTimeImmutable('now', new DateTimeZone('America/Santo_Domingo'));
}

function event_today(): string {
    return event_time()->format('Y-m-d');
}

function default_attendance_day(array $event, string $today): string {
    return $today >= $event['starts_on'] && $today <= $event['ends_on'] ? $today : $event['starts_on'];
}

function attendance_day_sql(): string {
    return 'COALESCE(a.attendance_date,s.session_date,DATE(a.happened_at))';
}

function attendance_state(Database $db, array $guest, string $day): array {
    $logs = $db->all(
        'SELECT a.action,a.happened_at,a.registered_by_name FROM attendance_logs a
         LEFT JOIN event_sessions s ON s.id=a.event_session_id AND s.event_id=?
         WHERE a.guest_id=? AND '.attendance_day_sql().'=?
         ORDER BY a.happened_at',
        [$guest['event_id'], $guest['id'], $day]
    );
    return attendance_for_day($guest, $day, $logs);
}

function attendance_for_day(array $guest, string $day, array $logs): array {
    $entry = $exit = $entryOperator = null;
    foreach ($logs as $log) {
        if ($log['action'] === 'entrada') { if ($entry===null) { $entry=$log['happened_at']; $entryOperator=$log['registered_by_name']??null; } }
        else $exit = $log['happened_at'];
    }
    // Older imports and walk-ins may only have timestamps on the guest.
    if (!$entry && !empty($guest['legacy_entry']) && substr($guest['arrival_at'] ?? '', 0, 10) === $day) $entry = $guest['arrival_at'];
    if (!empty($guest['legacy_exit'])) {
        if ($entry && $entry === $guest['arrival_at']) $exit ??= $guest['departure_at'];
        elseif ($exit === $guest['departure_at']) $exit = null;
    }
    $guest['arrival_at'] = $entry;
    $guest['entry_operator_name']=$entryOperator;
    $guest['departure_at'] = $entry ? $exit : null;
    return $guest;
}

function guests_for_day(Database $db, array $guests, string $eventId, string $day): array {
    $logs = $db->all(
        'SELECT a.guest_id,a.action,a.happened_at,a.registered_by_name FROM attendance_logs a
         JOIN guests g ON g.id=a.guest_id
         LEFT JOIN event_sessions s ON s.id=a.event_session_id AND s.event_id=g.event_id
         WHERE g.event_id=? AND '.attendance_day_sql().'=?
         ORDER BY a.happened_at',
        [$eventId, $day]
    );
    $byGuest = [];
    foreach ($logs as $log) $byGuest[$log['guest_id']][] = $log;
    return array_map(fn($guest) => attendance_for_day($guest, $day, $byGuest[$guest['id']] ?? []), $guests);
}

// A session report uses only explicitly attributed movements, never guessed times.
function guests_for_session(Database $db,array $guests,string $eventId,string $sessionId): array {
    $logs=$db->all("SELECT a.guest_id,a.action,a.happened_at,a.registered_by_name FROM attendance_logs a
        JOIN guests g ON g.id=a.guest_id JOIN event_sessions s ON s.id=a.event_session_id AND s.event_id=g.event_id
        WHERE g.event_id=? AND s.id=? ORDER BY a.happened_at,a.id",[$eventId,$sessionId]);
    $byGuest=[];
    foreach($logs as $log)$byGuest[$log['guest_id']][]=$log;
    return array_map(function($guest)use($byGuest){
        $guest['legacy_entry']=false;$guest['legacy_exit']=false;
        return attendance_for_day($guest,'',$byGuest[$guest['id']]??[]);
    },$guests);
}
function check_guest(Database $db, string $guestId, bool $in,array $user): void {
    $data = request_json();
    $sessionId = str_input($data, 'sesionId') ?: null;
    $requestedDay = str_input($data, 'dia');
    $db->pdo()->beginTransaction();
    try {
        $guest = $db->one('SELECT g.*,e.starts_on,e.ends_on,e.status FROM guests g JOIN events e ON e.id=g.event_id WHERE g.id=? FOR UPDATE', [$guestId]);
        if (!$guest) { Response::error('Invitado no encontrado', 404); return; }
        if (employee_party_event($guest['event_id'])) {
            Response::error('Usa el control de cintillos para registrar la entrada única.',409); return;
        }
        if ($in && party_event_reserved($db,$guest['event_id'])) {
            Response::error('Usa el control de fiestas para autorizar la entrada.',409); return;
        }
        if ($guest['status'] === 'finalizado') { Response::error('El evento está finalizado.', 409); return; }
        $session = $sessionId ? $db->one('SELECT session_date FROM event_sessions WHERE id=? AND event_id=?', [$sessionId,$guest['event_id']]) : null;
        if ($sessionId && !$session) { Response::error('Sesión no encontrada en este evento.', 404); return; }
        $day = $requestedDay ?? $session['session_date'] ?? default_attendance_day($guest, event_today());
        if (($session && $session['session_date'] !== $day) || !valid_date($day) ||
            $day < $guest['starts_on'] || $day > $guest['ends_on']) {
            Response::error('La fecha de asistencia debe pertenecer al evento y a la sesión elegida.', 422);
            return;
        }
        $legacy = $db->one('SELECT '.attendance_legacy_columns().' FROM guests g WHERE g.id=?', [$guestId]);
        $state = attendance_state($db, $guest + $legacy, $day);
        if ($in && $state['arrival_at']) { Response::error('Este invitado ya tiene entrada ese día.', 409); return; }
        if (!$in && !$state['arrival_at']) { Response::error('Registra una entrada para ese día antes de registrar la salida.', 409); return; }
        if (!$in && $state['departure_at']) { Response::error('Este invitado ya tiene salida ese día.', 409); return; }

        $time = event_time()->format('Y-m-d H:i:s');
        $action = $in ? 'entrada' : 'salida';
        $db->execute('INSERT INTO attendance_logs (id,guest_id,event_session_id,action,happened_at,attendance_date,registered_by_id,registered_by_name) VALUES (?,?,?,?,?,?,?,?)',
            [new_id('att_'),$guestId,$sessionId,$action,$time,$day,$user['id'],$user['name']]);
        // Preserve aggregate attendance for existing reports and event totals.
        $sql = $in ? 'arrival_at=COALESCE(arrival_at,?)' : 'departure_at=COALESCE(departure_at,?)';
        $db->execute('UPDATE guests SET '.$sql.' WHERE id=?', [$time,$guestId]);
        $db->pdo()->commit();
    } finally {
        if ($db->pdo()->inTransaction()) $db->pdo()->rollBack();
    }
    Response::json(['updated'=>true, $in ? 'llegada' : 'salida'=>$time]);
}
