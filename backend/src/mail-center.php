<?php
declare(strict_types=1);

function mail_secret_key(): string {
    $path = getenv('MAIL_ENCRYPTION_KEY_FILE') ?: __DIR__.'/../private/mail.key';
    $directory = dirname($path);
    if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) throw new RuntimeException('No se pudo crear el almacen privado de correo.');
    if (!is_file($path)) {
        $file = @fopen($path, 'x');
        if ($file) { fwrite($file, random_bytes(32)); fclose($file); @chmod($path, 0600); }
    }
    $key = @file_get_contents($path);
    if ($key === false || strlen($key) !== 32) throw new RuntimeException('La clave privada de correo no esta disponible.');
    return $key;
}

function mail_encrypt_password(string $password): string {
    $iv = random_bytes(12);
    $encrypted = openssl_encrypt($password, 'aes-256-gcm', mail_secret_key(), OPENSSL_RAW_DATA, $iv, $tag);
    if ($encrypted === false) throw new RuntimeException('No se pudo proteger la contrasena SMTP.');
    return base64_encode($iv.$tag.$encrypted);
}

function mail_decrypt_password(string $value): string {
    $data = base64_decode($value, true);
    if ($data === false || strlen($data) < 29) throw new RuntimeException('La configuracion privada SMTP es invalida.');
    $password = openssl_decrypt(substr($data, 28), 'aes-256-gcm', mail_secret_key(), OPENSSL_RAW_DATA, substr($data, 0, 12), substr($data, 12, 16));
    if ($password === false) throw new RuntimeException('No se pudo abrir la contrasena SMTP. Revisa la clave privada del servidor.');
    return $password;
}

function mail_effective_config(Database $db, array $defaults): array {
    $stored = $db->one("SELECT setting_value FROM settings WHERE setting_key='mail.smtp'");
    if (!$stored) return $defaults;
    $saved = json_decode($stored['setting_value'], true, 512, JSON_THROW_ON_ERROR);
    foreach (['smtp_host','smtp_port','smtp_username','smtp_encryption','from_address','from_name','public_base_url'] as $field) {
        if (array_key_exists($field, $saved)) $defaults[$field] = $saved[$field];
    }
    if (!empty($saved['password_encrypted'])) $defaults['smtp_password'] = mail_decrypt_password($saved['password_encrypted']);
    return $defaults;
}

function mail_safe_config(array $config): array {
    unset($config['password_encrypted']);
    $config['has_password'] = !empty($config['smtp_password']);
    unset($config['smtp_password']);
    return $config;
}

function mail_settings_save(Database $db, array $defaults): void {
    $data = request_json();
    $current = mail_effective_config($db, $defaults);
    foreach (['smtp_host','smtp_username','smtp_encryption','from_address','from_name','public_base_url'] as $field) {
        if (!is_string($data[$field] ?? null)) { Response::error('Completa la configuracion SMTP.',422); return; }
        $current[$field] = trim($data[$field]);
    }
    $current['smtp_port'] = filter_var($data['smtp_port'] ?? null, FILTER_VALIDATE_INT);
    $host = $current['smtp_host'];
    if (!preg_match('/^[a-z0-9.-]+$/iD',$host) || $current['smtp_port'] < 1 || $current['smtp_port'] > 65535
        || !in_array($current['smtp_encryption'],['ssl','starttls'],true) || !$current['smtp_username']
        || !filter_var($current['from_address'],FILTER_VALIDATE_EMAIL) || !$current['from_name']
        || !filter_var($current['public_base_url'],FILTER_VALIDATE_URL)
        || !in_array(parse_url($current['public_base_url'],PHP_URL_SCHEME),['https','http'],true)) {
        Response::error('Verifica el servidor, puerto, remitente y URL publica.',422); return;
    }
    foreach ($current as $key=>$value) {
        if (is_string($value) && ($key !== 'smtp_password') && (strlen($value)>500 || preg_match('/[\r\n]/',$value))) {
            Response::error('La configuracion contiene valores invalidos.',422); return;
        }
    }
    $password = $data['password'] ?? '';
    if (!is_string($password) || strlen($password)>1000) { Response::error('Contrasena invalida.',422); return; }
    if ($password !== '') $current['smtp_password'] = $password;
    if (empty($current['smtp_password'])) { Response::error('Configura la contrasena SMTP.',422); return; }
    $saved = mail_safe_config($current);
    unset($saved['has_password']);
    $saved['password_encrypted'] = mail_encrypt_password($current['smtp_password']);
    $db->execute("INSERT INTO settings (setting_key,setting_value) VALUES ('mail.smtp',?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)",[json_encode($saved,JSON_THROW_ON_ERROR)]);
    Response::json(mail_safe_config($current));
}

function mail_error_text(Throwable $error, array $config): string {
    $text = $error->getMessage();
    if (!empty($config['smtp_password'])) $text = str_replace($config['smtp_password'],'[oculto]',$text);
    return substr($text,0,1000);
}

