-- Additive migration. Reuses existing events, guests and attendance_logs.
CREATE TABLE IF NOT EXISTS event_access_admissions (
    event_id VARCHAR(40) NOT NULL,
    document_id VARCHAR(11) NOT NULL,
    guest_id VARCHAR(40) NOT NULL,
    admitted_at DATETIME NOT NULL,
    operator_id VARCHAR(40) NOT NULL,
    station VARCHAR(100) NOT NULL,
    PRIMARY KEY (event_id, document_id),
    UNIQUE KEY uq_event_access_guest (guest_id),
    CONSTRAINT fk_event_access_event FOREIGN KEY (event_id) REFERENCES events(id),
    CONSTRAINT fk_event_access_guest FOREIGN KEY (guest_id) REFERENCES guests(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
