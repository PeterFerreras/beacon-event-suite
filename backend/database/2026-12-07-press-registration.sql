CREATE TABLE IF NOT EXISTS asistenciaPrensa (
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
