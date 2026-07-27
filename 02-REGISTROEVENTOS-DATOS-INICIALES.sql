SET NAMES utf8mb4;

INSERT INTO settings (setting_key, setting_value) VALUES
('institution_name','Institucion Costa del Faro'),
('timezone','America/Santo_Domingo'),
('language','es'),
('label_size','101.6x50.8'),
('default_printer','2 Connect'),
('include_qr','1'),
('include_photo','0');

-- Usuario inicial:
-- correo: admin@costadelfaro.local
-- contraseña temporal: 123
-- Cambie la contraseña desde la pantalla Usuarios después del primer acceso.
INSERT INTO users (id, name, role, email, password_hash, active)
VALUES (
  'u_admin',
  'Administrador',
  'Administrador',
  'admin@costadelfaro.local',
  '$2y$10$FWNYH268t3RTNbZdyrZGlOrRFVJhpoNiD4yg2pSRRdfJYSdmdLogW',
  1
);

INSERT INTO user_event_scope (user_id, access_all)
VALUES ('u_admin', 1);

INSERT INTO guest_types (id, name, color, sort_order) VALUES
('gt_vip','VIP','#b7791f',10),
('gt_estandar','Estandar','#1d4ed8',20),
('gt_prensa','Prensa','#047857',30),
('gt_protocolo','Protocolo','#7c3aed',40),
('gt_director','Director (a)','#0f766e',50),
('gt_regidor','Regidor (a)','#be123c',60),
('gt_oferente','Oferente','#a16207',70),
('gt_junta_vecinos','Junta de vecinos','#0369a1',80);
