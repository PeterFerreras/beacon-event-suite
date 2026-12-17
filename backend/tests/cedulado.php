<?php
declare(strict_types=1);
require __DIR__.'/../src/event-access.php';
require __DIR__.'/../src/cedulado.php';

function expect(bool $condition, string $message): void {
    if (!$condition) throw new RuntimeException($message);
}
$event = ['status'=>'activo','starts_on'=>'2030-04-02','ends_on'=>'2030-04-03'];
$zone = new DateTimeZone('America/Santo_Domingo');
$at = fn(string $time) => (new DateTimeImmutable($time,$zone))->getTimestamp();
$sessions = [
    ['session_date'=>'2030-04-02','starts_at'=>'15:00:00','ends_at'=>'18:00:00'],
    ['session_date'=>'2030-04-03','starts_at'=>'17:00:00','ends_at'=>'19:00:00'],
    ['session_date'=>'2030-04-04','starts_at'=>'17:00:00','ends_at'=>'19:00:00'],
];
$windows = cedulado_windows($event,$sessions);
expect($windows === [[$at('2030-04-02 15:00'),$at('2030-04-02 18:00')],[$at('2030-04-03 17:00'),$at('2030-04-03 19:00')]],'Session boundaries and event range');
expect(cedulado_expiry($event,$windows,PHP_INT_MAX) === $at('2030-04-03 19:00'),'Expires at final session end');
expect(cedulado_expiry($event,$windows,$at('2030-04-03 18:00')) === $at('2030-04-03 18:00'),'Shorter requested authorization');
expect(cedulado_windows($event,[]) === [[$at('2030-04-02 00:00'),$at('2030-04-04 00:00')]],'Event without sessions');
expect(cedulado_expiry(['status'=>'finalizado']+$event,$windows,PHP_INT_MAX) === 0,'Finalized event');
expect(cedulado_code('ABCDEF0123456789abcd') === hash('sha256','ABCDEF0123456789ABCD'),'Only hashed enrollment codes');
expect(cedulado_code('ABCDEF') === null && cedulado_code([]) === null,'Invalid enrollment codes');
expect(cedulado_token(str_repeat('a',64)) === hash('sha256',str_repeat('a',64)) && cedulado_token(str_repeat('a',63)) === null,'Token format');
$attempt = ['id'=>'13345678-0000-4000-8000-000000000000','document'=>'000-0000000-1','time'=>10];
expect(cedulado_attempt($attempt) && !cedulado_attempt(['time'=>'10']+$attempt) && !cedulado_attempt(['document'=>'01']+$attempt),'Attempt format');
echo "Authorization boundaries, event status, code and token formats, and offline attempt format passed.\n";
