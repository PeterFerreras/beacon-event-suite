<?php
declare(strict_types=1);

function public_press_registration(Database $db, string $eventId, bool $submit): void {
    header('Cache-Control: no-store');
    if ($eventId !== 'ev_abeac8ca6f92a44d') {
        Response::error('La acreditación de prensa no está disponible.', 404);
        return;
    }
    $today = event_today();
    $available = "id=? AND status<>'finalizado' AND ends_on>=?";
    $event = $db->one("SELECT name FROM events WHERE $available", [$eventId, $today]);
    if (!$event) {
        Response::error('La acreditación de prensa no está disponible.', 404);
        return;
    }
    if (!$submit) {
        Response::json(['nombre' => $event['name']]);
        return;
    }

    $data = request_json();
    $fields = ['nombre'=>90, 'apellido'=>90, 'cedula'=>50, 'medio'=>180, 'cargo'=>20, 'telefono'=>50, 'correo'=>190];
    $values = [];
    foreach ($fields as $field => $limit) {
        $value = is_string($data[$field] ?? null) ? trim($data[$field]) : '';
        $length = preg_match_all('/./us', $value);
        if (!$length || $length > $limit) {
            Response::error('Completa todos los campos y verifica su longitud.', 422);
            return;
        }
        $values[$field] = $value;
    }

    $document = normalize_doc($values['cedula']);
    $phone = $values['telefono'];
    if (preg_match_all('/./us',$values['nombre'].' '.$values['apellido'])>180 || $document === '' || !preg_match('/^[+() .0-9-]{7,50}$/D', $phone)
        || strlen(preg_replace('/\D/', '', $phone)) < 7
        || !valid_email($values['correo'])
        || !in_array($values['cargo'], ['Reportero', 'Camarógrafo'], true)) {
        Response::error('Verifica la cédula, la función, el teléfono y el correo electrónico.', 422);
        return;
    }

    $db->pdo()->beginTransaction();
    try {
        $locked=$db->one("SELECT id FROM events WHERE $available FOR UPDATE",[$eventId,event_today()]);
        if(!$locked){Response::error('La acreditación de prensa no está disponible.',404);return;}
        $pressId=new_id('pr_');
        $db->execute(
            "INSERT INTO asistenciaPrensa (id,event_id,first_name,last_name,document_id,media_name,press_role,phone,email) VALUES (?,?,?,?,?,?,?,?,?)",
            [$pressId,$eventId,$values['nombre'],$values['apellido'],$document,$values['medio'],$values['cargo'],$phone,$values['correo']]
        );
        $existing=registered_document($db,$eventId,$document);
        if($existing){
            $guestId=$existing['id'];
            // An existing invitation retains its category, confirmation and attendance.
            $db->execute("UPDATE guests SET phone=COALESCE(NULLIF(phone,''),?), email=COALESCE(NULLIF(email,''),?) WHERE id=?",[$phone,$values['correo'],$guestId]);
        }else{
            $guestId=$pressId;
            // The migration creates the category; reuse it instead of racing to create it.
            $type=$db->one("SELECT id FROM guest_types WHERE name='Prensa'");
            if(!$type)throw new RuntimeException('Falta aplicar la migración de integración de prensa.');
            $db->execute("INSERT INTO guests (id,event_id,guest_type_id,name,document_id,position,institution,email,phone,confirmation,is_walk_in,registered_by_name) VALUES (?,?,?,?,?,?,?,?,?,'aceptado',0,'Formulario de prensa')",
                [$guestId,$eventId,$type['id'],$values['nombre'].' '.$values['apellido'],$document,$values['cargo'],$values['medio'],$values['correo'],$phone]);
        }
        $db->execute('INSERT INTO press_guest_links (press_id,guest_id) VALUES (?,?)',[$pressId,$guestId]);
        $db->pdo()->commit();
    } catch (PDOException $error) {
        if ((int) ($error->errorInfo[1] ?? 0) !== 1062) throw $error;
        Response::error('Ya existe una acreditación para esta cédula en el evento.',409);
        return;
    } finally {
        if($db->pdo()->inTransaction())$db->pdo()->rollBack();
    }
    Response::json(['registrado'=>true],201);
}
