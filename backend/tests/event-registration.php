<?php
declare(strict_types=1);

require __DIR__.'/../src/event-registration.php';
require __DIR__.'/../src/event-attendance.php';

function expect_same(mixed $expected, mixed $actual, string $message): void {
    if ($expected !== $actual) throw new RuntimeException($message);
}

$options = registration_options([
    'habilitado'=>true,
    'etiqueta'=>' Iglesia ',
    'ubicaciones'=>['Santo Domingo'=>[' Faro ', 'Faro']],
]);
expect_same('Iglesia', $options['etiqueta'], 'The institution label must be trimmed.');
expect_same(['Santo Domingo'=>['Faro']], $options['ubicaciones'], 'Legacy configured locations must remain compatible.');
expect_same(['Pastor Principal','Pastor','Líder'], $options['cargos'], 'The public roles must be restricted.');
expect_same(null, registration_options(['ubicaciones'=>['Santo Domingo'=>[]]]), 'Malformed legacy location catalogs must still be rejected.');

$freeLocationOptions = registration_options([
    'habilitado'=>true,
    'etiqueta'=>'Iglesia',
    'ubicaciones'=>[],
]);
expect_same('{}', json_encode($freeLocationOptions['ubicaciones'] ?? null), 'Free-text locations must serialize as an empty JSON object.');

$legacy = ['arrival_at'=>'2026-11-06 09:00:00','departure_at'=>'2026-11-06 15:00:00','legacy_entry'=>1,'legacy_exit'=>1];
expect_same($legacy, attendance_for_day($legacy, '2026-11-06', []), 'Timestamp-only attendance must survive.');
$nextDay = attendance_for_day($legacy, '2026-11-07', []);
expect_same(null, $nextDay['arrival_at'], 'Attendance must start fresh on the next day.');
expect_same(null, $nextDay['departure_at'], 'A departure from another day must not carry over.');
$overnight = array_replace($legacy, ['departure_at'=>'2026-11-07 00:15:00']);
expect_same($overnight, attendance_for_day($overnight, '2026-11-06', []), 'A legacy overnight checkout must follow its entry.');
$overnightLogs = [['action'=>'salida','happened_at'=>$overnight['departure_at']]];
expect_same(null, attendance_for_day($overnight, '2026-11-07', $overnightLogs)['departure_at'], 'A legacy checkout alone must not create next-day attendance.');
$overnightLogs[] = ['action'=>'entrada','happened_at'=>'2026-11-07 09:00:00'];
expect_same(null, attendance_for_day($overnight, '2026-11-07', $overnightLogs)['departure_at'], 'A prior overnight checkout must not close the next entry.');
expect_same('2026-11-06', default_attendance_day(['starts_on'=>'2026-11-06','ends_on'=>'2026-11-07'], '2026-11-08'), 'A walk-in without a date must belong to a day in the event.');

$backfilled = ['arrival_at'=>'2026-11-08 10:00:00','departure_at'=>null,'legacy_entry'=>0,'legacy_exit'=>1];
expect_same(null, attendance_for_day($backfilled, '2026-11-08', [])['arrival_at'], 'A backfilled entry must not also appear on the day it was saved.');
$state = attendance_for_day($backfilled, '2026-11-07', [
    ['action'=>'entrada','happened_at'=>'2026-11-08 10:00:00'],
    ['action'=>'salida','happened_at'=>'2026-11-08 11:00:00'],
]);
expect_same('2026-11-08 10:00:00', $state['arrival_at'], 'An explicit attendance log must be visible on its selected date.');
expect_same('2026-11-08 11:00:00', $state['departure_at'], 'An explicit checkout must be visible on its selected date.');

echo "Validación de inscripción y asistencia por día correcta.\n";
