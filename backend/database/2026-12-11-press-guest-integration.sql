-- Run once after the press-registration migration, before publishing the new app.
-- Existing guest records, attendance history and press registrations are preserved.
CREATE TABLE IF NOT EXISTS press_guest_links (
    press_id VARCHAR(40) PRIMARY KEY,
    guest_id VARCHAR(40) NULL,
    INDEX idx_press_guest (guest_id),
    CONSTRAINT fk_press_link_registration FOREIGN KEY (press_id) REFERENCES asistenciaPrensa(id) ON DELETE CASCADE,
    CONSTRAINT fk_press_link_guest FOREIGN KEY (guest_id) REFERENCES guests(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

START TRANSACTION;
INSERT INTO guest_types (id,name,color,sort_order)
SELECT 'gt_press_integration','Prensa','#1d4ed8',100
WHERE NOT EXISTS (SELECT 1 FROM guest_types WHERE name='Prensa');

INSERT INTO guests (id,event_id,guest_type_id,name,document_id,position,institution,email,phone,confirmation,is_walk_in,created_at)
SELECT p.id,p.event_id,t.id,LEFT(CONCAT(p.first_name,' ',p.last_name),180),p.document_id,
       p.press_role,p.media_name,p.email,p.phone,'aceptado',0,p.created_at
FROM asistenciaPrensa p
JOIN guest_types t ON t.name='Prensa'
LEFT JOIN press_guest_links l ON l.press_id=p.id
WHERE l.press_id IS NULL
AND NOT EXISTS (
    SELECT 1 FROM guests g WHERE g.event_id=p.event_id
    AND (g.document_id=p.document_id OR REPLACE(REPLACE(REPLACE(g.document_id,'-',''),' ',''),'.','')=p.document_id)
);

INSERT INTO press_guest_links (press_id,guest_id)
SELECT p.id,(
    SELECT g.id FROM guests g WHERE g.event_id=p.event_id
    AND (g.document_id=p.document_id OR REPLACE(REPLACE(REPLACE(g.document_id,'-',''),' ',''),'.','')=p.document_id)
    ORDER BY (g.id=p.id) DESC,(g.registration_request_hash IS NOT NULL) DESC,g.id LIMIT 1
)
FROM asistenciaPrensa p LEFT JOIN press_guest_links l ON l.press_id=p.id
WHERE l.press_id IS NULL;

UPDATE guests g JOIN press_guest_links l ON l.guest_id=g.id
JOIN asistenciaPrensa p ON p.id=l.press_id
SET g.phone=COALESCE(NULLIF(g.phone,''),p.phone),
    g.email=COALESCE(NULLIF(g.email,''),p.email)
WHERE g.phone IS NULL OR g.phone='' OR g.email IS NULL OR g.email='';

COMMIT;

-- Verify there are no unlinked registrations (deleted guests remain archived).
SELECT COUNT(*) AS press_registrations_without_link
FROM asistenciaPrensa p LEFT JOIN press_guest_links l ON l.press_id=p.id
WHERE l.press_id IS NULL;
