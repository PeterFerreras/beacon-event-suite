ALTER TABLE events ADD COLUMN public_registration MEDIUMTEXT NULL;

ALTER TABLE guests
  ADD COLUMN phone VARCHAR(50) NULL,
  ADD COLUMN province VARCHAR(100) NULL,
  ADD COLUMN sector VARCHAR(100) NULL,
  ADD COLUMN pass_code CHAR(32) NULL,
  ADD COLUMN registration_request_hash CHAR(64) NULL,
  ADD UNIQUE INDEX uq_guests_pass_code (pass_code);

ALTER TABLE attendance_logs
  ADD COLUMN attendance_date DATE NULL,
  ADD INDEX idx_attendance_guest_date (guest_id, attendance_date);
