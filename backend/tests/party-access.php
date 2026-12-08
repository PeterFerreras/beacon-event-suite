<?php
declare(strict_types=1);
require __DIR__.'/../src/party-access.php';

$zone = new DateTimeZone('America/Santo_Domingo');
$session = [
    'session_date'=>'2030-01-02', 'starts_on'=>'2030-01-01', 'ends_on'=>'2030-01-03',
    'starts_at'=>'18:00:00', 'ends_at'=>'21:00:00',
];
$cases = [
    '2030-01-02 17:59:59'=>false, '2030-01-02 18:00:00'=>true,
    '2030-01-02 20:59:59'=>true, '2030-01-02 21:00:00'=>false,
    '2030-01-03 19:00:00'=>false,
];
foreach ($cases as $date => $expected) {
    if (party_in_window($session, new DateTimeImmutable($date,$zone)) !== $expected) {
        throw new RuntimeException('Horario de admisión incorrecto para '.$date);
    }
}
if (party_document('001-1234567-8') !== '00112345678' ||
    party_document(112345678) !== null || party_document('d00112345678') !== null) {
    throw new RuntimeException('Normalización incorrecta de la cédula.');
}
echo "Control de fechas, horario y cédula verificado.\n";
