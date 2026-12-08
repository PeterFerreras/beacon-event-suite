<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$config = (require __DIR__ . '/../config/config.php')['mail'];
$recipient = $argv[1] ?? '';
if (!filter_var($recipient, FILTER_VALIDATE_EMAIL)) {
    fwrite(STDERR, "Indica una dirección de destino válida." . PHP_EOL);
    exit(1);
}
require __DIR__ . '/../src/office365-mail.php';

try {
    send_office365_mail(
        $config,
        $recipient,
        'Prueba de correo',
        'text/plain; charset=UTF-8',
        'Este es un mensaje de prueba del sistema de eventos.',
    );
} catch (RuntimeException $error) {
    fwrite(STDERR, $error->getMessage() . PHP_EOL);
    exit(1);
}

echo "Office 365 aceptó el mensaje de prueba. Revisa la bandeja de destino." . PHP_EOL;

