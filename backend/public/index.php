<?php
declare(strict_types=1);

require __DIR__ . '/../src/Response.php';
require __DIR__ . '/../src/helpers.php';
$config = require __DIR__ . '/../config/config.php';
$method = $_SERVER['REQUEST_METHOD'];
$path = rtrim(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/', '/') ?: '/';

header('Access-Control-Allow-Origin: ' . $config['cors_origin']);
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
if ($method === 'OPTIONS') { http_response_code(204); exit; }
if ($method === 'GET' && $path === '/api/health') { Response::json(['ok'=>true,'driver'=>'mysql','mysqlConfigured'=>(bool)($config['database']['configured']??false),'time'=>now_sql()]); exit; }

require __DIR__ . '/../src/Database.php';
require __DIR__ . '/../src/Transformers.php';
require __DIR__ . '/../src/padron.php';
require __DIR__ . '/../src/auth.php';
require __DIR__ . '/../src/mail-center.php';
require __DIR__ . '/../src/event-registration.php';
require __DIR__ . '/../src/press-registration.php';
require __DIR__ . '/../src/event-attendance.php';
require __DIR__ . '/../src/party-access.php';
require __DIR__ . '/../src/event-access.php';
require __DIR__ . '/../src/cedulado.php';
if (empty($config['database']['configured'])) {
    Response::error('Falta configurar MySQL. Crea backend/.env o backend/config/database.env con los datos de MonsterASP.', 500);
    exit;
}
try { $db = new Database($config['database']); }
catch (Throwable $e) {
    $driverCode = $e instanceof PDOException && is_array($e->errorInfo ?? null)
        ? (int)($e->errorInfo[1] ?? 0)
        : (int)$e->getCode();
    $databaseError = match ($driverCode) {
        1045 => 'MySQL rechazo el usuario o la contrasena configurados.',
        2002 => 'No se pudo alcanzar el host MySQL configurado.',
        2054 => 'El usuario MySQL requiere un metodo de autenticacion incompatible con PHP PDO_MYSQL. MonsterASP debe restablecerlo con autenticacion nativa.',
        default => 'MySQL rechazo la conexion antes de iniciar la aplicacion.',
    };
    Response::error('No se pudo conectar a MySQL', 500, [
        'databaseCode' => $driverCode ?: null,
        'databaseError' => $databaseError,
        'detail' => $config['debug'] ? $e->getMessage() : null,
    ]);
    exit;
}

try { route($method, $path, $db, $config['mail']); }
catch (Throwable $e) { Response::error('Error interno del servidor', 500, ['detail'=>$config['debug'] ? $e->getMessage() : null]); }

function route(string $method, string $path, Database $db, array $mail): void { if (padron_route($method, $path)) return;
    if (cedulado_route($db,$method,$path)) return;
    if ($method === 'GET' && $path === '/api/db-health') { $db->one('SELECT 1 ok'); Response::json(['ok'=>true,'database'=>'connected']); return; }
    if ($method === 'POST' && $path === '/api/auth/login') { login($db); return; }
    if (preg_match('#^/api/public/events/([A-Za-z0-9_-]+)/press-registration$#', $path, $m) && in_array($method, ['GET','POST'], true)) {
        public_press_registration($db, $m[1], $method === 'POST'); return;
    }
    if (preg_match('#^/api/public/events/([A-Za-z0-9_-]+)/registration$#', $path, $m) && in_array($method, ['GET','POST'], true)) {
        public_registration($db, $m[1], $method === 'POST', $mail); return;
    }
    if ($method === 'GET' && preg_match('#^/api/public/passes/([a-f0-9]{32})$#', $path, $m)) { public_pass($db, $m[1]); return; }
    if ($method === 'POST' && preg_match('#^/api/public/passes/([a-f0-9]{32})/email$#', $path, $m)) { retry_pass_email($db, $m[1], $mail); return; }
    $user = auth_public_path($method, $path) ? null : require_auth($db);
    if (mail_center_route($method,$path,$db,$mail,$user)) return;
    if ($user && party_route($db,$user,$method,$path)) return;
    if (preg_match('#^/api/events/([^/]+)/registration$#', $path, $m) && $method === 'PATCH') {
        require_permission($user, 'events.edit');
        require_event_access($user, $m[1]);
        $options = registration_options(request_json());
        if (!$options) { Response::error('Revisa la etiqueta de institución, el logo, los colores y las imágenes del formulario.', 422); return; }
        $db->execute('UPDATE events SET public_registration=? WHERE id=?', [json_encode($options, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), $m[1]]);
        Response::json(event_by_id($db, $m[1])); return;
    }
    if (preg_match('#^/api/events/([^/]+)/passes/([a-f0-9]{32})$#', $path, $m) && $method === 'GET') {
        require_permission($user, 'attendance.manage');
        require_event_access($user, $m[1]);
        header('Cache-Control: no-store');
        $guest = $db->one(guest_select().' WHERE g.event_id=? AND g.pass_code=?', [$m[1], $m[2]]);
        if (!$guest) { Response::error('El pase no pertenece a este evento.', 404); return; }
        $day = $_GET['dia'] ?? event_today();
        if (!is_string($day) || !valid_date($day)) { Response::error('Fecha de asistencia inválida.', 422); return; }
        Response::json(guest_row(attendance_state($db, $guest, $day))); return;
    }
    if ($method === 'GET' && $path === '/api/auth/me') { me($user); return; }
    if ($method === 'POST' && $path === '/api/auth/logout') { logout($db,$user); return; }
    if ($method === 'GET' && $path === '/api/dashboard') { dashboard($db,$user); return; }
    if ($method === 'GET' && $path === '/api/events') { require_any_permission($user,['events.view','guests.view','guests.create','guests.import','attendance.manage','labels.view','reports.view']); events_list($db,$user); return; }
    if ($method === 'POST' && $path === '/api/events') { require_permission($user,'events.create'); create_event($db,$user); return; }
    if (preg_match('#^/api/events/([^/]+)$#',$path,$m) && $method==='GET') { require_any_permission($user,['events.view','guests.view','attendance.manage','labels.view']); require_event_access($user,$m[1]); $ev=event_by_id($db,$m[1]); $ev ? Response::json($ev) : Response::error('Evento no encontrado',404); return; }
    if (preg_match('#^/api/events/([^/]+)$#',$path,$m) && $method==='PATCH') { require_permission($user,'events.edit'); require_event_access($user,$m[1]); update_event($db,$m[1]); return; }
    if (preg_match('#^/api/events/([^/]+)/guests/import$#',$path,$m) && $method==='POST') { require_permission($user,'guests.import'); require_event_access($user,$m[1]); import_guests($db,$m[1],$user); return; }
    if (preg_match('#^/api/events/([^/]+)/guests$#',$path,$m)) { require_event_access($user,$m[1]); if ($method==='GET') { require_any_permission($user,['guests.view','attendance.manage','labels.view']); guests($db,$user,$m[1]); } elseif ($method==='POST') { require_permission($user,'guests.create'); create_guest($db,$m[1],false,$user); } return; }
    if (preg_match('#^/api/events/([^/]+)/walk-ins$#',$path,$m) && $method==='POST') { require_permission($user,'guests.create'); require_event_access($user,$m[1]); create_guest($db,$m[1],true,$user); return; }
    if ($method==='GET' && $path==='/api/guests') { require_any_permission($user,['guests.view','attendance.manage','labels.view']); guests($db,$user,null); return; }
    if (preg_match('#^/api/guests/([^/]+)/confirmation$#',$path,$m) && $method==='PATCH') { require_permission($user,'guests.edit'); require_guest_event_access($db,$user,$m[1]); $c=str_input(request_json(),'confirmacion'); if(!in_array($c,['aceptado','tentativo','rechazado','pendiente'],true)){Response::error('Confirmacion invalida',422);return;} $db->execute('UPDATE guests SET confirmation=? WHERE id=?',[$c,$m[1]]); Response::json(['updated'=>true]); return; }
    if (preg_match('#^/api/guests/([^/]+)/(check-in|check-out)$#',$path,$m) && $method==='POST') { require_permission($user,'attendance.manage'); require_guest_event_access($db,$user,$m[1]); check_guest($db,$m[1],$m[2]==='check-in',$user); return; }
    if (preg_match('#^/api/guests/([^/]+)$#',$path,$m) && $method==='DELETE') { require_permission($user,'guests.delete'); require_guest_event_access($db,$user,$m[1]); $db->execute('DELETE FROM guests WHERE id=?',[$m[1]]); Response::json(['deleted'=>true]); return; }
    if ($method==='GET' && $path==='/api/visitors') { require_permission($user,'visitors.view'); visitors($db); return; }
    if ($method==='POST' && $path==='/api/visitors') { require_permission($user,'visitors.register'); create_visit($db,$user); return; }
    if ($method==='GET' && $path==='/api/visitors/search') { require_permission($user,'visitors.view'); search_visitors($db); return; }
    if (preg_match('#^/api/visitors/([^/]+)/exit$#',$path,$m) && $method==='POST') { require_permission($user,'visitors.register'); close_visit($db,$m[1]); return; }
    if ($method==='GET' && $path==='/api/settings') { Response::json(settings($db)); return; }
    if ($method==='PATCH' && $path==='/api/settings') { require_permission($user,'settings.manage'); $data=request_json(); foreach(array_keys($data) as $key) { if(str_starts_with(strtolower((string)$key),'mail.')) { Response::error('Usa el centro de correo para configurar SMTP.',403);return; } } foreach($data as $k=>$v) $db->execute('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',[(string)$k,is_scalar($v)?(string)$v:json_encode($v)]); Response::json(settings($db)); return; }
    if ($method==='GET' && $path==='/api/users') { require_permission($user,'users.manage'); users_list($db); return; }
    if ($method==='POST' && $path==='/api/users') { require_permission($user,'users.manage'); users_create($db); return; }
    if (preg_match('#^/api/users/([^/]+)/permissions$#',$path,$m) && $method==='PATCH') { require_permission($user,'users.manage'); users_update_access($db,$m[1]); return; }
    if (preg_match('#^/api/users/([^/]+)$#',$path,$m) && $method==='PATCH') { require_permission($user,'users.manage'); users_update($db,$m[1]); return; }
    if (preg_match('#^/api/users/([^/]+)/reset-password$#',$path,$m) && $method==='POST') { require_permission($user,'users.manage'); users_reset_password($db,$m[1]); return; }
    if ($method==='GET' && $path==='/api/guest-types') { require_any_permission($user,['guests.view','guests.create','visitors.register']); Response::json($db->all('SELECT id,name AS nombre,color FROM guest_types ORDER BY sort_order,name')); return; }
    if ($method==='POST' && $path==='/api/guest-types') { require_permission($user,'settings.manage'); create_guest_type($db); return; }
    if (preg_match('#^/api/reports/([^/]+)$#',$path,$m) && $method==='GET') { require_permission($user,'reports.view'); report($db,$m[1],$user); return; }
    Response::error('Ruta no encontrada',404);
}
function event_sql(): string { return "SELECT e.*,(SELECT COUNT(*) FROM guests g WHERE g.event_id=e.id) guest_count,(SELECT COUNT(*) FROM guests g WHERE g.event_id=e.id AND g.confirmation='aceptado') confirmed_count,(SELECT COUNT(*) FROM guests g WHERE g.event_id=e.id AND g.arrival_at IS NOT NULL) present_count FROM events e"; }
function events_list(Database $db,array $user): void { $sql=event_sql();$p=[];if($user['role']!==ROLE_ADMIN&&empty($user['all_events'])){$sql.=' WHERE EXISTS (SELECT 1 FROM user_event_access uea WHERE uea.user_id=? AND uea.event_id=e.id)';$p[]=$user['id'];} $rows=$db->all($sql.' ORDER BY e.starts_on DESC',$p);Response::json(array_map(fn($r)=>event_row($r,sessions($db,$r['id'])),$rows)); }
function sessions(Database $db,string $eventId): array { return $db->all('SELECT * FROM event_sessions WHERE event_id=? ORDER BY session_date,starts_at',[$eventId]); }
function event_by_id(Database $db,string $id): ?array { $r=$db->one(event_sql().' WHERE e.id=?',[$id]); return $r?event_row($r,sessions($db,$id)):null; }
function create_event(Database $db,array $user): void { $d=request_json(); $name=str_input($d,'nombre'); if(!$name){Response::error('El nombre del evento es obligatorio',422);return;} $id=new_id('ev_'); $date=str_input($d,'fecha',date('Y-m-d')); $end=str_input($d,'fechaFin',$date); $startTime=str_input($d,'inicio','09:00'); $endTime=str_input($d,'fin','17:00'); $status=str_input($d,'estado'); if(!valid_date($date)||!valid_date($end)){Response::error('La fecha del evento no es valida',422);return;} if($end<$date){Response::error('La fecha final no puede ser anterior a la fecha inicial',422);return;} $status=$status?:event_status_for_dates($date,$end); if(!in_array($status,['borrador','activo','finalizado'],true)){Response::error('Estado invalido',422);return;} if(!valid_time($startTime)||!valid_time($endTime)){Response::error('El horario del evento no es valido',422);return;} if($date===$end&&$endTime<=$startTime){Response::error('La hora final debe ser mayor que la hora inicial',422);return;} if($db->one('SELECT id FROM events WHERE LOWER(name)=LOWER(?) AND starts_on=?',[$name,$date])){Response::error('Ya existe un evento con ese nombre en esa fecha',409);return;} $db->pdo()->beginTransaction(); $db->execute('INSERT INTO events (id,name,description,starts_on,ends_on,location,status,requires_confirmation) VALUES (?,?,?,?,?,?,?,?)',[$id,$name,str_input($d,'descripcion',''),$date,$end,str_input($d,'lugar','Sin ubicacion'),$status,bool_input($d,'requiereConfirmacion',true)?1:0]); $db->execute('INSERT INTO event_sessions (id,event_id,name,session_date,starts_at,ends_at) VALUES (?,?,?,?,?,?)',[new_id('ses_'),$id,'Horario principal',$date,$startTime,$endTime]); if($user['role']!==ROLE_ADMIN&&empty($user['all_events']))$db->execute('INSERT INTO user_event_access (user_id,event_id) VALUES (?,?)',[$user['id'],$id]); $db->pdo()->commit(); Response::json(event_by_id($db,$id),201); }
function update_event(Database $db,string $id): void { $d=request_json(); $sets=[]; $p=[]; $map=['nombre'=>'name','descripcion'=>'description','fechaInicio'=>'starts_on','fechaFin'=>'ends_on','lugar'=>'location','estado'=>'status']; foreach($map as $input=>$column){ if(array_key_exists($input,$d)){ if($input==='estado'&&!in_array((string)$d[$input],['borrador','activo','finalizado'],true)){Response::error('Estado invalido',422);return;} $sets[]="$column=?"; $p[]=is_scalar($d[$input])?(string)$d[$input]:null; } } if(array_key_exists('requiereConfirmacion',$d)){ $sets[]='requires_confirmation=?'; $p[]=bool_input($d,'requiereConfirmacion',false)?1:0; } if(!$sets){ $ev=event_by_id($db,$id); $ev?Response::json($ev):Response::error('Evento no encontrado',404); return; } $p[]=$id; $db->execute('UPDATE events SET '.implode(',',$sets).' WHERE id=?',$p); $ev=event_by_id($db,$id); $ev?Response::json($ev):Response::error('Evento no encontrado',404); }
function guest_select(bool $employeesOnly = false): string { return 'SELECT g.*,' . ($employeesOnly ? 'er.direction AS employee_direction, er.department AS employee_department,' : '') . 'gt.name AS type_name,EXISTS (SELECT 1 FROM press_guest_links pl WHERE pl.guest_id=g.id) AS is_press,(SELECT p.press_role FROM press_guest_links pl JOIN asistenciaPrensa p ON p.id=pl.press_id WHERE pl.guest_id=g.id ORDER BY p.id LIMIT 1) AS press_role,(SELECT p.media_name FROM press_guest_links pl JOIN asistenciaPrensa p ON p.id=pl.press_id WHERE pl.guest_id=g.id ORDER BY p.id LIMIT 1) AS press_media,'.attendance_legacy_columns().' FROM guests g JOIN guest_types gt ON gt.id=g.guest_type_id' . ($employeesOnly ? ' JOIN event_employee_roster er ON er.guest_id=g.id' : ''); }
function guests(Database $db,array $user,?string $eventId): void { header('Cache-Control: no-store'); $sql=guest_select(employee_party_event($eventId)); $p=[];$where=[]; if($eventId){$where[]='g.event_id=?';$p[]=$eventId;} if($user['role']!==ROLE_ADMIN&&empty($user['all_events'])){$where[]='EXISTS (SELECT 1 FROM user_event_access uea WHERE uea.user_id=? AND uea.event_id=g.event_id)';$p[]=$user['id'];} if($where)$sql.=' WHERE '.implode(' AND ',$where); $rows=$db->all($sql.' ORDER BY g.name',$p);
    $day=$_GET['dia']??null;
    if ($eventId && $day !== null) {
        if (!is_string($day) || !valid_date($day)) { Response::error('Fecha de asistencia inválida.',422); return; }
        $rows=guests_for_day($db,$rows,$eventId,$day);
    }
    $includeContact = has_permission($user,'guests.view') || has_permission($user,'attendance.manage');
    $result = array_map(function ($row) use ($includeContact) {
        $guest = guest_row($row);
        if (!$includeContact) unset($guest['telefono'],$guest['provincia'],$guest['municipio'],$guest['sector']);
        return $guest;
    }, $rows);
    Response::json($result);
}
function require_guest_event_access(Database $db,array $user,string $guestId): void { $row=$db->one('SELECT event_id FROM guests WHERE id=?',[$guestId]); if(!$row){Response::error('Invitado no encontrado',404);exit;} require_event_access($user,$row['event_id']); }
function guest_type_id(Database $db,string $name): string { $r=$db->one('SELECT id FROM guest_types WHERE name=?',[$name]); if($r)return $r['id']; $id=new_id('gt_'); $db->execute('INSERT INTO guest_types (id,name,color,sort_order) VALUES (?,?,?,?)',[$id,$name,'#1d4ed8',100]); return $id; }
function create_guest(Database $db, string $eventId, bool $walkIn,array $user): void {
    if (employee_party_event($eventId)) { Response::error('Esta fiesta usa exclusivamente la nómina autorizada de empleados.',403); return; }
    $d = request_json();
    $name = str_input($d,'nombre');
    $documentInput = str_input($d,'cedula','');
    $doc = normalize_doc($documentInput);
    $email = str_input($d,'correo','');
    $phone = str_input($d,'telefono');
    $confirmation = str_input($d,'confirmacion',$walkIn?'aceptado':'pendiente');
    if (!$walkIn && (!$name || !$doc)) { Response::error('El nombre y la cédula o documento son obligatorios',422); return; }
    if (!$name) { Response::error('El nombre es obligatorio',422); return; }
    if ($walkIn && $documentInput !== '' && ($doc === '' || strlen($doc) > 50)) {
        Response::error('La cédula o documento no es válido',422); return;
    }
    if ($walkIn && ($phone === null || $phone === '')) { Response::error('El teléfono es obligatorio',422); return; }
    if ($phone !== null && strlen($phone) > 50) { Response::error('El teléfono no es válido',422); return; }
    if ($email && !valid_email($email)) { Response::error('El correo del invitado no es válido',422); return; }
    if (!in_array($confirmation,['aceptado','tentativo','rechazado','pendiente'],true)) { Response::error('Confirmación inválida',422); return; }
    $day = $walkIn ? str_input($d,'dia') : null;
    $db->pdo()->beginTransaction();
    try {
        $event = $db->one('SELECT status,starts_on,ends_on FROM events WHERE id=? FOR UPDATE',[$eventId]);
        if (!$event) { Response::error('Evento no encontrado',404); return; }
        if (($walkIn || !empty($d['llegada'])) && party_event_reserved($db,$eventId)) {
            Response::error('Usa el control de fiestas para autorizar la entrada.',409); return;
        }
        if ($walkIn && $event['status'] === 'finalizado') { Response::error('El evento está finalizado.',409); return; }
        if ($day !== null && (!valid_date($day) || $day < $event['starts_on'] || $day > $event['ends_on'])) {
            Response::error('La fecha de asistencia debe pertenecer al evento.',422); return;
        }
        if (!$walkIn && registered_document($db,$eventId,$doc)) { Response::error('Este invitado ya está registrado en este evento',409); return; }
        $id = new_id($walkIn?'walk_':'g_');
        $type = str_input($d,'tipo',$walkIn?'Protocolo':'Estandar');
        $arrival = $walkIn ? event_time()->format('Y-m-d H:i:s') : str_input($d,'llegada');
        $db->execute('INSERT INTO guests (id,event_id,guest_type_id,name,document_id,position,institution,email,phone,confirmation,arrival_at,is_walk_in,registered_by_id,registered_by_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            [$id,$eventId,guest_type_id($db,$type),$name,$doc,str_input($d,'cargo',''),str_input($d,'institucion',''),$email,$phone === '' ? null : $phone,$confirmation,$arrival,$walkIn?1:0,$user['id'],$user['name']]);
        if ($walkIn) {
            $db->execute("INSERT INTO attendance_logs (id,guest_id,action,happened_at,attendance_date,registered_by_id,registered_by_name) VALUES (?,?,'entrada',?,?,?,?)",
                [new_id('att_'),$id,$arrival,$day ?? default_attendance_day($event, substr($arrival,0,10)),$user['id'],$user['name']]);
        }
        $db->pdo()->commit();
    } finally {
        if ($db->pdo()->inTransaction()) $db->pdo()->rollBack();
    }
    Response::json(guest_row($db->one(guest_select().' WHERE g.id=?',[$id])),201);
}
function import_guests(Database $db,string $eventId,array $user): void {
    if (employee_party_event($eventId)) { Response::error('Esta fiesta usa exclusivamente la nómina autorizada de empleados.',403); return; }
    $event=event_by_id($db,$eventId);
    if(!$event){Response::error('Evento no encontrado',404);return;}
    if($event['estado']==='finalizado'){Response::error('No se pueden importar invitados a un evento finalizado',409);return;}
    $rows=request_json()['invitados']??null;
    if(!is_array($rows)||count($rows)<1){Response::error('La lista de invitados esta vacia',422);return;}
    if(count($rows)>1000){Response::error('Se permiten hasta 1,000 invitados por importacion',422);return;}
    $confirmations=['aceptado','tentativo','rechazado','pendiente'];
    $seen=[];$imported=0;$errors=[];
    $db->pdo()->beginTransaction();
    try {
        $lockedEvent=$db->one('SELECT status FROM events WHERE id=? FOR UPDATE',[$eventId]);
        if (!$lockedEvent || $lockedEvent['status']==='finalizado') {
            $db->pdo()->rollBack();
            Response::error('El evento no admite importaciones',409);
            return;
        }
        foreach($rows as $index=>$row){
            $line=$index+2;
            if(!is_array($row)){ $errors[]=['fila'=>$line,'error'=>'Formato de fila invalido']; continue; }
            $name=str_input($row,'nombre','');
            $doc=normalize_doc(str_input($row,'cedula',''));
            $email=str_input($row,'correo','');
            $confirmation=strtolower(str_input($row,'confirmacion','pendiente'));
            if(!$name||!$doc){$errors[]=['fila'=>$line,'error'=>'Nombre y cedula son obligatorios'];continue;}
            if($email&&!valid_email($email)){$errors[]=['fila'=>$line,'error'=>'Correo invalido'];continue;}
            if(!in_array($confirmation,$confirmations,true)){$errors[]=['fila'=>$line,'error'=>'Confirmacion invalida'];continue;}
            if(isset($seen[$doc])||registered_document($db,$eventId,$doc)){
                $errors[]=['fila'=>$line,'error'=>'El documento ya existe en este evento'];continue;
            }
            $seen[$doc]=true;
            $phone=str_input($row,'telefono','');
            if(strlen($phone)>50){$errors[]=['fila'=>$line,'error'=>'Teléfono demasiado largo'];continue;}
            $type=str_input($row,'tipo','Estandar')?:'Estandar';
            $db->execute('INSERT INTO guests (id,event_id,guest_type_id,name,document_id,position,institution,email,phone,confirmation,is_walk_in,registered_by_id,registered_by_name) VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?)',[
                new_id('g_'),$eventId,guest_type_id($db,$type),$name,$doc,str_input($row,'cargo',''),str_input($row,'institucion',''),$email,$phone?:null,$confirmation,$user['id'],$user['name']
            ]);
            $imported++;
        }
        $db->pdo()->commit();
    } catch(Throwable $error){
        if($db->pdo()->inTransaction())$db->pdo()->rollBack();
        throw $error;
    }
    Response::json(['importados'=>$imported,'omitidos'=>count($errors),'errores'=>$errors],$imported?201:200);
}
function visitor_select(): string { return 'SELECT v.*,vs.id visit_id,vs.area,vs.reason,vs.entry_at,vs.exit_at,vs.registered_by_name,(SELECT COUNT(*) FROM companions c WHERE c.visit_id=vs.id) companions_count FROM visits vs JOIN visitors v ON v.id=vs.visitor_id'; }
function visitors(Database $db): void { $s=$_GET['status']??'todos'; $where=$s==='dentro'?' WHERE vs.exit_at IS NULL':($s==='fuera'?' WHERE vs.exit_at IS NOT NULL':''); Response::json(array_map('visitor_row',$db->all(visitor_select().$where.' ORDER BY vs.entry_at DESC'))); }
function search_visitors(Database $db): void { $q='%'.trim((string)($_GET['q']??'')).'%'; Response::json($db->all('SELECT id AS visit_id,id,document_id AS cedula,document_id,name AS nombre,name,position AS cargo,position,institution AS institucion,institution,phone AS telefono,phone,email AS correo,email,photo_url AS foto,photo_url,"" AS area,"" AS reason,"" AS entry_at,NULL AS exit_at,0 AS companions_count FROM visitors WHERE document_id LIKE ? OR name LIKE ? OR institution LIKE ? ORDER BY name LIMIT 10',[$q,$q,$q])); }
function create_visit(Database $db,array $user): void { $d=request_json(); $name=str_input($d,'nombre'); $doc=normalize_doc(str_input($d,'cedula','')); $email=str_input($d,'correo',''); if(!$name||!$doc){Response::error('Cedula y nombre son obligatorios',422);return;} $phone=str_input($d,'telefono',''); if($phone==''){Response::error('El teléfono es obligatorio',422);return;} if(strlen($phone)>50){Response::error('El teléfono no es válido',422);return;} if($email&&!valid_email($email)){Response::error('El correo del visitante no es valido',422);return;} $open=$db->one('SELECT vs.id FROM visits vs JOIN visitors v ON v.id=vs.visitor_id WHERE v.document_id=? AND vs.exit_at IS NULL',[$doc]); if($open){Response::error('Este visitante ya tiene una entrada activa. Registre su salida antes de crear otra visita.',409);return;} $db->pdo()->beginTransaction(); $ex=$db->one('SELECT id FROM visitors WHERE document_id=?',[$doc]); $visitorId=$ex['id']??new_id('v_'); if($ex)$db->execute('UPDATE visitors SET name=?,position=?,institution=?,phone=?,email=? WHERE id=?',[$name,str_input($d,'cargo',''),str_input($d,'institucion',''),$phone,$email,$visitorId]); else $db->execute('INSERT INTO visitors (id,document_id,name,position,institution,phone,email,photo_url) VALUES (?,?,?,?,?,?,?,?)',[$visitorId,$doc,$name,str_input($d,'cargo',''),str_input($d,'institucion',''),$phone,$email,str_input($d,'foto')]); $visitId=new_id('vis_'); $db->execute('INSERT INTO visits (id,visitor_id,area,reason,entry_at,registered_by_id,registered_by_name) VALUES (?,?,?,?,?,?,?)',[$visitId,$visitorId,str_input($d,'area',''),str_input($d,'motivo',''),now_sql(),$user['id'],$user['name']]); foreach(($d['acompanantes']??[]) as $c) if(is_array($c)&&trim((string)($c['nombre']??''))!=='') $db->execute('INSERT INTO companions (id,visit_id,name,document_id) VALUES (?,?,?,?)',[new_id('cmp_'),$visitId,trim((string)$c['nombre']),normalize_doc((string)($c['cedula']??''))]); $db->pdo()->commit(); Response::json(visitor_row($db->one(visitor_select().' WHERE vs.id=?',[$visitId])),201); }
function close_visit(Database $db,string $id): void { $visit=$db->one('SELECT id,exit_at FROM visits WHERE id=?',[$id]); if(!$visit){Response::error('Visita no encontrada',404);return;} if($visit['exit_at']){Response::error('Esta visita ya tiene salida registrada',409);return;} $db->execute('UPDATE visits SET exit_at=? WHERE id=?',[now_sql(),$id]); Response::json(['updated'=>true]); }
function dashboard(Database $db,array $user): void { $today=event_today();$restricted=$user['role']!==ROLE_ADMIN&&empty($user['all_events']);$eventIds=$user['event_ids']??[];$eventFilter=$restricted?' AND '.($eventIds?'id IN ('.implode(',',array_fill(0,count($eventIds),'?')).')':'1=0'):'';$guestFilter=$restricted?' AND '.($eventIds?'event_id IN ('.implode(',',array_fill(0,count($eventIds),'?')).')':'1=0'):'';$eventStats=['eventosActivos'=>(int)$db->one("SELECT COUNT(*) c FROM events WHERE status='activo'".$eventFilter,$eventIds)['c'],'invitadosConfirmados'=>(int)$db->one("SELECT COUNT(*) c FROM guests WHERE confirmation='aceptado'".$guestFilter,$eventIds)['c'],'presentesHoy'=>(int)$db->one("SELECT COUNT(*) c FROM guests g WHERE ((DATE(g.arrival_at)=? AND NOT EXISTS (SELECT 1 FROM attendance_logs a WHERE a.guest_id=g.id AND a.action='entrada' AND a.happened_at=g.arrival_at)) OR EXISTS (SELECT 1 FROM attendance_logs a LEFT JOIN event_sessions s ON s.id=a.event_session_id AND s.event_id=g.event_id WHERE a.guest_id=g.id AND a.action='entrada' AND ".attendance_day_sql()."=?))".$guestFilter,array_merge([$today,$today],$eventIds))['c'],'proximosEventos'=>(int)$db->one("SELECT COUNT(*) c FROM events WHERE status<>'finalizado' AND ends_on>=?".$eventFilter,array_merge([$today],$eventIds))['c']];$visitorStats=['visitantesHoy'=>has_permission($user,'visitors.view')?(int)$db->one('SELECT COUNT(*) c FROM visits WHERE DATE(entry_at)=?',[$today])['c']:0,'visitantesDentro'=>has_permission($user,'visitors.view')?(int)$db->one('SELECT COUNT(*) c FROM visits WHERE exit_at IS NULL')['c']:0];if(!has_permission($user,'events.view'))$eventStats=['eventosActivos'=>0,'invitadosConfirmados'=>0,'presentesHoy'=>0,'proximosEventos'=>0];Response::json(array_merge($visitorStats,$eventStats)); }
function admin_user_row(Database $db,array $row): array { $user=enrich_user_access($db,['id'=>$row['id'],'name'=>$row['nombre'],'email'=>$row['correo'],'role'=>$row['rol']]); return $row+['permisos'=>array_values($user['permissions']??[]),'accesoTodosEventos'=>$user['role']===ROLE_ADMIN||!empty($user['all_events']),'eventoIds'=>array_values($user['event_ids']??[])]; }
function users_list(Database $db): void { $rows=$db->all('SELECT id,name AS nombre,role AS rol,email AS correo,active AS activo,created_at AS creado FROM users ORDER BY name'); Response::json(array_map(fn($row)=>admin_user_row($db,$row),$rows)); }
function valid_user_role(string $role): bool { return in_array($role,[ROLE_ADMIN,ROLE_EVENTOS,ROLE_VISITANTES],true); }
function users_create(Database $db): void {
    $data = request_json();
    $name = str_input($data,'nombre');
    $email = normalize_email(str_input($data,'correo'));
    $role = str_input($data,'rol',ROLE_VISITANTES);
    $password = str_input($data,'password','123');
    if (!$name || !valid_email($email) || !valid_user_role($role) || strlen((string)$password)<3) {
        Response::error('Verifica el nombre, correo, rol y contraseña.',422); return;
    }
    $eventId = $data['eventoId'] ?? '';
    $allEvents = $role === ROLE_ADMIN || bool_input($data,'accesoTodosEventos',false);
    if (!$allEvents && (!is_string($eventId) || ($eventId !== '' && !$db->one('SELECT id FROM events WHERE id=?',[$eventId])))) {
        Response::error('Selecciona un evento válido.',422); return;
    }
    if ($db->one('SELECT id FROM users WHERE LOWER(email)=?',[$email])) {
        Response::error('Ya existe un usuario con ese correo.',409); return;
    }
    $id = new_id('u_');
    $pdo = $db->pdo();
    $pdo->beginTransaction();
    try {
        $db->execute('INSERT INTO users (id,name,role,email,password_hash,active) VALUES (?,?,?,?,?,1)',
            [$id,$name,$role,$email,password_hash((string)$password,PASSWORD_DEFAULT)]);
        $db->execute('INSERT INTO user_event_scope (user_id,access_all) VALUES (?,?)',[$id,$allEvents ? 1 : 0]);
        if (!$allEvents && $eventId !== '') {
            $db->execute('INSERT INTO user_event_access (user_id,event_id) VALUES (?,?)',[$id,$eventId]);
        }
        foreach (PERMISSION_DEFAULTS[$role] ?? [] as $permission) {
            if (!$allEvents && $permission === 'events.create') continue;
            $db->execute('INSERT INTO user_permissions (user_id,permission_key) VALUES (?,?)',[$id,$permission]);
        }
        $pdo->commit();
    } finally {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
    $row = $db->one('SELECT id,name AS nombre,role AS rol,email AS correo,active AS activo FROM users WHERE id=?',[$id]);
    Response::json(admin_user_row($db,$row),201);
}
function users_update(Database $db,string $id): void { $d=request_json(); if(!$db->one('SELECT id FROM users WHERE id=?',[$id])){Response::error('Usuario no encontrado',404);return;} $sets=[];$p=[]; if(array_key_exists('nombre',$d)){ $name=str_input($d,'nombre',''); if(!$name){Response::error('El nombre es obligatorio',422);return;} $sets[]='name=?'; $p[]=$name; } if(array_key_exists('correo',$d)){ $email=normalize_email(str_input($d,'correo')); if(!$email||!valid_email($email)){Response::error('El correo no es valido',422);return;} if($db->one('SELECT id FROM users WHERE LOWER(email)=? AND id<>?',[$email,$id])){Response::error('Ya existe otro usuario con ese correo',409);return;} $sets[]='email=?'; $p[]=$email; } if(array_key_exists('rol',$d)){ $role=str_input($d,'rol'); if(!valid_user_role($role)){Response::error('Rol invalido',422);return;} $sets[]='role=?'; $p[]=$role; } if(array_key_exists('activo',$d)){ $sets[]='active=?'; $p[]=bool_input($d,'activo',true)?1:0; } if(!$sets){ users_list($db); return; } $p[]=$id; $db->execute('UPDATE users SET '.implode(',',$sets).' WHERE id=?',$p); if(in_array('active=?',$sets,true))$db->execute('DELETE FROM auth_sessions WHERE user_id=? AND (SELECT active FROM users WHERE id=?)=0',[$id,$id]); Response::json($db->one('SELECT id,name AS nombre,role AS rol,email AS correo,active AS activo FROM users WHERE id=?',[$id])); }
function users_reset_password(Database $db,string $id): void { if(!$db->one('SELECT id FROM users WHERE id=?',[$id])){Response::error('Usuario no encontrado',404);return;} $d=request_json(); $password=str_input($d,'password','123'); if(strlen($password)<3){Response::error('La contraseña debe tener al menos 3 caracteres',422);return;} $db->execute('UPDATE users SET password_hash=? WHERE id=?',[password_hash($password,PASSWORD_DEFAULT),$id]); $db->execute('DELETE FROM auth_sessions WHERE user_id=?',[$id]); Response::json(['updated'=>true,'temporaryPassword'=>$password]); }
function valid_permissions(): array { return ['dashboard.view','visitors.view','visitors.register','events.view','events.create','events.edit','guests.view','guests.create','guests.edit','guests.import','guests.delete','attendance.manage','labels.view','reports.view','settings.manage','users.manage']; }
function users_update_access(Database $db,string $id): void {
    $row=$db->one('SELECT id,role FROM users WHERE id=?',[$id]);if(!$row){Response::error('Usuario no encontrado',404);return;}
    $d=request_json();$permissions=array_values(array_unique(array_filter(array_map('strval',is_array($d['permisos']??null)?$d['permisos']:[]),fn($p)=>in_array($p,valid_permissions(),true))));
    $all=bool_input($d,'accesoTodosEventos',false);$eventIds=array_values(array_unique(array_filter(array_map('strval',is_array($d['eventoIds']??null)?$d['eventoIds']:[]))));
    $db->pdo()->beginTransaction();
    try{$db->execute('DELETE FROM user_permissions WHERE user_id=?',[$id]);if($row['role']!==ROLE_ADMIN)foreach($permissions as $permission)$db->execute('INSERT INTO user_permissions (user_id,permission_key) VALUES (?,?)',[$id,$permission]);$db->execute('INSERT INTO user_event_scope (user_id,access_all) VALUES (?,?) ON DUPLICATE KEY UPDATE access_all=VALUES(access_all)',[$id,$all?1:0]);$db->execute('DELETE FROM user_event_access WHERE user_id=?',[$id]);if(!$all)foreach($eventIds as $eventId)if($db->one('SELECT id FROM events WHERE id=?',[$eventId]))$db->execute('INSERT INTO user_event_access (user_id,event_id) VALUES (?,?)',[$id,$eventId]);$db->execute('DELETE FROM auth_sessions WHERE user_id=?',[$id]);$db->pdo()->commit();}catch(Throwable $error){if($db->pdo()->inTransaction())$db->pdo()->rollBack();throw $error;}
    $updated=$db->one('SELECT id,name AS nombre,role AS rol,email AS correo,active AS activo,created_at AS creado FROM users WHERE id=?',[$id]);Response::json(admin_user_row($db,$updated));
}
function settings(Database $db): array { $out=[]; foreach($db->all("SELECT setting_key,setting_value FROM settings WHERE setting_key NOT LIKE 'mail.%'") as $r)$out[$r['setting_key']]=$r['setting_value']; return $out; }
function create_guest_type(Database $db): void { $name=str_input(request_json(),'nombre'); if(!$name){Response::error('El nombre del tipo es obligatorio',422);return;} if($db->one('SELECT id FROM guest_types WHERE LOWER(name)=LOWER(?)',[$name])){Response::error('Ya existe un tipo de invitado con ese nombre',409);return;} $id=new_id('gt_'); $db->execute('INSERT INTO guest_types (id,name,color,sort_order) VALUES (?,?,?,?)',[$id,$name,'#1d4ed8',100]); Response::json($db->one('SELECT id,name AS nombre,color FROM guest_types WHERE id=?',[$id]),201); }
function report(Database $db,string $type,array $user): void {
  $format=strtolower((string)($_GET['format']??'json'));
  $event=null;
  if(in_array($type,['asistencia','confirmados','ausentes','prensa'],true)){
    $rawEventId=$_GET['event_id']??null;
    if(!is_string($rawEventId)||trim($rawEventId)===''){Response::error('Seleccione un evento para generar el reporte',422);return;}
    $eventId=trim($rawEventId);
    if(!can_access_event($user,$eventId)){Response::error('No tiene acceso a este evento',403);return;}
    $event=$db->one('SELECT id,name,starts_on,ends_on,location FROM events WHERE id=?',[$eventId]);
    if(!$event){Response::error('Evento no encontrado',404);return;}
    $day=$_GET['dia']??'';$sessionId=$_GET['sesion_id']??'';
    if(!is_string($day)||!is_string($sessionId)){Response::error('Filtro de fecha o sesión inválido',422);return;}
    if($sessionId!==''){
      $session=$db->one('SELECT * FROM event_sessions WHERE id=? AND event_id=?',[$sessionId,$eventId]);
      if(!$session||($day!==''&&$day!==$session['session_date'])){Response::error('La sesión no pertenece al evento o día',422);return;}
      $day=$session['session_date'];
      $event['report_session']=$sessionId;
    }
    if($day!==''&&(!valid_date($day)||$day<$event['starts_on']||$day>$event['ends_on'])){Response::error('El día no pertenece al evento',422);return;}
    $event['report_day']=$day;
    $event['report_scope']=$day===''?($event['starts_on'].' a '.$event['ends_on']):$day;
    if(isset($session))$event['report_scope'].=' | '.$session['name'].' ('.$session['starts_at'].'–'.$session['ends_at'].')';
    foreach(['categoria','confirmacion','asistencia','q'] as $key){
      $v=$_GET[$key]??'';
      if(!is_string($v)||strlen($v)>250){Response::error('Filtro inválido',422);return;}
      $event['report_filters'][$key]=$v;
    }
    if(!in_array($event['report_filters']['confirmacion'],['','aceptado','tentativo','rechazado','pendiente'],true)||!in_array($event['report_filters']['asistencia'],['','presente','salida','sin_entrada','asistio'],true)){Response::error('Filtro inválido',422);return;}
    $event['report_filter_label']=implode(' | ',array_filter([
      $event['report_filters']['categoria']!==''?'Tipo: '.$event['report_filters']['categoria']:'',
      $event['report_filters']['confirmacion']!==''?'Confirmación: '.$event['report_filters']['confirmacion']:'',
      $event['report_filters']['asistencia']!==''?'Asistencia: '.$event['report_filters']['asistencia']:'',
      $event['report_filters']['q']!==''?'Búsqueda: '.$event['report_filters']['q']:''
    ]));
  }
  $data=report_dataset($db,$type,$event);
  if(!$data){Response::error('Reporte no soportado',404);return;}
  if($format==='csv'){download_csv($data);return;}
  if($format==='excel'||$format==='xlsx'){download_xlsx($data);return;}
  if($format==='pdf'){download_pdf($data);return;}
  Response::json(['tipo'=>$type,'items'=>$data['rows']]);
}
function report_scope_rows(Database $db,array $rows,array $event): array {
  if(!empty($event['report_session']))return guests_for_session($db,$rows,$event['id'],$event['report_session']);
  if(!empty($event['report_day']))return guests_for_day($db,$rows,$event['id'],$event['report_day']);
  $logs=$db->all("SELECT a.guest_id,a.registered_by_name FROM attendance_logs a JOIN guests g ON g.id=a.guest_id WHERE g.event_id=? AND a.action='entrada' AND a.happened_at=g.arrival_at ORDER BY a.id",[$event['id']]);
  $operators=[];foreach($logs as $log){if(!array_key_exists($log['guest_id'],$operators))$operators[$log['guest_id']]=$log['registered_by_name'];}
  foreach($rows as &$row)$row['entry_operator_name']=$operators[$row['id']]??null;unset($row);
  return $rows;
}
function report_search_text(mixed $v): string {
  $text=(string)($v??'');
  $text=strtr($text,['Á'=>'a','É'=>'e','Í'=>'i','Ó'=>'o','Ú'=>'u','Ü'=>'u','Ñ'=>'n','á'=>'a','é'=>'e','í'=>'i','ó'=>'o','ú'=>'u','ü'=>'u','ñ'=>'n']);
  return strtolower($text);
}
function report_filter_rows(array $rows,array $event): array {
  $f=$event['report_filters']??[];
  $category=$f['categoria']??'';$confirmation=$f['confirmacion']??'';$attendance=$f['asistencia']??'';
  $q=trim(report_search_text($f['q']??''));
  return array_values(array_filter($rows,function($r)use($category,$confirmation,$attendance,$q){
    if($category!==''&&($category==='Prensa'?empty($r['esPrensa']):$r['tipo']!==$category))return false;
    if($confirmation!==''&&$r['confirmacion']!==$confirmation)return false;
    if($attendance==='presente'&&(!$r['llegada']||$r['salida']))return false;
    if($attendance==='salida'&&!$r['salida'])return false;
    if($attendance==='sin_entrada'&&$r['llegada'])return false;
    if($attendance==='asistio'&&!$r['llegada'])return false;
    if($q==='')return true;
    $text=report_search_text(implode(' ',[$r['nombre']??'',$r['institucion']??'',$r['tipo']??'',$r['correo']??'',$r['telefono']??'',!empty($r['esPrensa'])?'Prensa':'']));
    $match=true;foreach(preg_split('/\s+/',$q) as $word)if(!str_contains($text,$word)){$match=false;break;}
    if($match)return true;
    $doc=preg_replace('/[^a-z0-9]/','',$q);
    return $doc!==''&&(str_contains(preg_replace('/[^a-z0-9]/','',report_search_text($r['cedula']??'')),$doc)||str_contains(preg_replace('/[^a-z0-9]/','',report_search_text($r['telefono']??'')),$doc));
  }));
}
function report_registration_label(array $r): string {
  return trim((string)($r['registered_by_name']??''))?:'Sin información';
}
function report_entry_operator_label(array $r): string {
  return empty($r['arrival_at'])?'':(trim((string)($r['entry_operator_name']??''))?:'Sin información');
}
function report_dataset(Database $db,string $type,?array $event): ?array {
  if($type==='visitantes'){
    $rows=array_map(fn($r)=>['registradoPor'=>report_registration_label($r)]+visitor_row($r),$db->all(visitor_select().' ORDER BY vs.entry_at DESC'));
    $columns=[['cedula','Documento'],['nombre','Nombre'],['cargo','Cargo'],['institucion','Institucion'],['area','Area'],['telefono','Telefono'],['correo','Correo'],['motivo','Motivo'],['entrada','Entrada'],['salida','Salida'],['status','Estado'],['acompanantes','Acompanantes'],['registradoPor','Registrado por']];
    return ['title'=>'Reporte de visitantes','filename'=>$type,'columns'=>$columns,'rows'=>$rows];
  }
  if(in_array($type,['asistencia','confirmados','ausentes','prensa'],true)){
    if(!$event)return null;
    if($type==='prensa'){
      $sql="SELECT g.*,gt.name AS type_name, e.name AS event_name,e.starts_on AS event_date,e.location AS event_location,
        p.id AS press_registration_id,COALESCE(p.press_role,g.position) AS press_role,COALESCE(p.media_name,g.institution) AS press_media,
        COALESCE(NULLIF(p.phone,''),g.phone) AS press_phone, ".attendance_legacy_columns()."
        FROM guests g JOIN guest_types gt ON gt.id=g.guest_type_id JOIN events e ON e.id=g.event_id
        LEFT JOIN asistenciaPrensa p ON p.id=(SELECT MIN(pl.press_id) FROM press_guest_links pl WHERE pl.guest_id=g.id)
        WHERE g.event_id=? AND (p.id IS NOT NULL OR gt.name='Prensa') ORDER BY g.name,g.id";
      $rows=array_map(function($r){
        return ['evento'=>$r['event_name'],'fecha'=>$r['event_date'],'lugar'=>$r['event_location'],
          'funcionPrensa'=>$r['press_role'],'medioPrensa'=>$r['press_media'],'telefono'=>$r['press_phone'],'esPrensa'=>true,
          'registradoPor'=>!empty($r['press_registration_id'])?'Formulario de prensa':report_registration_label($r),'entradaPor'=>report_entry_operator_label($r),
          'estadoPrensa'=>$r['confirmation']==='rechazado'?'Rechazado':($r['arrival_at']?($r['departure_at']?'Salida registrada':'Presente'):($r['confirmation']==='aceptado'?'Registrado':ucfirst($r['confirmation'])))]
          +guest_row($r);
      },report_scope_rows($db,$db->all($sql,[$event['id']]),$event));
      $rows=report_filter_rows($rows,$event);
      return ['title'=>'Listado de personal de prensa','filename'=>'prensa-'.$event['id'],'groupBy'=>'evento','event'=>$event,'columns'=>[
        ['evento','Evento'],['fecha','Fecha'],['lugar','Lugar'],['cedula','Documento'],['nombre','Nombre'],['funcionPrensa','Función'],['medioPrensa','Medio de comunicación'],['telefono','Teléfono'],['estadoPrensa','Estado'],['llegada','Entrada'],['salida','Salida'],['registradoPor','Registrado por'],['entradaPor','Entrada registrada por']],'rows'=>$rows];
    }
    $sql='SELECT g.*,gt.name AS type_name,EXISTS (SELECT 1 FROM press_guest_links pl WHERE pl.guest_id=g.id) AS is_press,e.name AS event_name,e.starts_on AS event_date,e.location AS event_location,'.attendance_legacy_columns().' FROM guests g JOIN guest_types gt ON gt.id=g.guest_type_id JOIN events e ON e.id=g.event_id WHERE g.event_id=? ORDER BY g.name,g.id';
    $params=[$event['id']];
    $rows=array_map(fn($r)=>['evento'=>$r['event_name'],'fecha'=>$r['event_date'],'lugar'=>$r['event_location'],'registradoPor'=>report_registration_label($r),'entradaPor'=>report_entry_operator_label($r)]+guest_row($r),report_scope_rows($db,$db->all($sql,$params),$event));
    $rows=report_filter_rows($rows,$event);
    foreach($rows as &$row){if(!empty($row['esPrensa'])&&strcasecmp($row['tipo'],'Prensa')!==0)$row['tipo'].=' / Prensa';}unset($row);
    if($type==='confirmados')$rows=array_values(array_filter($rows,fn($i)=>$i['confirmacion']==='aceptado'));
    if($type==='ausentes')$rows=array_values(array_filter($rows,fn($i)=>$i['confirmacion']==='aceptado'&&!$i['llegada']));
    $titles=['asistencia'=>'Reporte de asistencia por evento','confirmados'=>'Reporte de invitados confirmados','ausentes'=>!empty($event['report_session'])?'Confirmados sin entrada registrada en la sesión':'Reporte de invitados ausentes'];
    return ['title'=>$titles[$type],'filename'=>$type.'-'.$event['id'],'groupBy'=>'evento','event'=>$event,'columns'=>[['evento','Evento'],['fecha','Fecha'],['lugar','Lugar'],['cedula','Documento'],['nombre','Nombre'],['cargo','Cargo'],['institucion','Institucion'],['telefono','Teléfono'],['correo','Correo'],['tipo','Tipo'],['confirmacion','Confirmacion'],['llegada','Entrada'],['salida','Salida'],['esVisitante','Visitante externo'],['registradoPor','Registrado por'],['entradaPor','Entrada registrada por']],'rows'=>$rows];
  }
  return null;
}
function download_csv(array $data): void {
  $filename=safe_filename((string)$data['filename']).'-'.date('Ymd-His').'.csv';
  http_response_code(200);
  header('Content-Type: text/csv; charset=utf-8');
  header('Content-Disposition: attachment; filename="'.$filename.'"');
  echo "\xEF\xBB\xBF";
  $out=fopen('php://output','w');
  if(isset($data['groupBy'])) {
    $groups=report_groups($data);
    foreach($groups as $group){
      fputcsv($out,['Evento',$group['label']]);
      if(isset($group['meta']))fputcsv($out,['Fecha',report_value($group['meta']['fecha']??''),'Lugar',report_value($group['meta']['lugar']??'')]);
      fputcsv($out,array_map(fn($c)=>$c[1],report_detail_columns($data)));
      foreach($group['rows'] as $i=>$row)fputcsv($out,array_merge([$i+1],array_map(fn($c)=>report_csv_value($row[$c[0]]??''),report_detail_columns($data,true))));
      fputcsv($out,[]);
    }
  } else {
    fputcsv($out,array_map(fn($c)=>$c[1],$data['columns']));
    foreach($data['rows'] as $row)fputcsv($out,array_map(fn($c)=>report_csv_value($row[$c[0]]??''),$data['columns']));
  }
  fclose($out);
}
function download_xlsx(array $data): void {
  require_once __DIR__.'/../src/report-xlsx.php';
  $filename=safe_filename((string)$data['filename']).'-'.date('Ymd-His').'.xlsx';
  $xlsx=build_report_xlsx($data);
  http_response_code(200);
  header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  header('Content-Disposition: attachment; filename="'.$filename.'"');
  header('Content-Length: '.strlen($xlsx));
  echo $xlsx;
}
function download_pdf(array $data): void {
  $filename=safe_filename((string)$data['filename']).'-'.date('Ymd-His').'.pdf';
  $pdf=build_report_table_pdf($data);
  http_response_code(200);
  header('Content-Type: application/pdf');
  header('Content-Disposition: attachment; filename="'.$filename.'"');
  header('Content-Length: '.strlen($pdf));
  echo $pdf;
}
function report_groups(array $data): array {
  if(isset($data['event'])){
    $event=$data['event'];
    return [['label'=>report_value($event['name']),'meta'=>['fecha'=>$event['report_scope']??$event['starts_on'],'lugar'=>$event['location']],'rows'=>$data['rows']]];
  }
  $key=(string)$data['groupBy'];
  $groups=[];
  foreach($data['rows'] as $row){
    $label=report_value($row[$key]??'Sin evento');
    if(!isset($groups[$label]))$groups[$label]=['label'=>$label,'meta'=>['fecha'=>$row['fecha']??null,'lugar'=>$row['lugar']??null],'rows'=>[]];
    $groups[$label]['rows'][]=$row;
  }
  return array_values($groups);
}
function report_detail_columns(array $data,bool $skipIndex=false): array {
  $columns=array_values(array_filter($data['columns'],fn($c)=>!in_array($c[0],['evento','fecha','lugar'],true)));
  return $skipIndex?$columns:array_merge([['#','#']],$columns);
}
function build_report_table_pdf(array $data): string {
  $layout=report_pdf_layout($data);
  $pages=$layout['pages'];
  $objects=[];
  $catalogObj=pdf_add_object($objects,'');
  $pagesObj=pdf_add_object($objects,'');
  $fontObj=pdf_add_object($objects,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  $boldObj=pdf_add_object($objects,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  $logo=pdf_logo_image();
  $logoObj=null;
  if($logo){
    $maskObj=pdf_add_object($objects,'<< /Type /XObject /Subtype /Image /Width '.$logo['width'].' /Height '.$logo['height'].' /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length '.strlen($logo['alpha'])." >>\nstream\n".$logo['alpha']."\nendstream");
    $logoObj=pdf_add_object($objects,'<< /Type /XObject /Subtype /Image /Width '.$logo['width'].' /Height '.$logo['height'].' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /SMask '.$maskObj.' 0 R /Length '.strlen($logo['rgb'])." >>\nstream\n".$logo['rgb']."\nendstream");
  }
  $kids=[];
  foreach($pages as $pageIndex=>$pageLines){
    $content=report_pdf_table_stream($data,$layout,$pageLines,$pageIndex+1,count($pages),(bool)$logoObj);
    $contentObj=pdf_add_object($objects,'<< /Length '.strlen($content).' >>'."\nstream\n".$content."\nendstream");
    $resources='<< /Font << /F1 '.$fontObj.' 0 R /F2 '.$boldObj.' 0 R >>'.($logoObj?' /XObject << /Logo '.$logoObj.' 0 R >>':'').' >>';
    $pageObj=pdf_add_object($objects,'<< /Type /Page /Parent '.$pagesObj.' 0 R /MediaBox [0 0 792 612] /Resources '.$resources.' /Contents '.$contentObj.' 0 R >>');
    $kids[]=$pageObj.' 0 R';
  }
  $objects[$catalogObj-1]='<< /Type /Catalog /Pages '.$pagesObj.' 0 R >>';
  $objects[$pagesObj-1]='<< /Type /Pages /Kids ['.implode(' ',$kids).'] /Count '.count($pages).' >>';
  $pdf="%PDF-1.4\n";$offsets=[0];
  foreach($objects as $i=>$obj){$offsets[$i+1]=strlen($pdf);$pdf.=($i+1)." 0 obj\n".$obj."\nendobj\n";}
  $xref=strlen($pdf);$pdf.="xref\n0 ".(count($objects)+1)."\n0000000000 65535 f \n";
  for($i=1;$i<=count($objects);$i++)$pdf.=sprintf("%010d 00000 n \n",$offsets[$i]);
  return $pdf."trailer\n<< /Size ".(count($objects)+1)." /Root 1 0 R >>\nstartxref\n".$xref."\n%%EOF";
}
function pdf_add_object(array &$objects,string $body): int { $objects[]=$body; return count($objects); }
function report_pdf_encode(string $value): string {
  if(function_exists('iconv')){
    $encoded=@iconv('UTF-8','Windows-1252//TRANSLIT',$value);
    if($encoded!==false)return $encoded;
  }
  if(function_exists('mb_convert_encoding'))return mb_convert_encoding($value,'Windows-1252','UTF-8');
  return strtr($value,['á'=>"\xE1",'é'=>"\xE9",'í'=>"\xED",'ó'=>"\xF3",'ú'=>"\xFA",'ñ'=>"\xF1",'ü'=>"\xFC",'Á'=>"\xC1",'É'=>"\xC9",'Í'=>"\xCD",'Ó'=>"\xD3",'Ú'=>"\xDA",'Ñ'=>"\xD1",'Ü'=>"\xDC" ]);
}
function report_pdf_width(string $text,float $size): float {
  // Conservative Helvetica widths in em; unknown characters reserve a full em.
  $width=0;
  for($i=0;$i<strlen($text);$i++){
    $ch=$text[$i];
    if(str_contains(" ilI.,:;!'|",$ch))$width+=0.32;
    elseif(str_contains('frt()[]{}',$ch))$width+=0.43;
    elseif(str_contains('mwMW@%&',$ch))$width+=1.02;
    elseif(ctype_digit($ch))$width+=0.58;
    elseif(ctype_upper($ch))$width+=0.79;
    elseif(ctype_lower($ch))$width+=0.65;
    else $width+=1.02;
  }
  return $width*$size;
}
function report_pdf_wrap(string $text,float $width,float $size): array {
  $text=report_pdf_encode($text);
  $lines=[];$line='';
  foreach(explode(' ',$text) as $word){
    if($word==='')continue;
    $candidate=$line===''?$word:$line.' '.$word;
    if(report_pdf_width($candidate,$size)<=$width){$line=$candidate;continue;}
    if($line!==''){$lines[]=$line;$line='';}
    foreach(str_split($word) as $ch){
      if($line!==''&&report_pdf_width($line.$ch,$size)>$width){$lines[]=$line;$line='';}
      $line.=$ch;
    }
  }
  if($line!==''||!$lines)$lines[]=$line;
  return $lines;
}
function report_pdf_layout(array $data): array {
  $grouped=isset($data['groupBy']);
  $columns=$grouped?report_detail_columns($data):array_merge([['#','#']],$data['columns']);
  $labels=['cedula'=>'Documento','nombre'=>'Nombre completo','institucion'=>'Institución','area'=>'Área','telefono'=>'Teléfono','confirmacion'=>'Confirmación','esVisitante'=>'Externo','acompanantes'=>'Acompañantes'];
  $weights=$grouped?[22,65,95,49,92,65,100,44,59,55,55,43]:[22,64,94,51,70,46,62,96,78,60,60,34,36];
  if(str_starts_with((string)$data['filename'],'prensa-'))$weights=[26,77,133,85,148,83,76,58,58];
  foreach($columns as $col){if(in_array($col[0],['registradoPor','entradaPor'],true))$weights[]=82;}
  if(count($weights)!==count($columns))$weights=array_fill(0,count($columns),1);
  $total=array_sum($weights);$widths=[];$used=0;
  foreach($weights as $i=>$weight){$w=$i===count($weights)-1?744-$used:round(744*$weight/$total,2);$widths[]=$w;$used+=$w;}
  $headers=[];
  foreach($columns as $i=>$col)$headers[]=report_pdf_wrap($labels[$col[0]]??$col[1],$widths[$i]-8,8);
  $headerHeight=max(24, max(array_map('count',$headers))*10+8);
  $meta=[];
  if(isset($data['event'])){
    $e=$data['event'];
    $meta=array_merge(report_pdf_wrap('Evento: '.report_value($e['name']),724,10),report_pdf_wrap('Fecha: '.report_value($e['report_scope']??$e['starts_on']).' | Lugar: '.report_value($e['location']),724,9));
  }
  if(!empty($data['event']['report_filter_label']))$meta=array_merge($meta,report_pdf_wrap($data['event']['report_filter_label'],724,9));
  $tableTop=491-(count($meta)?count($meta)*12+12:0);
  $maxBody=$tableTop-$headerHeight-42;
  $pages=[];$page=[];$remaining=$maxBody;
  foreach($data['rows'] as $i=>$row){
    $cells=[];
    foreach($columns as $j=>$col){
      $v=$col[0]==='#'?(string)($i+1):report_value($row[$col[0]]??null);
      if($col[0]==='confirmacion')$v=['aceptado'=>'Confirmado','rechazado'=>'Rechazado','pendiente'=>'Pendiente','tentativo'=>'Tentativo'][$v]??$v;
      if($col[0]==='esVisitante'&&$v==='Si')$v='Sí';
      if(in_array($col[0],['llegada','entrada','salida'],true)&&preg_match('/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?$/',$v,$m))$v=$m[1].' '.$m[2].(isset($m[3])?':'.$m[3]:'');
      $cells[]=report_pdf_wrap($v,$widths[$j]-8,8);
    }
    $lineCount=max(array_map('count',$cells));$offset=0;
    while($offset<$lineCount){
      // Keep ordinary rows intact; split only a row taller than a whole page.
      $maxLines=max(1,(int)floor(($maxBody-8)/10));
      $take=min($maxLines,$lineCount-$offset);$height=max(20,$take*10+8);
      if($height>$remaining&&$page){$pages[]=$page;$page=[];$remaining=$maxBody;}
      $fragment=array_map(fn($cell)=>array_slice($cell,$offset,$take),$cells);
      if($offset>0)$fragment[0]=[(string)($i+1),'cont.'];
      $page[]=['cells'=>$fragment,'height'=>$height,'index'=>$i];
      $remaining-=$height;$offset+=$take;
    }
  }
  if($page||!$pages)$pages[]=$page;
  return compact('pages','widths','headers','headerHeight','tableTop','meta');
}
function report_pdf_text(float $x,float $y,string $encoded,float $size=8,string $font='F1',string $color='0.08 0.12 0.18'): string {
  return "BT /$font $size Tf $x $y Td $color rg (".pdf_escape($encoded).") Tj ET\n";
}
function report_pdf_table_stream(array $data,array $layout,array $rows,int $page,int $total,bool $hasLogo): string {
  $cmd="0.02 0.12 0.24 rg 0 552 792 60 re f\n0.12 0.48 0.86 rg 0 552 792 4 re f\n";
  if($hasLogo)$cmd.="q 58 0 0 24 24 571 cm /Logo Do Q\n";
  else $cmd.="1 1 1 rg 24 569 58 28 re f\n0.12 0.48 0.86 rg 30 580 46 6 re f\n";
  $cmd.=report_pdf_text(94,589,'COSTA DEL FARO',8,'F2','1 0.66 0');
  $cmd.=report_pdf_text(94,572,'Registro de Eventos y Visitas',12,'F2','1 1 1');
  $cmd.=report_pdf_text(675,574,report_pdf_encode("Página $page de $total"),8,'F1','0.86 0.92 1');
  $cmd.=report_pdf_text(24,530,report_pdf_encode((string)$data['title']),17,'F2');
  $cmd.="1 0.39 0.04 rg 24 519 42 2 re f\n";
  $cmd.=report_pdf_text(24,504,report_pdf_encode('Generado: '.date('Y-m-d H:i:s').'   |   Registros: '.count($data['rows'])),9,'F1','0.29 0.35 0.43');
  $top=$layout['tableTop'];$y=$top;
  if($layout['meta']){
    $h=count($layout['meta'])*12+4;
    $cmd.="0.91 0.96 1 rg 24 ".($top+6)." 744 $h re f\n0.12 0.48 0.86 rg 24 ".($top+6)." 3 $h re f\n";
    $my=$top+$h-3;
    foreach($layout['meta'] as $i=>$line){$cmd.=report_pdf_text(32,$my,$line,$i===0?10:9,$i===0?'F2':'F1');$my-=12;}
  }
  $head=$layout['headerHeight'];
  $cmd.="0.02 0.12 0.24 rg 24 ".($y-$head)." 744 $head re f\n";
  $x=24;
  foreach($layout['headers'] as $i=>$lines){
    $ty=$y-11;
    foreach($lines as $line){$cmd.=report_pdf_text($x+4,$ty,$line,8,'F2','1 1 1');$ty-=10;}
    $x+=$layout['widths'][$i];
  }
  $y-=$head;
  foreach($rows as $row){
    $h=$row['height'];$bottom=$y-$h;$fill=$row['index']%2===0?'1 1 1':'0.95 0.97 0.99';
    $cmd.="$fill rg 24 $bottom 744 $h re f\n0.80 0.85 0.90 RG 0.4 w 24 $bottom 744 $h re S\n";
    $x=24;
    foreach($row['cells'] as $i=>$lines){
      $ty=$y-11;
      foreach($lines as $line){$cmd.=report_pdf_text($x+4,$ty,$line,8);$ty-=10;}
      $x+=$layout['widths'][$i];
      if($i<count($row['cells'])-1)$cmd.="0.80 0.85 0.90 RG $x $bottom m $x $y l S\n";
    }
    $y=$bottom;
  }
  if(!$rows)$cmd.=report_pdf_text(28,$y-20,report_pdf_encode('No hay registros para este reporte.'),10);
  $cmd.="0.88 0.90 0.94 RG 24 33 744 0.5 re S\n";
  $cmd.=report_pdf_text(24,20,report_pdf_encode('Costa del Faro - Reporte institucional generado automáticamente'),7,'F1','0.45 0.50 0.57');
  return $cmd;
}
function normalize_doc(?string $value): string { return strtoupper(preg_replace('/[^A-Za-z0-9]/','',(string)$value)); }
function normalize_email(?string $value): string { return strtolower(trim((string)$value)); }
function valid_email(string $email): bool { return (bool)filter_var($email,FILTER_VALIDATE_EMAIL); }
function valid_date(?string $date): bool { if(!$date)return false; $d=DateTime::createFromFormat('Y-m-d',$date); return $d&&$d->format('Y-m-d')===$date; }
function valid_time(?string $time): bool { return is_string($time)&&preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/',$time); }
function event_status_for_dates(string $start,string $end): string { $today=date('Y-m-d'); return $today>=$start&&$today<=$end?'activo':'borrador'; }
function pdf_logo_image(): ?array {
  $path=dirname(__DIR__,2).'/public/logo-cf.png';
  if(!is_file($path))return null;
  $png=file_get_contents($path);
  if(substr($png,0,8)!=="\x89PNG\r\n\x1a\n")return null;
  $pos=8;$width=0;$height=0;$bit=0;$color=0;$idat='';
  while($pos<strlen($png)){
    $len=unpack('N',substr($png,$pos,4))[1];$type=substr($png,$pos+4,4);$data=substr($png,$pos+8,$len);$pos+=12+$len;
    if($type==='IHDR'){[$width,$height,$bit,$color]=array_values(unpack('Nwidth/Nheight/Cbit/Ccolor',$data));}
    if($type==='IDAT')$idat.=$data;
    if($type==='IEND')break;
  }
  if($bit!==8||$color!==6||!$idat)return null;
  $raw=@gzuncompress($idat);
  if($raw===false)return null;
  $rows=png_unfilter($raw,$width,$height,4);
  if(!$rows)return null;
  $rgb='';$alpha='';
  foreach($rows as $row)for($x=0;$x<$width;$x++){ $i=$x*4; $rgb.=substr($row,$i,3); $alpha.=$row[$i+3]; }
  return ['width'=>$width,'height'=>$height,'rgb'=>gzcompress($rgb),'alpha'=>gzcompress($alpha)];
}
function png_unfilter(string $raw,int $width,int $height,int $bpp): ?array {
  $stride=$width*$bpp;$rows=[];$offset=0;$prev=str_repeat("\0",$stride);
  for($y=0;$y<$height;$y++){
    if($offset>=strlen($raw))return null;
    $filter=ord($raw[$offset++]);$scan=substr($raw,$offset,$stride);$offset+=$stride;$row='';
    for($i=0;$i<$stride;$i++){
      $x=ord($scan[$i]);$a=$i>=$bpp?ord($row[$i-$bpp]):0;$b=ord($prev[$i]);$c=$i>=$bpp?ord($prev[$i-$bpp]):0;
      $val=match($filter){0=>$x,1=>$x+$a,2=>$x+$b,3=>$x+intdiv($a+$b,2),4=>$x+png_paeth($a,$b,$c),default=>null};
      if($val===null)return null;
      $row.=chr($val&255);
    }
    $rows[]=$row;$prev=$row;
  }
  return $rows;
}
function png_paeth(int $a,int $b,int $c): int { $p=$a+$b-$c;$pa=abs($p-$a);$pb=abs($p-$b);$pc=abs($p-$c); return $pa<=$pb&&$pa<=$pc?$a:($pb<=$pc?$b:$c); }
function report_csv_value(mixed $value): string {
  $text=report_value($value);
  return is_string($value) && preg_match('/^[=+@-]./u',$text) ? "'".$text : $text;
}
function report_value(mixed $value): string { if(is_bool($value))return $value?'Si':'No'; if($value===null||$value==='')return '-'; return trim(preg_replace('/\s+/',' ',(string)$value)); }
function safe_filename(string $name): string { return preg_replace('/[^a-z0-9_-]+/i','-',strtolower($name))?:'reporte'; }
function pdf_escape(string $value): string { return str_replace(["\\","(",")","\r","\n"],["\\\\","\\(","\\)"," "," "],$value); }
