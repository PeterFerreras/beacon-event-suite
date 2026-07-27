SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS user_permissions (
  user_id VARCHAR(40) NOT NULL,
  permission_key VARCHAR(80) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, permission_key),
  CONSTRAINT fk_user_permissions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_event_scope (
  user_id VARCHAR(40) PRIMARY KEY,
  access_all TINYINT(1) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_event_scope_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_event_access (
  user_id VARCHAR(40) NOT NULL,
  event_id VARCHAR(40) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, event_id),
  CONSTRAINT fk_user_event_access_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_event_access_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  INDEX idx_user_event_access_event (event_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO user_event_scope (user_id, access_all)
SELECT id, 1 FROM users;

INSERT IGNORE INTO user_permissions (user_id, permission_key)
SELECT id, permission_key
FROM users
JOIN (
  SELECT 'dashboard.view' permission_key UNION ALL
  SELECT 'events.view' UNION ALL SELECT 'events.create' UNION ALL SELECT 'events.edit' UNION ALL
  SELECT 'guests.view' UNION ALL SELECT 'guests.create' UNION ALL SELECT 'guests.edit' UNION ALL SELECT 'guests.import' UNION ALL
  SELECT 'guests.delete' UNION ALL SELECT 'attendance.manage' UNION ALL SELECT 'labels.view'
) defaults_eventos
WHERE users.role = 'Gestor de eventos';

INSERT IGNORE INTO user_permissions (user_id, permission_key)
SELECT id, permission_key
FROM users
JOIN (
  SELECT 'dashboard.view' permission_key UNION ALL SELECT 'visitors.view' UNION ALL
  SELECT 'visitors.register' UNION ALL SELECT 'attendance.manage' UNION ALL SELECT 'labels.view'
) defaults_visitantes
WHERE users.role = 'Gestor de visitantes';
