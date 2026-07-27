<?php
declare(strict_types=1);

const ROLE_ADMIN = 'Administrador';
const ROLE_EVENTOS = 'Gestor de eventos';
const ROLE_VISITANTES = 'Gestor de visitantes';
const PERMISSION_DEFAULTS = [
    ROLE_EVENTOS => ['dashboard.view','events.view','events.create','events.edit','guests.view','guests.create','guests.edit','guests.import','guests.delete','attendance.manage','labels.view'],
    ROLE_VISITANTES => ['dashboard.view','visitors.view','visitors.register','attendance.manage','labels.view'],
];

function auth_public_path(string $method, string $path): bool {
    return ($method === 'POST' && $path === '/api/auth/login')
        || ($method === 'GET' && in_array($path, ['/api/health', '/api/db-health'], true))
        || str_starts_with($path, '/api/padron/');
}

function auth_user(Database $db): ?array {
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (!$header && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        $header = $headers['Authorization'] ?? $headers['authorization'] ?? '';
    }
    if (!preg_match('/Bearer\s+(.+)/i', $header, $m)) return null;
    $hash = hash('sha256', trim($m[1]));
    $row = $db->one('SELECT s.id session_id,u.id,u.name,u.email,u.role,u.active FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at > NOW() AND u.active=1', [$hash]);
    return $row ? enrich_user_access($db, $row) : null;
}

function require_auth(Database $db): array {
    $user = auth_user($db);
    if (!$user) {
        Response::error('No autenticado', 401);
        exit;
    }
    return $user;
}

function require_role(array $user, array $roles): void {
    if ($user['role'] === ROLE_ADMIN) return;
    if (!in_array($user['role'], $roles, true)) {
        Response::error('No autorizado', 403);
        exit;
    }
}

function enrich_user_access(Database $db, array $user): array {
    if ($user['role'] === ROLE_ADMIN) {
        $user['permissions'] = ['*'];
        $user['all_events'] = 1;
        $user['event_ids'] = [];
        return $user;
    }
    $permissionRows = $db->all('SELECT permission_key FROM user_permissions WHERE user_id=? ORDER BY permission_key', [$user['id']]);
    $user['permissions'] = array_column($permissionRows, 'permission_key');
    $scope = $db->one('SELECT access_all FROM user_event_scope WHERE user_id=?', [$user['id']]);
    $user['all_events'] = (int)($scope['access_all'] ?? 0);
    $user['event_ids'] = array_column($db->all('SELECT event_id FROM user_event_access WHERE user_id=? ORDER BY event_id', [$user['id']]), 'event_id');
    return $user;
}

function has_permission(array $user, string $permission): bool {
    return $user['role'] === ROLE_ADMIN || in_array('*', $user['permissions'] ?? [], true) || in_array($permission, $user['permissions'] ?? [], true);
}

function require_permission(array $user, string $permission): void {
    if (!has_permission($user, $permission)) {
        Response::error('No tiene permiso para realizar esta accion', 403);
        exit;
    }
}

function require_any_permission(array $user, array $permissions): void {
    foreach ($permissions as $permission) if (has_permission($user, $permission)) return;
    Response::error('No tiene permiso para realizar esta accion', 403);
    exit;
}

function can_access_event(array $user, string $eventId): bool {
    return $user['role'] === ROLE_ADMIN || !empty($user['all_events']) || in_array($eventId, $user['event_ids'] ?? [], true);
}

function require_event_access(array $user, string $eventId): void {
    if (!can_access_event($user, $eventId)) {
        Response::error('No tiene acceso a este evento', 403);
        exit;
    }
}

function user_payload(array $user): array {
    return [
        'id' => $user['id'],
        'nombre' => $user['name'],
        'correo' => $user['email'],
        'rol' => $user['role'],
        'permisos' => array_values($user['permissions'] ?? []),
        'accesoTodosEventos' => $user['role'] === ROLE_ADMIN || !empty($user['all_events']),
        'eventoIds' => array_values($user['event_ids'] ?? []),
    ];
}

function login(Database $db): void {
    $d = request_json();
    $email = strtolower((string) str_input($d, 'correo', str_input($d, 'email', '')));
    $password = (string) str_input($d, 'password', '');
    if (!$email || !$password) {
        Response::error('Correo y contraseña son obligatorios', 422);
        return;
    }

    $user = $db->one('SELECT id,name,email,role,password_hash,active FROM users WHERE LOWER(email)=?', [$email]);
    if (!$user || !(int) $user['active'] || !$user['password_hash'] || !password_verify($password, $user['password_hash'])) {
        Response::error('Credenciales invalidas', 401);
        return;
    }

    $token = bin2hex(random_bytes(32));
    $db->execute('INSERT INTO auth_sessions (id,user_id,token_hash,expires_at) VALUES (?,?,?,DATE_ADD(NOW(), INTERVAL 12 HOUR))', [
        new_id('ses_'),
        $user['id'],
        hash('sha256', $token),
    ]);
    unset($user['password_hash']);
    $user = enrich_user_access($db, $user);
    Response::json(['token' => $token, 'user' => user_payload($user)]);
}

function logout(Database $db, array $user): void {
    if (!empty($user['session_id'])) {
        $db->execute('DELETE FROM auth_sessions WHERE id=?', [$user['session_id']]);
    }
    Response::json(['ok' => true]);
}

function me(array $user): void {
    Response::json(user_payload($user));
}

