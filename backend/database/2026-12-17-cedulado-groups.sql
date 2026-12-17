CREATE TABLE IF NOT EXISTS cedulado_groups (
    id VARCHAR(40) PRIMARY KEY,
    event_id VARCHAR(40) NOT NULL,
    invite_hash CHAR(64) NOT NULL UNIQUE,
    access_hash CHAR(64) NOT NULL,
    label VARCHAR(75) NOT NULL,
    seat_limit SMALLINT UNSIGNED NULL,
    activation_starts_at BIGINT NOT NULL,
    expires_at BIGINT NOT NULL,
    revoked_at BIGINT NULL,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cedulado_group_claims (
    group_id VARCHAR(40) NOT NULL,
    claim_hash CHAR(64) NOT NULL,
    activation_code_id VARCHAR(40) NOT NULL UNIQUE,
    download_code_id VARCHAR(40) NOT NULL UNIQUE,
    PRIMARY KEY (group_id, claim_hash),
    FOREIGN KEY (group_id) REFERENCES cedulado_groups(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
