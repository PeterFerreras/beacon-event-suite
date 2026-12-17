CREATE TABLE IF NOT EXISTS cedulado_codes (
    id VARCHAR(40) PRIMARY KEY,
    event_id VARCHAR(40) NOT NULL,
    kind ENUM('activation','download') NOT NULL,
    secret_hash CHAR(64) NOT NULL UNIQUE,
    label VARCHAR(100) NOT NULL,
    created_by VARCHAR(40) NOT NULL,
    created_at BIGINT NOT NULL,
    expires_at BIGINT NOT NULL,
    used_at BIGINT NULL,
    revoked_at BIGINT NULL,
    KEY cedulado_codes_event (event_id),
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cedulado_devices (
    id VARCHAR(40) PRIMARY KEY,
    event_id VARCHAR(40) NOT NULL,
    code_id VARCHAR(40) NULL UNIQUE,
    web_user_id VARCHAR(40) NULL,
    web_session_id VARCHAR(40) NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    label VARCHAR(100) NOT NULL,
    created_at BIGINT NOT NULL,
    last_sync BIGINT NOT NULL,
    expires_at BIGINT NOT NULL,
    lease_until BIGINT NOT NULL,
    revoked_at BIGINT NULL,
    KEY cedulado_devices_event (event_id),
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cedulado_downloads (
    token_hash CHAR(64) PRIMARY KEY,
    code_id VARCHAR(40) NOT NULL UNIQUE,
    expires_at BIGINT NOT NULL,
    used_at BIGINT NULL,
    FOREIGN KEY (code_id) REFERENCES cedulado_codes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cedulado_receipts (
    device_id VARCHAR(40) NOT NULL,
    request_id CHAR(36) NOT NULL,
    outcome VARCHAR(50) NOT NULL,
    received_at BIGINT NOT NULL,
    PRIMARY KEY (device_id, request_id),
    FOREIGN KEY (device_id) REFERENCES cedulado_devices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
