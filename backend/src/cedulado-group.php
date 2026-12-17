<?php
declare(strict_types=1);

function cedulado_group_key(string $invite, string $claim, string $purpose): string {
    return hash_hmac('sha256', $purpose."\n".$claim, $invite);
}

function cedulado_group_for_activation(Database $db, string $codeId): ?array {
    return $db->one('SELECT g.preparation_starts_at,g.activation_starts_at,g.revoked_at FROM cedulado_group_claims s
        JOIN cedulado_groups g ON g.id=s.group_id WHERE s.activation_code_id=?',[$codeId]);
}

function cedulado_group_enroll(Database $db, array $data): void {
    $invite = $data['invite'] ?? null;
    $claim = $data['claim'] ?? null;
    $code = $data['code'] ?? '';
    $inviteHash = cedulado_token($invite);
    $claimHash = cedulado_token($claim);
    if (!$inviteHash || !$claimHash || !is_string($code) || strlen($code)>64) {
        Response::error('Invitación o clave incorrecta.',403); return;
    }
    $pdo = $db->pdo();
    $pdo->beginTransaction();
    try {
        $now = time();
        $group = $db->one('SELECT * FROM cedulado_groups WHERE invite_hash=? FOR UPDATE',[$inviteHash]);
        if (!$group || $group['revoked_at'] !== null || (int)$group['expires_at'] <= $now
            || !hash_equals($group['access_hash'],hash('sha256',$invite."\n".trim($code)))) {
            Response::error('Invitación o clave incorrecta, vencida o revocada.',403); return;
        }
        $event = $db->one('SELECT * FROM events WHERE id=?',[$group['event_id']]);
        if (!$event) { Response::error('Evento fuera de vigencia.',403); return; }
        [$sessions,$party] = cedulado_sessions($db,$event['id']);
        $expiry = cedulado_expiry($event,cedulado_windows($event,$party ?? $sessions),(int)$group['expires_at']);
        if ($expiry <= $now) { Response::error('Evento fuera de vigencia.',403); return; }
        $activation = strtoupper(substr(cedulado_group_key($invite,$claim,'activation'),0,20));
        $seat = $db->one('SELECT * FROM cedulado_group_claims WHERE group_id=? AND claim_hash=?',[$group['id'],$claimHash]);
        if (!$seat) {
            if (!cedulado_apk(true)) { Response::error('La APK no está disponible.',503); return; }
            $count = (int)$db->one('SELECT COUNT(*) AS devices FROM cedulado_group_claims WHERE group_id=?',[$group['id']])['devices'];
            if ($group['seat_limit'] !== null && $count >= (int)$group['seat_limit']) {
                Response::error('El grupo agotó los cupos de dispositivos.',409); return;
            }
            $label = $group['label'].' · Equipo '.($count+1);
            $seat = ['activation_code_id'=>new_id('cc_'),'download_code_id'=>new_id('cc_')];
            foreach (['activation'=>cedulado_code($activation),'download'=>cedulado_group_key($invite,$claim,'download-code')] as $kind=>$hash) {
                $db->execute('INSERT INTO cedulado_codes (id,event_id,kind,secret_hash,label,created_by,created_at,expires_at,used_at) VALUES (?,?,?,?,?,?,?,?,?)',
                    [$seat[$kind.'_code_id'],$event['id'],$kind,$hash,$label,'grupo_cedulado',$now,$expiry,$kind === 'download' ? $now : null]);
            }
            $db->execute('INSERT INTO cedulado_group_claims (group_id,claim_hash,activation_code_id,download_code_id) VALUES (?,?,?,?)',
                [$group['id'],$claimHash,$seat['activation_code_id'],$seat['download_code_id']]);
        }
        $codes = $db->all('SELECT revoked_at FROM cedulado_codes WHERE id IN (?,?)',[$seat['activation_code_id'],$seat['download_code_id']]);
        if (count($codes)!==2 || array_filter($codes, fn($value)=>$value['revoked_at']!==null)) {
            Response::error('El acceso de este equipo fue revocado.',403); return;
        }
        $previous = $db->one('SELECT expires_at,used_at FROM cedulado_downloads WHERE code_id=? FOR UPDATE',[$seat['download_code_id']]);
        $ticket = null;
        $downloadUntil = null;
        if (!$previous || $previous['used_at'] === null) {
            $downloadUntil = $previous && (int)$previous['expires_at'] > $now
                ? (int)$previous['expires_at'] : min($expiry,$now+CEDULADO_DOWNLOAD_SECONDS);
            $ticket = cedulado_group_key($invite,$claim,'ticket-'.$downloadUntil);
            $ticketHash = cedulado_token($ticket);
            if (!$previous) {
                $db->execute('INSERT INTO cedulado_downloads (token_hash,code_id,expires_at) VALUES (?,?,?)',
                    [$ticketHash,$seat['download_code_id'],$downloadUntil]);
            } elseif ((int)$previous['expires_at'] !== $downloadUntil) {
                $db->execute('UPDATE cedulado_downloads SET token_hash=?,expires_at=? WHERE code_id=?',
                    [$ticketHash,$downloadUntil,$seat['download_code_id']]);
            }
        }
        $pdo->commit();
        Response::json(['activationCode'=>$activation,'eventName'=>$event['name'],'ticket'=>$ticket,
            'downloadUntil'=>$downloadUntil,
            'activationStartsAt'=>(int)($group['preparation_starts_at'] ?? $group['activation_starts_at']),
            'directoryStartsAt'=>(int)$group['activation_starts_at'],'expiresAt'=>$expiry]);
    } finally {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
}

function cedulado_group_revoke(Database $db, string $event, string $group, int $now): void {
    $pdo = $db->pdo();
    $pdo->beginTransaction();
    try {
        $db->execute('UPDATE cedulado_groups SET revoked_at=COALESCE(revoked_at,?) WHERE event_id=? AND id=?',[$now,$event,$group]);
        $db->execute('UPDATE cedulado_codes c JOIN cedulado_group_claims s ON c.id IN (s.activation_code_id,s.download_code_id)
            JOIN cedulado_groups g ON g.id=s.group_id SET c.revoked_at=COALESCE(c.revoked_at,?) WHERE g.event_id=? AND g.id=?',[$now,$event,$group]);
        $pdo->commit();
    } finally {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
}
