<?php
declare(strict_types=1);

require_once __DIR__.'/cedulado-group.php';

const CEDULADO_LEASE_SECONDS = 43200;
const CEDULADO_DOWNLOAD_SECONDS = 120;

function cedulado_windows(array $event, array $sessions): array {
    $zone = new DateTimeZone('America/Santo_Domingo');
    if (!$sessions) return [[
        (new DateTimeImmutable($event['starts_on'], $zone))->getTimestamp(),
        (new DateTimeImmutable($event['ends_on'], $zone))->modify('+1 day')->getTimestamp(),
    ]];
    $windows = [];
    foreach ($sessions as $session) {
        $date = $session['session_date'];
        if ($date < $event['starts_on'] || $date > $event['ends_on']) continue;
        $start = (new DateTimeImmutable($date.' '.$session['starts_at'], $zone))->getTimestamp();
        $end = (new DateTimeImmutable($date.' '.$session['ends_at'], $zone))->getTimestamp();
        if ($end > $start) $windows[] = [$start, $end];
    }
    return $windows;
}

function cedulado_sessions(Database $db, string $id): array {
    $sessions = $db->all('SELECT * FROM event_sessions WHERE event_id=? ORDER BY session_date,starts_at', [$id]);
    $party = $db->all('SELECT s.* FROM event_sessions s JOIN party_sessions p ON p.session_id=s.id WHERE s.event_id=? ORDER BY s.session_date,s.starts_at', [$id]);
    return [$sessions, $party ?: null];
}

function cedulado_expiry(array $event, array $windows, int $requested): int {
    return $event['status'] === 'activo' && $windows ? min($requested, max(array_column($windows, 1))) : 0;
}

function cedulado_code(mixed $code): ?string {
    if (!is_string($code)) return null;
    $code = strtoupper(trim($code));
    return preg_match('/^[0-9A-F]{20}$/D', $code) ? hash('sha256', $code) : null;
}

function cedulado_token(mixed $token): ?string {
    return is_string($token) && preg_match('/^[0-9a-f]{64}$/D', $token) ? hash('sha256', $token) : null;
}

