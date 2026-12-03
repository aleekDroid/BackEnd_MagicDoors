-- ============================================================
-- Magic Doors — Patch: Hardware flag + address cleanup
-- Run AFTER migration_v2_cloud.sql has been applied.
--
--   psql -U postgres -d magic_doors -f alter_add_hardware.sql
-- ============================================================

-- 1. Add hardware flag column
ALTER TABLE aulas ADD COLUMN IF NOT EXISTS tiene_hardware_fisico BOOLEAN DEFAULT false;

-- 2. Mark 3 aulas with real hardware (2 in Edificio K, 1 in Edificio A)
UPDATE aulas SET tiene_hardware_fisico = true
WHERE (nombre = 'A-101' AND edificio_id = (SELECT id FROM edificios WHERE codigo = 'K'))
   OR (nombre = 'A-102' AND edificio_id = (SELECT id FROM edificios WHERE codigo = 'K'))
   OR (nombre = 'A-201' AND edificio_id = (SELECT id FROM edificios WHERE codigo = 'A'));

-- 3. Fix building addresses (use neutral campus names)
UPDATE edificios SET direccion = 'Campus Norte'     WHERE codigo = 'K';
UPDATE edificios SET direccion = 'Campus Principal'  WHERE codigo = 'A';
UPDATE edificios SET direccion = 'Campus Sur'        WHERE codigo = 'C';
