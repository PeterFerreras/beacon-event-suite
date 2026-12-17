SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS party_admissions;
DROP TABLE IF EXISTS party_invites;
DROP TABLE IF EXISTS party_sessions;
DROP TABLE IF EXISTS press_guest_links;
DROP TABLE IF EXISTS asistenciaPrensa;
DROP TABLE IF EXISTS auth_sessions; DROP TABLE IF EXISTS user_event_access; DROP TABLE IF EXISTS user_event_scope; DROP TABLE IF EXISTS user_permissions; DROP TABLE IF EXISTS attendance_logs; DROP TABLE IF EXISTS companions; DROP TABLE IF EXISTS visits; DROP TABLE IF EXISTS visitors; DROP TABLE IF EXISTS guests; DROP TABLE IF EXISTS event_sessions; DROP TABLE IF EXISTS events; DROP TABLE IF EXISTS guest_types; DROP TABLE IF EXISTS users; DROP TABLE IF EXISTS settings;
SET FOREIGN_KEY_CHECKS = 1;
CREATE TABLE settings (setting_key VARCHAR(80) PRIMARY KEY, setting_value TEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE users (id VARCHAR(40) PRIMARY KEY, name VARCHAR(160) NOT NULL, role VARCHAR(80) NOT NULL, email VARCHAR(190) NOT NULL UNIQUE, password_hash VARCHAR(255) NULL, active TINYINT(1) NOT NULL DEFAULT 1, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE user_permissions (user_id VARCHAR(40) NOT NULL, permission_key VARCHAR(80) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id,permission_key), CONSTRAINT fk_user_permissions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE user_event_scope (user_id VARCHAR(40) PRIMARY KEY, access_all TINYINT(1) NOT NULL DEFAULT 0, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, CONSTRAINT fk_user_event_scope_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE auth_sessions (id VARCHAR(40) PRIMARY KEY, user_id VARCHAR(40) NOT NULL, token_hash CHAR(64) NOT NULL UNIQUE, expires_at DATETIME NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, CONSTRAINT fk_auth_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, INDEX idx_auth_sessions_user (user_id), INDEX idx_auth_sessions_expires (expires_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE guest_types (id VARCHAR(40) PRIMARY KEY, name VARCHAR(80) NOT NULL UNIQUE, color VARCHAR(20) NOT NULL DEFAULT '#1d4ed8', sort_order INT NOT NULL DEFAULT 100) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE events (id VARCHAR(40) PRIMARY KEY, name VARCHAR(220) NOT NULL, description TEXT NULL, starts_on DATE NOT NULL, ends_on DATE NOT NULL, location VARCHAR(180) NOT NULL, status ENUM('borrador','activo','finalizado') NOT NULL DEFAULT 'borrador', requires_confirmation TINYINT(1) NOT NULL DEFAULT 1, public_registration MEDIUMTEXT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, INDEX idx_events_dates (starts_on, ends_on), INDEX idx_events_status (status)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE user_event_access (user_id VARCHAR(40) NOT NULL, event_id VARCHAR(40) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id,event_id), CONSTRAINT fk_user_event_access_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, CONSTRAINT fk_user_event_access_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE, INDEX idx_user_event_access_event (event_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE event_sessions (id VARCHAR(40) PRIMARY KEY, event_id VARCHAR(40) NOT NULL, name VARCHAR(180) NOT NULL, session_date DATE NOT NULL, starts_at TIME NOT NULL, ends_at TIME NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, CONSTRAINT fk_sessions_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE, INDEX idx_sessions_event_date (event_id, session_date)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE guests (id VARCHAR(40) PRIMARY KEY, registered_by_id VARCHAR(40) NULL, registered_by_name VARCHAR(160) NULL, event_id VARCHAR(40) NOT NULL, guest_type_id VARCHAR(40) NOT NULL, name VARCHAR(180) NOT NULL, document_id VARCHAR(50) NOT NULL, position VARCHAR(140) NULL, institution VARCHAR(180) NULL, email VARCHAR(190) NULL, confirmation ENUM('aceptado','tentativo','rechazado','pendiente') NOT NULL DEFAULT 'pendiente', phone VARCHAR(50) NULL, province VARCHAR(100) NULL, sector VARCHAR(100) NULL, neighborhood VARCHAR(100) NULL, pass_code CHAR(32) NULL UNIQUE, registration_request_hash CHAR(64) NULL, invitation_sent_at DATETIME NULL, arrival_at DATETIME NULL, departure_at DATETIME NULL, is_walk_in TINYINT(1) NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, CONSTRAINT fk_guests_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE, CONSTRAINT fk_guests_type FOREIGN KEY (guest_type_id) REFERENCES guest_types(id), INDEX idx_guests_event (event_id), INDEX idx_guests_document (document_id), INDEX idx_guests_confirmation (confirmation)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE attendance_logs (id VARCHAR(40) PRIMARY KEY, registered_by_id VARCHAR(40) NULL, registered_by_name VARCHAR(160) NULL, guest_id VARCHAR(40) NOT NULL, event_session_id VARCHAR(40) NULL, action ENUM('entrada','salida') NOT NULL, happened_at DATETIME NOT NULL, attendance_date DATE NULL, INDEX idx_attendance_guest_date (guest_id, attendance_date), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, CONSTRAINT fk_attendance_guest FOREIGN KEY (guest_id) REFERENCES guests(id) ON DELETE CASCADE, CONSTRAINT fk_attendance_session FOREIGN KEY (event_session_id) REFERENCES event_sessions(id) ON DELETE SET NULL, INDEX idx_attendance_guest_time (guest_id, happened_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE visitors (id VARCHAR(40) PRIMARY KEY, document_id VARCHAR(50) NOT NULL UNIQUE, name VARCHAR(180) NOT NULL, position VARCHAR(140) NULL, institution VARCHAR(180) NULL, phone VARCHAR(50) NULL, email VARCHAR(190) NULL, photo_url VARCHAR(255) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, INDEX idx_visitors_name (name), INDEX idx_visitors_institution (institution)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE visits (id VARCHAR(40) PRIMARY KEY, registered_by_id VARCHAR(40) NULL, registered_by_name VARCHAR(160) NULL, visitor_id VARCHAR(40) NOT NULL, area VARCHAR(140) NOT NULL, reason VARCHAR(255) NOT NULL, entry_at DATETIME NOT NULL, exit_at DATETIME NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, CONSTRAINT fk_visits_visitor FOREIGN KEY (visitor_id) REFERENCES visitors(id) ON DELETE CASCADE, INDEX idx_visits_entry (entry_at), INDEX idx_visits_exit (exit_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE companions (id VARCHAR(40) PRIMARY KEY, visit_id VARCHAR(40) NOT NULL, name VARCHAR(180) NOT NULL, document_id VARCHAR(50) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, CONSTRAINT fk_companions_visit FOREIGN KEY (visit_id) REFERENCES visits(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE asistenciaPrensa (
    id VARCHAR(40) PRIMARY KEY,
    event_id VARCHAR(40) NOT NULL,
    first_name VARCHAR(90) NOT NULL,
    last_name VARCHAR(90) NOT NULL,
    document_id VARCHAR(50) NOT NULL,
    media_name VARCHAR(180) NOT NULL,
    press_role VARCHAR(20) NOT NULL,
    phone VARCHAR(50) NOT NULL,
    email VARCHAR(190) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_press_event_document (event_id, document_id),
    CONSTRAINT fk_press_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE press_guest_links (
    press_id VARCHAR(40) PRIMARY KEY,
    guest_id VARCHAR(40) NULL,
    INDEX idx_press_guest (guest_id),
    CONSTRAINT fk_press_link_registration FOREIGN KEY (press_id) REFERENCES asistenciaPrensa(id) ON DELETE CASCADE,
    CONSTRAINT fk_press_link_guest FOREIGN KEY (guest_id) REFERENCES guests(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mail_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    guest_id VARCHAR(40) NULL,
    recipient VARCHAR(190) NOT NULL,
    status ENUM('enviando','aceptado','fallido') NOT NULL,
    error_message TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at DATETIME NULL,
    INDEX idx_mail_guest (guest_id,id),
    INDEX idx_mail_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE party_sessions (
    session_id VARCHAR(40) PRIMARY KEY,
    campaign_id VARCHAR(40) NOT NULL,
    CONSTRAINT fk_party_session FOREIGN KEY (session_id) REFERENCES event_sessions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE party_invites (
    campaign_id VARCHAR(40) NOT NULL,
    document_id VARCHAR(11) NOT NULL,
    session_id VARCHAR(40) NOT NULL,
    guest_id VARCHAR(40) NOT NULL UNIQUE,
    PRIMARY KEY (campaign_id,document_id),
    CONSTRAINT fk_party_invite_session FOREIGN KEY (session_id) REFERENCES party_sessions(session_id),
    CONSTRAINT fk_party_invite_guest FOREIGN KEY (guest_id) REFERENCES guests(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE party_admissions (
    guest_id VARCHAR(40) PRIMARY KEY,
    admitted_at DATETIME NOT NULL,
    operator_id VARCHAR(40) NOT NULL,
    station VARCHAR(100) NOT NULL,
    exception_reason VARCHAR(255) NULL,
    CONSTRAINT fk_party_admission_guest FOREIGN KEY (guest_id) REFERENCES party_invites(guest_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