function cedulado_admin(Database $db, array $user, string $method, string $id, ?string $kind, ?string $row): void {
    require_permission($user, 'events.edit');
    require_permission($user, 'attendance.manage');
    require_event_access($user, $id);
    $now = time();
    if ($method === 'GET' && $kind === null) {
        Response::json([
            'codes'=>$db->all('SELECT c.id,c.kind,c.label,c.created_at,c.expires_at,c.used_at,c.revoked_at,d.expires_at AS download_until,d.used_at AS downloaded_at FROM cedulado_codes c LEFT JOIN cedulado_downloads d ON d.code_id=c.id WHERE c.event_id=? ORDER BY c.created_at DESC', [$id]),
            'devices'=>$db->all('SELECT id,label,code_id,created_at,last_sync,expires_at,lease_until,revoked_at FROM cedulado_devices WHERE event_id=? ORDER BY created_at DESC', [$id]),
            'groups'=>$db->all('SELECT g.id,g.label,g.seat_limit,g.activation_starts_at,g.expires_at,g.revoked_at,
                (SELECT COUNT(*) FROM cedulado_group_claims s WHERE s.group_id=g.id) AS used_seats
                FROM cedulado_groups g WHERE g.event_id=? ORDER BY g.expires_at DESC', [$id]),
        ]);
        return;
    }
    if ($method === 'DELETE' && $row !== null) {
        if ($kind === 'groups') {
            cedulado_group_revoke($db,$id,$row,$now);
            Response::json(['revoked'=>true]); return;
        }
        $table = $kind === 'codes' ? 'cedulado_codes' : 'cedulado_devices';
        $db->execute("UPDATE $table SET revoked_at=COALESCE(revoked_at,?) WHERE event_id=? AND id=?", [$now,$id,$row]);
        Response::json(['revoked'=>true]);
        return;
    }
    if ($method !== 'POST' || $kind !== 'codes' || $row !== null) {
        Response::error('Ruta no encontrada.',404); return;
    }
    $data = request_json();
    $label = is_string($data['label'] ?? null) ? trim($data['label']) : '';
    $purpose = $data['kind'] ?? '';
    $requested = $data['expiresAt'] ?? null;
    if (!$label || strlen($label)>100 || !in_array($purpose,['activation','download'],true) || !is_int($requested)) {
        Response::error('Revisa el tipo, la etiqueta y la vigencia.',422); return;
    }
    $event = $db->one('SELECT * FROM events WHERE id=?', [$id]);
    if (!$event) { Response::error('Evento no encontrado.',404); return; }
    [$sessions,$party] = cedulado_sessions($db,$id);
    $expiry = cedulado_expiry($event, cedulado_windows($event, $party ?? $sessions), $requested);
    if ($expiry <= $now) { Response::error('El evento no tiene vigencia disponible.',409); return; }
    $code = strtoupper(bin2hex(random_bytes(10)));
    $db->execute('INSERT INTO cedulado_codes (id,event_id,kind,secret_hash,label,created_by,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?)',
        [new_id('cc_'),$id,$purpose,cedulado_code($code),$label,$user['id'],$now,$expiry]);
    Response::json(['code'=>$code,'expiresAt'=>$expiry],201);
}

function cedulado_issue(Database $db, array $data, bool $download, ?array $user = null, ?string $webEvent = null): void {
    $hash = cedulado_code($data['code'] ?? null);
    $token = cedulado_token($data['token'] ?? null);
    if ((!$webEvent && !$hash) || (!$download && !$token)) {
        Response::error('Código o solicitud inválida.',403); return;
    }
    if ($webEvent) {
        require_permission($user, 'attendance.manage');
        require_event_access($user, $webEvent);
    }
    $pdo = $db->pdo();
    $pdo->beginTransaction();
    try {
        $now = time();
        $code = $webEvent ? $db->one("SELECT * FROM cedulado_codes WHERE event_id=? AND kind='activation' AND revoked_at IS NULL AND expires_at>? ORDER BY expires_at DESC LIMIT 1", [$webEvent,$now])
            : $db->one('SELECT * FROM cedulado_codes WHERE secret_hash=? FOR UPDATE', [$hash]);
        if ($webEvent && !$code) {
            Response::error('El evento no tiene habilitada la validación sin conexión.',403); return;
        }
        if (!$code || $code['revoked_at'] !== null || (int)$code['expires_at'] <= $now
            || $code['kind'] !== ($download ? 'download' : 'activation')) {
            Response::error('Código inválido, vencido o revocado. Verifica el tipo de código.',403); return;
        }
        $event = $db->one('SELECT * FROM events WHERE id=?', [$code['event_id']]);
        [$sessions,$party] = cedulado_sessions($db,$event['id']);
        $expiry = cedulado_expiry($event,cedulado_windows($event,$party ?? $sessions),(int)$code['expires_at']);
        if ($webEvent) {
            $session = $db->one('SELECT UNIX_TIMESTAMP(expires_at) AS expires_at FROM auth_sessions WHERE id=? AND user_id=?',[$user['session_id'],$user['id']]);
            $expiry = min($expiry,(int)($session['expires_at'] ?? 0));
        }
        if ($expiry <= $now) { Response::error('Evento fuera de vigencia.',403); return; }
        if ($download) {
            if ($code['used_at'] !== null) { Response::error('Código de descarga utilizado.',403); return; }
            if (!cedulado_apk()) { Response::error('La APK no está disponible.',503); return; }
            $secret = bin2hex(random_bytes(32));
            $until = min($expiry,$now + CEDULADO_DOWNLOAD_SECONDS);
            $db->execute('INSERT INTO cedulado_downloads (token_hash,code_id,expires_at) VALUES (?,?,?)',
                [cedulado_token($secret),$code['id'],$until]);
            $db->execute('UPDATE cedulado_codes SET used_at=? WHERE id=?',[$now,$code['id']]);
            $pdo->commit();
            Response::json(['ticket'=>$secret,'expiresAt'=>$until],201); return;
        }
        if (!$webEvent) {
            $group = cedulado_group_for_activation($db,$code['id']);
            if ($group && ($group['revoked_at'] !== null || $now < (int)($group['preparation_starts_at'] ?? $group['activation_starts_at']))) {
                Response::error('La activación de este grupo todavía no está disponible o fue revocada.',403); return;
            }
        }
        $existing = $db->one('SELECT id,event_id,code_id,web_user_id FROM cedulado_devices WHERE token_hash=?',[$token]);
        if ($existing) {
            if ($existing['event_id'] !== $event['id'] || ($webEvent ? $existing['web_user_id'] !== $user['id'] : $existing['code_id'] !== $code['id'])) {
                Response::error('Código o dispositivo inválido.',403); return;
            }
        } else {
            if (!$webEvent && $code['used_at'] !== null) { Response::error('Código de activación utilizado.',403); return; }
            $deviceId = new_id('cd_');
            $db->execute('INSERT INTO cedulado_devices (id,event_id,code_id,web_user_id,web_session_id,token_hash,label,created_at,last_sync,expires_at,lease_until) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                [$deviceId,$event['id'],$webEvent ? null : $code['id'],$user['id'] ?? null,$user['session_id'] ?? null,$token,$webEvent ? 'Navegador' : $code['label'],$now,$now,$expiry,min($expiry,$now+CEDULADO_LEASE_SECONDS)]);
            if (!$webEvent) $db->execute('UPDATE cedulado_codes SET used_at=? WHERE id=?',[$now,$code['id']]);
        }
        $pdo->commit();
    } finally {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
    cedulado_sync($db, $token, []);
}

function cedulado_directory(Database $db, array $event, ?array $party): array {
    $params = [$event['id']];
    $join = $party === null ? '' : ' JOIN party_invites p ON p.guest_id=g.id JOIN event_sessions s ON s.id=p.session_id AND s.event_id=g.event_id';
    $employeeFields = '';
    if (employee_party_event($event['id'])) {
        $join .= ' JOIN event_employee_roster er ON er.guest_id=g.id';
        $employeeFields = ', er.direction, er.department';
    }
    $rows = $db->all("SELECT g.id,g.name,g.document_id,g.confirmation,g.arrival_at".$employeeFields.($party === null ? '' : ',s.session_date,s.starts_at,s.ends_at')."
        FROM guests g$join WHERE g.event_id=? ORDER BY g.name,g.id", $params);
    $directory = [];
    foreach ($rows as $row) {
        $document = event_access_document($row['document_id']);
        if (!$document) continue;
        if (isset($directory[$document])) {
            $directory[$document] = ['document'=>$document,'status'=>'invitado_duplicado'];
            continue;
        }
        $allowed = event_access_confirmed($event,$row) && ($party === null || $row['confirmation'] === 'aceptado');
        $guest = ['id'=>$row['id'],'document'=>$document,'name'=>$row['name'],
            'status'=>!empty($row['arrival_at']) ? 'entrada_duplicada' : ($allowed ? 'elegible' : 'invitacion_no_confirmada')];
        if ($party !== null) {
            $guest['window'] = cedulado_windows($event,[$row])[0] ?? [];
        }
        if (employee_party_event($event['id'])) {
            $guest['direction'] = $row['direction'];
            $guest['department'] = $row['department'];
        }
        $directory[$document] = $guest;
    }
    return array_values($directory);
}

function cedulado_preview_window(?array $group, string $eventId, array $windows): ?array {
    if (($group['id'] ?? null) !== 'cg_fiesta_ac6ddbdb1e' || $eventId !== 'ev_f4b5fd3b9632dda9' || !$windows) return null;
    $start = (int)($group['preparation_starts_at'] ?? 0);
    $end = min(array_column($windows, 0));
    return $start > 0 && $start < $end ? [$start, $end] : null;
}

function cedulado_attempt(array $attempt): bool {
    return is_string($attempt['id'] ?? null)
        && preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D', $attempt['id'])
        && event_access_document($attempt['document'] ?? null) !== null
        && is_int($attempt['time'] ?? null);
}

function cedulado_sync(Database $db, ?string $hash, array $attempts, bool $includeDirectory = true): void {
    if (!$hash) { Response::error('Se requiere autorización.',401); return; }
    if (count($attempts)>100 || !array_is_list($attempts)) { Response::error('Lote inválido.',422); return; }
    foreach ($attempts as $attempt) {
        if (!is_array($attempt) || !cedulado_attempt($attempt)) { Response::error('Validación inválida.',422); return; }
    }
    $device = $db->one('SELECT event_id FROM cedulado_devices WHERE token_hash=?',[$hash]);
    if (!$device) { Response::error('Autorización inválida.',401); return; }

    $pdo = $db->pdo();
    $pdo->beginTransaction();
    try {
        $event = $db->one('SELECT * FROM events WHERE id=? FOR UPDATE', [$device['event_id']]);
        $device = $db->one('SELECT * FROM cedulado_devices WHERE token_hash=? FOR UPDATE', [$hash]);
        $now = time();
        if (!$event || !$device || $device['revoked_at'] !== null) { Response::error('Autorización revocada.',403); return; }
        $operator = ['id'=>$device['id'],'name'=>'CedulaDO · '.$device['label']];
        $authorizationExpiry = (int)$device['expires_at'];
        $preparing = false;
        $group = null;
        if ($device['web_user_id'] !== null) {
            $webUser = $db->one('SELECT u.id,u.name,u.email,u.role,u.active,UNIX_TIMESTAMP(s.expires_at) AS session_expiry FROM users u JOIN auth_sessions s ON s.user_id=u.id WHERE u.id=? AND u.active=1 AND s.id=? AND s.expires_at>NOW()',[$device['web_user_id'],$device['web_session_id']]);
            $webUser = $webUser ? enrich_user_access($db,$webUser) : null;
            if (!$webUser || !has_permission($webUser,'attendance.manage') || !can_access_event($webUser,$event['id'])) {
                Response::error('Permiso de asistencia revocado.',403); return;
            }
            $authorizationExpiry = min($authorizationExpiry,(int)$webUser['session_expiry']);
            $operator = ['id'=>$webUser['id'],'user_id'=>$webUser['id'],'name'=>$webUser['name']];
        } else {
            $code = $db->one('SELECT revoked_at FROM cedulado_codes WHERE id=? FOR UPDATE', [$device['code_id']]);
            if (!$code || $code['revoked_at'] !== null) { Response::error('Código revocado.',403); return; }
            $group = cedulado_group_for_activation($db,$device['code_id']);
            if ($group && ($group['revoked_at'] !== null || $now < (int)($group['preparation_starts_at'] ?? $group['activation_starts_at']))) {
                Response::error('La autorización del grupo no está disponible.',403); return;
            }
            $preparing = $group !== null && $now < (int)$group['activation_starts_at'];
        }
        [$sessions,$party] = cedulado_sessions($db,$event['id']);
        $windows = cedulado_windows($event,$party ?? $sessions);
        $expiry = cedulado_expiry($event,$windows,$authorizationExpiry);
        if ($now >= $expiry) { Response::error('Autorización vencida.',403); return; }
        $preview = cedulado_preview_window($group, $event['id'], $windows);
        $testing = $preview !== null && $now >= $preview[0] && $now < $preview[1];
        $previewGuests = null;
        $results = [];
        foreach ($attempts as $attempt) {
            $receipt = $db->one('SELECT outcome FROM cedulado_receipts WHERE device_id=? AND request_id=?',
                [$device['id'],$attempt['id']]);
            if ($receipt) {
                $results[] = ['id'=>$attempt['id'],'status'=>$receipt['outcome']];
                continue;
            }
            $claimed = $attempt['time'];
            $outcome = 'fuera_de_vigencia';
            if ($now < (int)$device['lease_until'] && $claimed >= max((int)$device['created_at'],$now-CEDULADO_LEASE_SECONDS)
                && $claimed < min($expiry,(int)$device['lease_until']) && $claimed <= $now) {
                $document = event_access_document($attempt['document']);
                if ($preview !== null && $claimed >= $preview[0] && $claimed < $preview[1]) {
                    $previewGuests ??= array_column(cedulado_directory($db,$event,$party), 'status', 'document');
                    $status = $previewGuests[$document] ?? 'sin_invitacion';
                    $outcome = $status === 'elegible' ? 'validacion_de_prueba' : $status;
                } elseif (!$preparing) {
                    $localTime = event_time()->setTimestamp($claimed);
                    [, $result] = event_access_record($db,$event,$sessions,$document,$device['label'],$operator,$localTime,$party);
                    $outcome = $result['codigo'];
                }
            }
            $db->execute('INSERT INTO cedulado_receipts (device_id,request_id,outcome,received_at) VALUES (?,?,?,?)',
                [$device['id'],$attempt['id'],$outcome,$now]);
            $results[] = ['id'=>$attempt['id'],'status'=>$outcome];
        }
        // Keep a prepared installation usable overnight without storing a guest directory.
        $until = $preparing ? $expiry : min($expiry,$now+CEDULADO_LEASE_SECONDS);
        $db->execute('UPDATE cedulado_devices SET last_sync=?,lease_until=? WHERE id=?',[$now,$until,$device['id']]);
        $directory = $preparing && !$testing ? [] : ($includeDirectory ? cedulado_directory($db,$event,$party) : null);
        if ($testing) {
            array_unshift($windows, $preview);
            if ($directory !== null && $party !== null) {
                foreach ($directory as &$guest) {
                    if (!empty($guest['window'])) $guest['window'][0] = $preview[0];
                }
                unset($guest);
            }
        }
        $pdo->commit();
        Response::json([
            'eventId'=>$event['id'],'eventName'=>$event['name'],'deviceId'=>$device['id'],
            'startsOn'=>$event['starts_on'],'endsOn'=>$event['ends_on'],
            'serverTime'=>$now,'expiresAt'=>$until,'authorizationEndsAt'=>$expiry,'windows'=>$windows,
            'guests'=>$directory,'results'=>$results,'preview'=>$testing,
        ]);
    } finally {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
}

function cedulado_apk(bool $group = false): ?string {
    $configured = getenv($group ? 'CEDULADO_GROUP_APK_PATH' : 'CEDULADO_APK_PATH');
    $filename = $group ? 'CedulaDO-Operativa.apk' : 'CedulaDO.apk';
    $path = realpath($configured ?: dirname(__DIR__,3).DIRECTORY_SEPARATOR.'private'.DIRECTORY_SEPARATOR.$filename);
    if (!$path || !is_file($path) || !is_readable($path) || strtolower(pathinfo($path, PATHINFO_EXTENSION)) !== 'apk') return null;
    $normalized = strtolower(str_replace('\\','/',$path));
    foreach ([dirname(__DIR__,2), $_SERVER['DOCUMENT_ROOT'] ?? ''] as $root) {
        $resolved = $root !== '' ? realpath($root) : false;
        if ($resolved && str_starts_with($normalized, rtrim(strtolower(str_replace('\\','/',$resolved)),'/').'/')) return null;
    }
    return $path;
}

function cedulado_download(Database $db): void {
    $hash = cedulado_token($_POST['ticket'] ?? null);
    if (!$hash) { Response::error('Autorización de descarga inválida.',403); return; }
    $ticket = $db->one("SELECT s.group_id FROM cedulado_downloads d JOIN cedulado_codes c ON c.id=d.code_id
        JOIN events e ON e.id=c.event_id LEFT JOIN cedulado_group_claims s ON s.download_code_id=c.id
        WHERE d.token_hash=? AND d.used_at IS NULL AND d.expires_at>? AND c.expires_at>?
        AND c.revoked_at IS NULL AND e.status='activo'",[$hash,time(),time()]);
    if (!$ticket) { Response::error('La autorización de descarga venció o ya se usó.',403); return; }
    $path = cedulado_apk($ticket['group_id'] !== null);
    $file = $path ? fopen($path,'rb') : false;
    if (!$file) { Response::error('La APK no está disponible.',503); return; }
    try {
        $now = time();
        $updated = $db->execute("UPDATE cedulado_downloads d JOIN cedulado_codes c ON c.id=d.code_id
            JOIN events e ON e.id=c.event_id SET d.used_at=?
            WHERE d.token_hash=? AND d.used_at IS NULL AND d.expires_at>? AND c.expires_at>?
            AND c.revoked_at IS NULL AND e.status='activo'", [$now,$hash,$now,$now]);
        if ($updated !== 1) { Response::error('La autorización de descarga venció o ya se usó.',403); return; }
        header('Content-Type: application/vnd.android.package-archive');
        header('Content-Disposition: attachment; filename="CedulaDO.apk"');
        header('X-Content-Type-Options: nosniff');
        fpassthru($file);
    } finally {
        fclose($file);
    }
}

function cedulado_update(Database $db, bool $download): void {
    $authorization = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    $token = preg_match('/^Bearer ([0-9a-f]{64})$/D', $authorization, $parts) ? cedulado_token($parts[1]) : null;
    $now = time();
    if (!$token || !$db->one(
        "SELECT d.id FROM cedulado_devices d JOIN cedulado_codes c ON c.id=d.code_id JOIN events e ON e.id=d.event_id
         WHERE d.token_hash=? AND d.expires_at>? AND d.revoked_at IS NULL
         AND c.revoked_at IS NULL AND c.expires_at>? AND e.status='activo'",
        [$token,$now,$now]
    )) { Response::error('Autorización inválida o vencida.',401); return; }
    $apk = cedulado_apk(true);
    $manifest = $apk ? dirname($apk).DIRECTORY_SEPARATOR.'CedulaDO-Operativa.update.json' : '';
    $data = $manifest && is_file($manifest) ? json_decode((string)file_get_contents($manifest),true) : null;
    if (!is_array($data) || !is_int($data['versionCode'] ?? null) || !is_string($data['versionName'] ?? null)
        || !preg_match('/^[a-f0-9]{64}$/D', $data['sha256'] ?? '')) {
        Response::error('No hay una actualización publicada.',404); return;
    }
    if (!$download) {
        Response::json(['versionCode'=>$data['versionCode'],'versionName'=>$data['versionName'],
            'sha256'=>$data['sha256'],'mandatory'=>($data['mandatory'] ?? false) === true]);
        return;
    }
    $stream = fopen($apk, 'rb');
    if (!$stream) { Response::error('La actualización no está disponible.',503); return; }
    try {
        $digest = hash_init('sha256');
        hash_update_stream($digest,$stream);
        if (!hash_equals($data['sha256'],hash_final($digest)) || !rewind($stream)) {
            Response::error('La actualización no está disponible.',503); return;
        }
        header('Content-Type: application/vnd.android.package-archive');
        header('Content-Disposition: attachment; filename="CedulaDO.apk"');
        header('Content-Length: '.fstat($stream)['size']);
        header('X-Content-Type-Options: nosniff');
        fpassthru($stream);
    } finally {
        fclose($stream);
    }
}

function cedulado_route(Database $db, string $method, string $path): bool {
    if (!str_starts_with($path,'/api/cedulado/')) return false;
    header('Cache-Control: no-store');
    header('Referrer-Policy: no-referrer');
    if ($method === 'GET' && in_array($path,['/api/cedulado/update','/api/cedulado/update-apk'],true)) {
        cedulado_update($db,$path === '/api/cedulado/update-apk'); return true;
    }
    if ($method === 'POST') {
        if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 32000) {
            Response::error('Solicitud demasiado grande.',413); return true;
        }
        if ($path === '/api/cedulado/activate' || $path === '/api/cedulado/download-ticket') {
            cedulado_issue($db,request_json(),$path === '/api/cedulado/download-ticket'); return true;
        }
        if ($path === '/api/cedulado/group-enroll') { cedulado_group_enroll($db, request_json()); return true; }
        if ($path === '/api/cedulado/download') { cedulado_download($db); return true; }
        if ($path === '/api/cedulado/sync') {
            $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
            $hash = preg_match('/^Bearer ([0-9a-f]{64})$/D', $header, $match) ? cedulado_token($match[1]) : null;
            $data = request_json();
            $attempts = $data['attempts'] ?? [];
            if (!is_array($attempts)) { Response::error('Lote inválido.',422); return true; }
            cedulado_sync($db,$hash,$attempts,($data['includeDirectory'] ?? true) !== false); return true;
        }
        if (preg_match('#^/api/cedulado/events/([A-Za-z0-9_-]+)/web$#D',$path,$match)) {
            cedulado_issue($db,request_json(),false,require_auth($db),$match[1]); return true;
        }
    }
    if (preg_match('#^/api/cedulado/events/([A-Za-z0-9_-]+)(?:/(codes|devices|groups)(?:/([A-Za-z0-9_-]+))?)?$#D',$path,$match)) {
        cedulado_admin($db,require_auth($db),$method,$match[1],$match[2] ?? null,$match[3] ?? null); return true;
    }
    Response::error('Ruta no encontrada.',404);
    return true;
}
