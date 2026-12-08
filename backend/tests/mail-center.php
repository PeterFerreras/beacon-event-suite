<?php
declare(strict_types=1);

final class Database {
    public ?array $saved = null;
    public ?string $sent = null;
    public array $writes = [];
    public function one(string $sql, array $params = []): ?array {
        if (str_contains($sql,'GET_LOCK')) return ['acquired'=>1];
        if (str_contains($sql,'RELEASE_LOCK')) return ['released'=>1];
        if (str_contains($sql,'FROM settings')) return $this->saved;
        return ['name'=>'Prueba','position'=>'','institution'=>'','email'=>'test@example.invalid','pass_code'=>str_repeat('a',32),'invitation_sent_at'=>$this->sent];
    }
    public function execute(string $sql, array $params = []): int { $this->writes[]=[$sql,$params]; return 1; }
    public function pdo(): object { return new class { public function lastInsertId(): string { return '1'; } }; }
}
const ROLE_ADMIN = 'Administrador';
function require_role(array $user,array $roles): void { if (!in_array($user['role'],$roles,true)) throw new RuntimeException('Forbidden'); }
require __DIR__.'/../src/registration-confirmation.php';
function check(bool $condition,string $message): void { if (!$condition) throw new RuntimeException($message); }

$keyFile=sys_get_temp_dir().'/event-mail-test-'.bin2hex(random_bytes(8)).'.key';
putenv('MAIL_ENCRYPTION_KEY_FILE='.$keyFile);
try {
    $password='private-test-password';
    $encrypted=mail_encrypt_password($password);
    check($encrypted!==$password,'Password must be encrypted.');
    check(mail_decrypt_password($encrypted)===$password,'Password must round-trip.');
    $db=new Database();
    $defaults=['smtp_password'=>$password,'from_address'=>'events@example.invalid','public_base_url'=>'invalid-url'];
    $db->saved=['setting_value'=>json_encode(['smtp_host'=>'smtp.example.invalid','password_encrypted'=>$encrypted])];
    $effective=mail_effective_config($db,$defaults);
    check($effective['smtp_host']==='smtp.example.invalid','Saved SMTP overrides the environment.');
    check($effective['smtp_password']===$password,'Saved password decrypts.');
    check(!array_key_exists('smtp_password',mail_safe_config($effective)),'API must never return SMTP password.');
    check(mail_error_text(new RuntimeException('Error '.$password),$effective)==='Error [oculto]','Logs must redact passwords.');
    $db->saved=null;
    check(send_registration_confirmation($db,$defaults,[],[],'guest-test')==='pendiente','Invalid configuration remains pending.');
    check(count($db->writes)===2 && str_contains($db->writes[1][0],"status='fallido'"),'Failed attempts are persisted.');
    $db->sent='2026-12-08 12:00:00';$db->writes=[];
    check(send_registration_confirmation($db,$defaults,[],[],'guest-test')==='enviado','Previously sent messages are idempotent.');
    check(count($db->writes)===0,'Public retry must not resend accepted mail.');
    try {
        mail_center_route('GET','/api/mail/settings',$db,$defaults,['role'=>'Gestor de eventos']);
        throw new LogicException('Non-admin access should fail.');
    } catch (RuntimeException $error) { check($error->getMessage()==='Forbidden','Only admins may manage SMTP.'); }
    echo "OK: cifrado, secretos ocultos, configuracion, fallos registrados, idempotencia y acceso administrador.\n";
} finally { if (is_file($keyFile)) unlink($keyFile); putenv('MAIL_ENCRYPTION_KEY_FILE'); }
