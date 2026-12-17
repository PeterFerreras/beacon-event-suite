<?php
declare(strict_types=1);
require (is_file(__DIR__.'/../src/event-access.php') ? __DIR__.'/../src/event-access.php' : __DIR__.'/event-access.php');
$zone = new DateTimeZone('America/Santo_Domingo');
$event = ['status'=>'activo','starts_on'=>'2030-01-02','ends_on'=>'2030-01-03'];
$sessions = [['id'=>'s1','session_date'=>'2030-01-02','starts_at'=>'18:00:00','ends_at'=>'21:00:00']];
foreach (['17:59:59'=>'fuera_de_horario','18:00:00'=>null,'20:59:59'=>null,'21:00:00'=>'fuera_de_horario'] as $time=>$expected) {
    $result = event_access_window($event,$sessions,new DateTimeImmutable('2030-01-02 '.$time,$zone));
    if (($result['codigo'] ?? null) !== $expected) throw new RuntimeException('Invalid time boundary');
}
if ((event_access_window($event,$sessions,new DateTimeImmutable('2030-01-03 19:00:00',$zone))['codigo'] ?? '') !== 'dia_incorrecto') throw new RuntimeException('Missing session day');
if ((event_access_window($event,[],new DateTimeImmutable('2030-01-04 19:00:00',$zone))['codigo'] ?? '') !== 'dia_incorrecto') throw new RuntimeException('Invalid event date');
if (isset(event_access_window($event,[],new DateTimeImmutable('2030-01-03 19:00:00',$zone))['codigo'])) throw new RuntimeException('Event without sessions');
$event['status']='borrador';
if ((event_access_window($event,[],new DateTimeImmutable('2030-01-02 19:00:00',$zone))['codigo'] ?? '') !== 'evento_cerrado') throw new RuntimeException('Draft admitted');
if (event_access_document('001-1234567-8') !== '00112345678' || event_access_document(112345678) !== null || event_access_document('x00112345678') !== null) throw new RuntimeException('Invalid document handling');

// Contract tests with a transactional test double: no live credentials or writes.
class TestTransaction {
    public bool $active=false;
    public bool $committed=false;
    public bool $rolledBack=false;
    function beginTransaction(): void { $this->active=true; }
    function inTransaction(): bool { return $this->active; }
    function commit(): void { $this->active=false; $this->committed=true; }
    function rollBack(): void { $this->active=false; $this->rolledBack=true; }
}
class Database {
    public TestTransaction $transaction;
    public array $writes=[];
    public array $guests=[['id'=>'g1','name'=>'Test Guest','confirmation'=>'aceptado','arrival_at'=>null]];
    public bool $previous=false;
    public bool $failAudit=false;
    function __construct() { $this->transaction=new TestTransaction(); }
    function pdo(): TestTransaction { return $this->transaction; }
    function one(string $sql,array $params=[]): ?array {
        if (str_contains($sql,'FROM events')) return ['id'=>'ev1','status'=>'activo','starts_on'=>'2030-01-02','ends_on'=>'2030-01-02','requires_confirmation'=>1];
        if (str_contains($sql,'FROM attendance_logs')) return $this->previous ? ['id'=>'att1'] : null;
        return null;
    }
    function all(string $sql,array $params=[]): array {
        return str_contains($sql,'FROM guests') ? $this->guests : [];
    }
    function execute(string $sql,array $params=[]): int {
        if ($this->failAudit && str_contains($sql,'INSERT INTO attendance_logs')) throw new RuntimeException('Test audit failure');
        $this->writes[]=[$sql,$params]; return 1;
    }
}
class Response {
    public static int $status=0;
    public static array $body=[];
    static function error(string $message,int $status,array $extra=[]): void { self::$status=$status; self::$body=$extra+['error'=>$message]; }
    static function json(array $body,int $status=200): void { self::$status=$status; self::$body=$body; }
}
function request_json(): array { return $GLOBALS['input']; }
function require_permission(array $user,string $permission): void { if (empty($user['allowed'])) throw new RuntimeException('Permission denied'); }
function require_event_access(array $user,string $id): void { if (empty($user['event_access'])) throw new RuntimeException('Event denied'); }
function event_time(): DateTimeImmutable { return new DateTimeImmutable('2030-01-02 19:00:00',new DateTimeZone('America/Santo_Domingo')); }
function party_event_reserved(Database $db, string $id): bool { return false; }
function new_id(string $prefix): string { return $prefix.'test'; }
$user=['id'=>'u1','allowed'=>true,'event_access'=>true];
$GLOBALS['input']=['cedula'=>'001-1234567-8','puesto'=>'Puerta A'];
$db=new Database();
event_access_route($db,$user,'POST','/api/event-access/ev1/admitir');
if (Response::$status!==200 || Response::$body['codigo']!=='entrada_autorizada' || !$db->transaction->committed || count($db->writes)!==3) throw new RuntimeException('Admission must commit audit and attendance');
if ($db->writes[0][1][1]!=='00112345678' || $db->writes[0][1][4]!=='u1') throw new RuntimeException('Lost leading zeros or operator audit');
foreach (['missing','duplicate','unconfirmed','previous'] as $case) {
    $db=new Database();
    if ($case==='missing') $db->guests=[];
    if ($case==='duplicate') $db->guests[]=$db->guests[0];
    if ($case==='unconfirmed') $db->guests[0]['confirmation']='pendiente';
    if ($case==='previous') $db->previous=true;
    event_access_route($db,$user,'POST','/api/event-access/ev1/admitir');
    if (Response::$status===200 || $db->writes || !$db->transaction->rolledBack) throw new RuntimeException('Rejection wrote admission: '.$case);
}
$db=new Database(); $db->failAudit=true;
try { event_access_route($db,$user,'POST','/api/event-access/ev1/admitir'); throw new LogicException('Expected failure'); }
catch (RuntimeException $error) { if (!$db->transaction->rolledBack || $db->transaction->committed) throw new RuntimeException('Failed audit did not roll back'); }
foreach (['allowed','event_access'] as $permission) {
    $denied=$user; $denied[$permission]=false; $db=new Database();
    try { event_access_route($db,$denied,'POST','/api/event-access/ev1/admitir'); throw new LogicException('Expected permission rejection'); }
    catch (RuntimeException $error) { if ($db->writes || $db->transaction->active) throw new RuntimeException('Unauthorized transaction'); }
}
echo "Dates, hours, status, documents, admission, membership, duplicates, permissions and rollback contracts passed.\n";
