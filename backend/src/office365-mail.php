<?php
declare(strict_types=1);

function send_office365_mail(array $config, string $recipient, string $subject, string $contentType, string $body): void {
    if (!filter_var($recipient, FILTER_VALIDATE_EMAIL)) {
        throw new InvalidArgumentException('Dirección de destino inválida.');
    }
    if (!filter_var($config['from_address'], FILTER_VALIDATE_EMAIL)) {
        throw new RuntimeException("Configura MAIL_FROM_ADDRESS con la direccion de envio.");
    }
    if ($config['smtp_password'] === '') {
        throw new RuntimeException("Configura MAIL_SMTP_PASSWORD en el entorno privado.");
    }
    if (!extension_loaded('curl') || !in_array('smtp', curl_version()['protocols'], true)) {
        throw new RuntimeException("Habilita la extensión cURL de PHP con soporte SMTP.");
    }

    $from = $config['from_address'];
    $fromName = '=?UTF-8?B?' . base64_encode($config['from_name']) . '?=';
    $message = implode("\r\n", [
        'Date: ' . gmdate(DATE_RFC2822),
        "From: {$fromName} <{$from}>",
        "To: <{$recipient}>",
        "Subject: {$subject}",
        'MIME-Version: 1.0',
        "Content-Type: {$contentType}",
        '',
        $body,
        '',
    ]);

    $host = $config['smtp_host'] ?? 'smtp.office365.com';
    $port = (int) ($config['smtp_port'] ?? 587);
    $username = $config['smtp_username'] ?? $from;
    $encryption = strtolower($config['smtp_encryption'] ?? 'starttls');
    if (!is_string($host) || !preg_match('/^[a-z0-9.-]+$/iD', $host)
        || $port < 1 || $port > 65535 || !is_string($username) || trim($username) === ''
        || !in_array($encryption, ['starttls', 'ssl'], true)) {
        throw new RuntimeException('Revisa MAIL_SMTP_HOST, MAIL_SMTP_PORT, MAIL_SMTP_USERNAME y MAIL_SMTP_ENCRYPTION.');
    }
    $smtp = curl_init(($encryption === 'ssl' ? 'smtps' : 'smtp') . "://{$host}:{$port}");
    $offset = 0;
    $options = [
        CURLOPT_USE_SSL => CURLUSESSL_ALL,
        CURLOPT_USERNAME => $username,
        CURLOPT_PASSWORD => $config['smtp_password'],
        CURLOPT_MAIL_FROM => "<{$from}>",
        CURLOPT_MAIL_RCPT => ["<{$recipient}>"],
        CURLOPT_UPLOAD => true,
        CURLOPT_INFILESIZE => strlen($message),
        CURLOPT_READFUNCTION => static function ($handle, $stream, int $length) use ($message, &$offset): string {
            $chunk = substr($message, $offset, $length);
            $offset += strlen($chunk);
            return $chunk;
        },
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 30,
    ];
    if (PHP_OS_FAMILY === 'Windows' && defined('CURLSSLOPT_NATIVE_CA')) {
        $options[CURLOPT_SSL_OPTIONS] = CURLSSLOPT_NATIVE_CA;
    }
    if (!curl_setopt_array($smtp, $options)) {
        throw new RuntimeException("No se pudo configurar el cliente SMTP de PHP.");
    }
    $accepted = curl_exec($smtp);
    if ($accepted === false) {
        throw new RuntimeException('El servidor SMTP no acepto el envio (cURL ' . curl_errno($smtp)
            . ', SMTP ' . curl_getinfo($smtp, CURLINFO_RESPONSE_CODE) . '): ' . curl_error($smtp));
    }
}