function mail_center_route(string $method,string $path,Database $db,array $defaults,array $user): bool {
    if (!str_starts_with($path,'/api/mail/')) return false;
    require_role($user,[ROLE_ADMIN]);
    header('Cache-Control: no-store');
    $db->execute("UPDATE mail_logs SET status='fallido',error_message='El proceso se interrumpio antes de confirmar el envio. Revisa PHP y SMTP antes de reintentar.',finished_at=NOW() WHERE status='enviando' AND created_at<DATE_SUB(NOW(),INTERVAL 5 MINUTE)");
    if ($path==='/api/mail/settings' && $method==='GET') { Response::json(mail_safe_config(mail_effective_config($db,$defaults))); return true; }
    if ($path==='/api/mail/settings' && $method==='PATCH') { mail_settings_save($db,$defaults); return true; }
    if ($path==='/api/mail/events' && $method==='GET') { Response::json($db->all('SELECT id,name AS nombre FROM events ORDER BY starts_on DESC')); return true; }
    if ($path==='/api/mail/logs' && $method==='GET') {
        Response::json($db->all('SELECT id,recipient AS destinatario,status AS estado,error_message AS error,created_at AS creado,finished_at AS terminado FROM mail_logs ORDER BY id DESC LIMIT 100'));return true;
    }
    if ($path==='/api/mail/messages' && $method==='GET') {
        $where=['g.pass_code IS NOT NULL',"COALESCE(g.email,'')<>''"];$params=[];
        if (!empty($_GET['evento'])) { $where[]='g.event_id=?';$params[]=(string)$_GET['evento']; }
        $search=trim((string)($_GET['q']??''));
        if ($search!=='') { $where[]='(g.name LIKE ? OR g.email LIKE ?)';$params[]='%'.$search.'%';$params[]='%'.$search.'%'; }
        $status=(string)($_GET['estado']??'todos');
        if ($status==='pendiente') $where[]='g.invitation_sent_at IS NULL';
        elseif ($status==='enviado') $where[]='g.invitation_sent_at IS NOT NULL';
        $from=' FROM guests g JOIN events e ON e.id=g.event_id WHERE '.implode(' AND ',$where);
        $total=(int)$db->one('SELECT COUNT(*) AS total'.$from,$params)['total'];
        $page=max(1,(int)($_GET['pagina']??1));$offset=($page-1)*50;
        $rows=$db->all('SELECT g.id,g.name AS nombre,g.email AS correo,e.name AS evento,g.invitation_sent_at AS enviado,g.created_at AS creado,
            (SELECT COUNT(*) FROM mail_logs m WHERE m.guest_id=g.id) AS intentos,
            (SELECT m.error_message FROM mail_logs m WHERE m.guest_id=g.id ORDER BY m.id DESC LIMIT 1) AS ultimoError'.$from.' ORDER BY g.created_at DESC,g.id LIMIT 50 OFFSET '.$offset,$params);
        Response::json(['items'=>$rows,'total'=>$total,'pagina'=>$page]);return true;
    }
    if (preg_match('#^/api/mail/messages/([^/]+)/(logs|retry)$#',$path,$match)) {
        $guest=$db->one('SELECT id,event_id FROM guests WHERE id=?',[$match[1]]);
        if (!$guest) { Response::error('Inscripcion no encontrada.',404);return true; }
        if ($method==='GET' && $match[2]==='logs') {
            Response::json($db->all('SELECT id,recipient AS destinatario,status AS estado,error_message AS error,created_at AS creado,finished_at AS terminado FROM mail_logs WHERE guest_id=? ORDER BY id DESC LIMIT 100',[$guest['id']]));return true;
        }
        if ($method==='POST' && $match[2]==='retry') {
            $event=$db->one('SELECT * FROM events WHERE id=?',[$guest['event_id']]);
            $options=json_decode($event['public_registration']??'null',true)??[];
            $data=request_json();
            $status=send_registration_confirmation($db,$defaults,$event,$options,$guest['id'],($data['reenviar']??false)===true);
            Response::json(['correoConfirmacion'=>$status]);return true;
        }
    }
    if ($method==='POST' && $path==='/api/mail/test') {
        $data=request_json();$recipient=trim((string)($data['correo']??''));
        if (!filter_var($recipient,FILTER_VALIDATE_EMAIL)) { Response::error('Introduce un correo valido.',422);return true; }
        $config=mail_effective_config($db,$defaults);
        $db->execute("INSERT INTO mail_logs (recipient,status) VALUES (?,'enviando')",[$recipient]);$id=$db->pdo()->lastInsertId();
        try {
            send_office365_mail($config,$recipient,'Prueba SMTP','text/plain; charset=UTF-8','Prueba del centro de correo de Eventos ASDE.');
            $db->execute("UPDATE mail_logs SET status='aceptado',finished_at=NOW() WHERE id=?",[$id]);
            Response::json(['ok'=>true]);
        } catch (Throwable $error) {
            $message=mail_error_text($error,$config);
            $db->execute("UPDATE mail_logs SET status='fallido',error_message=?,finished_at=NOW() WHERE id=?",[$message,$id]);
            Response::error($message,502);
        }
        return true;
    }
    Response::error('Ruta de correo no encontrada.',404);return true;
}
