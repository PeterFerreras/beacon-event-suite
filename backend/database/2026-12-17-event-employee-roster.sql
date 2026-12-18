CREATE TABLE IF NOT EXISTS event_employee_roster (
    guest_id VARCHAR(40) PRIMARY KEY,
    direction VARCHAR(190) NULL,
    department VARCHAR(190) NULL,
    CONSTRAINT fk_employee_roster_guest FOREIGN KEY (guest_id) REFERENCES guests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
