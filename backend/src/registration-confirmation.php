<?php
declare(strict_types=1);

require_once __DIR__ . '/office365-mail.php';
require_once __DIR__ . '/registration-pass-image.php';
require_once __DIR__ . '/mail-center.php';

function confirmation_text_color(string $background): string {
    [$red, $green, $blue] = array_map(static function (string $hex): float {
        $value = hexdec($hex) / 255;
        return $value <= 0.04045 ? $value / 12.92 : (($value + 0.055) / 1.055) ** 2.4;
    }, str_split(substr($background, 1), 2));
    return 0.2126 * $red + 0.7152 * $green + 0.0722 * $blue > 0.179 ? '#000000' : '#ffffff';
}

function registration_confirmation_message(array $event, array $options, array $guest, string $baseUrl, string $passImage): array {
    $escape = static fn (string $value): string => htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $colors = ['fondo'=>'#071f5b', 'encabezado'=>'#eef6ff', 'principal'=>'#0b5fac', 'afiche'=>'#e6e6e6', 'datos'=>'#ffffff'];
    foreach ($colors as $key => $default) {
        $color = $options['colores'][$key] ?? $default;
        if (is_string($color) && preg_match('/^#[a-f0-9]{6}$/iD', $color)) $colors[$key] = $color;
    }
    $logos = '';
    if ($options['mostrarLogosInstitucionales'] ?? true) {
        $logos = '<img width="64" src="' . $escape($baseUrl . '/logo-asde.png') . '" alt="Alcaldía de Santo Domingo Este" style="margin:0 12px 12px 0">'
            . '<img width="64" src="' . $escape($baseUrl . '/logo-cf.png') . '" alt="Costa del Faro" style="margin:0 0 12px">';
    }

    $poster = '';
    $inlineImage = null;
    $images = $options['imagenes'] ?? (($event['id'] ?? null) === 'ev_abeac8ca6f92a44d' ? ['/ciami-2026.png'] : []);
    if ($images) {
        $image = $images[array_rand($images)];
        $src = $baseUrl . '/ciami-2026.png';
        if (str_starts_with($image, 'data:image/jpeg;base64,')) {
            $inlineImage = base64_decode(substr($image, strlen('data:image/jpeg;base64,')), true);
            $src = 'cid:afiche@confirmacion';
        }
        $poster = '<tr><td align="center" style="padding:16px;background:' . $colors['afiche'] . '">'
            . '<img src="' . $escape($src) . '" alt="Imagen del evento" style="display:block;max-width:100%;max-height:320px;height:auto"></td></tr>';
    }

    $eventName = $escape($event['name']);
    $guestName = $escape($guest['name']);
    $venue = $escape($event['location']);
    $dates = $escape($event['starts_on'] === $event['ends_on']
        ? $event['starts_on'] : $event['starts_on'] . ' – ' . $event['ends_on']);
    $time = empty($event['confirmation_time']) ? '' : '<strong>Hora</strong> · ' . $escape($event['confirmation_time']) . '<br>';
    $headerText = confirmation_text_color($colors['encabezado']);
    $bodyText = confirmation_text_color($colors['datos']);
    $html = <<<HTML
<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:{$colors['fondo']};font:16px/1.5 Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:{$colors['fondo']}"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;border-top:5px solid {$colors['principal']}">
<tr><td style="padding:24px;background:{$colors['encabezado']};color:{$headerText}">
{$logos}<p style="margin:0;font-size:14px">Asistencia confirmada</p>
<h1 style="margin:4px 0 0;font-size:25px;line-height:1.2">{$eventName}</h1>
</td></tr>{$poster}
<tr><td style="padding:24px;background:{$colors['datos']};color:{$bodyText}">
<p style="margin-top:0">Hola, {$guestName}:</p>
<p>Te confirmamos que tu asistencia a <strong>{$eventName}</strong> está registrada.</p>
<p style="padding-left:12px;border-left:3px solid {$colors['principal']}">
<strong>Fecha</strong> · {$dates}<br>{$time}<strong>Lugar</strong> · {$venue}</p>
<p>Adjuntamos tu <strong>pase de acceso</strong> con el código QR. Preséntalo al llegar para registrar tu ingreso.</p>
<p>¡Nos vemos en el evento!</p><p><strong>Equipo organizador</strong></p>
<p style="margin-bottom:0;font-size:13px"><em>Por favor, no responder a este correo.</em></p>
</td></tr></table></td></tr></table></body></html>
HTML;

    $encode = static fn (string $data): string => chunk_split(base64_encode($data), 76, "\r\n");
    $boundary = bin2hex(random_bytes(16));
    $related = bin2hex(random_bytes(16));
    $body = "--{$boundary}\r\nContent-Type: multipart/related; boundary=\"{$related}\"\r\n\r\n"
        . "--{$related}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . $encode($html);
    if (is_string($inlineImage)) {
        $body .= "--{$related}\r\nContent-Type: image/jpeg\r\nContent-ID: <afiche@confirmacion>\r\n"
            . "Content-Disposition: inline\r\nContent-Transfer-Encoding: base64\r\n\r\n" . $encode($inlineImage);
    }
    $body .= "--{$related}--\r\n\r\n--{$boundary}\r\nContent-Type: image/png; name=\"pase.png\"\r\n"
        . "Content-Disposition: attachment; filename=\"pase.png\"\r\nContent-Transfer-Encoding: base64\r\n\r\n"
        . $encode($passImage) . "--{$boundary}--\r\n";

    $subject = 'Tu asistencia a ' . $event['name'] . ' está confirmada';
    return [
        'subject' => implode("\r\n ", array_map(
            static fn (string $chunk): string => '=?UTF-8?B?' . base64_encode($chunk) . '?=',
            preg_split('/(?<=\G.{18})/us', $subject, -1, PREG_SPLIT_NO_EMPTY) ?: [$subject],
        )),
        'contentType' => "multipart/mixed; boundary=\"{$boundary}\"",
        'body' => $body,
    ];
}

