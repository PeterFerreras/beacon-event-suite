CREATE TABLE IF NOT EXISTS party_sessions (
    session_id VARCHAR(40) PRIMARY KEY,
    campaign_id VARCHAR(40) NOT NULL,
    CONSTRAINT fk_party_session FOREIGN KEY (session_id) REFERENCES event_sessions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS party_invites (
    campaign_id VARCHAR(40) NOT NULL,
    document_id VARCHAR(11) NOT NULL,
    session_id VARCHAR(40) NOT NULL,
    guest_id VARCHAR(40) NOT NULL UNIQUE,
    PRIMARY KEY (campaign_id, document_id),
    CONSTRAINT fk_party_invite_session FOREIGN KEY (session_id) REFERENCES party_sessions(session_id),
    CONSTRAINT fk_party_invite_guest FOREIGN KEY (guest_id) REFERENCES guests(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS party_admissions (
    guest_id VARCHAR(40) PRIMARY KEY,
    admitted_at DATETIME NOT NULL,
    operator_id VARCHAR(40) NOT NULL,
    station VARCHAR(100) NOT NULL,
    exception_reason VARCHAR(255) NULL,
    CONSTRAINT fk_party_admission_guest FOREIGN KEY (guest_id) REFERENCES party_invites(guest_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
