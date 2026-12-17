-- Apply after 2026-12-11-press-guest-integration.sql, before deployment.
-- New nullable fields preserve existing records and never assign an unknown operator.
-- Execute once on existing databases. New installations already include these fields.
ALTER TABLE guests ADD COLUMN registered_by_id VARCHAR(40) NULL, ADD COLUMN registered_by_name VARCHAR(160) NULL;
ALTER TABLE visits ADD COLUMN registered_by_id VARCHAR(40) NULL, ADD COLUMN registered_by_name VARCHAR(160) NULL;
ALTER TABLE attendance_logs ADD COLUMN registered_by_id VARCHAR(40) NULL, ADD COLUMN registered_by_name VARCHAR(160) NULL;

-- Only sources demonstrable from the existing data are labeled.
UPDATE guests SET registered_by_name='Formulario público' WHERE registration_request_hash IS NOT NULL AND registered_by_name IS NULL;
UPDATE guests g JOIN press_guest_links l ON l.guest_id=g.id AND l.press_id=g.id
SET g.registered_by_name='Formulario de prensa' WHERE g.registered_by_name IS NULL;

-- Recover party admission operators only where the original audit identifies them.
UPDATE attendance_logs a JOIN party_admissions pa ON pa.guest_id=a.guest_id AND pa.admitted_at=a.happened_at
LEFT JOIN users u ON u.id=pa.operator_id
SET a.registered_by_id=pa.operator_id,a.registered_by_name=u.name
WHERE a.action='entrada' AND a.registered_by_id IS NULL;
