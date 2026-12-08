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