function retry_pass_email(Database $db, string $code, array $config): void {
    header('Cache-Control: no-store');
    $guest = $db->one('SELECT id,event_id FROM guests WHERE pass_code=?', [$code]);
    if (!$guest) { Response::error('Pase no encontrado.', 404); return; }
    $event = $db->one('SELECT * FROM events WHERE id=?', [$guest['event_id']]);
    if (!$event) { Response::error('Evento no encontrado.', 404); return; }
    $options = json_decode($event['public_registration'] ?? 'null', true) ?? [];
    Response::json(['correoConfirmacion'=>send_registration_confirmation($db, $config, $event, $options, $guest['id'])]);
}

function send_registration_confirmation(Database $db, array $config, array $event, array $options, string $guestId, bool $force = false): string {
    $lock = 'registration-mail:' . $guestId;
    $locked = false;
    $logId = null;
    try {
        $locked = (int) ($db->one('SELECT GET_LOCK(?, 0) AS acquired', [$lock])['acquired'] ?? 0) === 1;
        if (!$locked) return 'pendiente';
        $guest = $db->one('SELECT name,position,institution,email,pass_code,invitation_sent_at FROM guests WHERE id=?', [$guestId]);
        if (empty($guest['email'])) return 'sin_correo';
        if ($guest['invitation_sent_at'] && !$force) return 'enviado';
        $db->execute("INSERT INTO mail_logs (guest_id,recipient,status) VALUES (?,?,'enviando')",[$guestId,$guest['email']]);
        $logId = $db->pdo()->lastInsertId();
        $config = mail_effective_config($db,$config);

        $baseUrl = rtrim($config['public_base_url'], '/');
        if (!filter_var($baseUrl, FILTER_VALIDATE_URL)
            || !in_array(parse_url($baseUrl, PHP_URL_SCHEME), ['http', 'https'], true)
            || parse_url($baseUrl, PHP_URL_QUERY) !== null || parse_url($baseUrl, PHP_URL_FRAGMENT) !== null) {
            throw new RuntimeException('Configura MAIL_PUBLIC_BASE_URL.');
        }
        $autoload = __DIR__ . '/../vendor/autoload.php';
        if (!is_file($autoload) || !function_exists('imagettftext')) {
            throw new RuntimeException('Falta instalar Composer o habilitar GD con FreeType para generar el pase.');
        }
        require_once $autoload;
        $passUrl = $baseUrl . '/pase/' . $guest['pass_code'];
        $passImage = registration_pass_image($event, $guest, $passUrl, $options['mostrarLogosInstitucionales'] ?? true);
        $sessions = $db->all('SELECT starts_at FROM event_sessions WHERE event_id=? LIMIT 2', [$event['id']]);
        if (count($sessions) === 1) $event['confirmation_time'] = substr($sessions[0]['starts_at'], 0, 5);
        $message = registration_confirmation_message($event, $options, $guest, $baseUrl, $passImage);
        send_office365_mail($config, $guest['email'], $message['subject'], $message['contentType'], $message['body']);
        $db->execute('UPDATE guests SET invitation_sent_at=NOW() WHERE id=?', [$guestId]);
        $db->execute("UPDATE mail_logs SET status='aceptado',finished_at=NOW() WHERE id=?",[$logId]);
        return 'enviado';
    } catch (Throwable $error) {
        $message = mail_error_text($error,$config);
        if ($logId !== null) {
            try { $db->execute("UPDATE mail_logs SET status='fallido',error_message=?,finished_at=NOW() WHERE id=?",[$message,$logId]); }
            catch (Throwable) { error_log('No se pudo registrar el fallo del correo.'); }
        }
        error_log('Correo de inscripcion: ' . $message);
        return 'pendiente';
    } finally {
        if ($locked) {
            try {
                $db->one('SELECT RELEASE_LOCK(?)', [$lock]);
            } catch (Throwable) {
                error_log('No se pudo liberar el bloqueo del correo de inscripción.');
            }
        }
    }
}
