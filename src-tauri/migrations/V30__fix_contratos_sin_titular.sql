-- Contratos que quedaron sin titular_id tras V29 (titularidad no encontrada)
-- Se asignan al titular TIT-0002 según indicación manual
UPDATE contrato
SET titular_id = (SELECT id FROM titular WHERE codigo = 'TIT-0002')
WHERE titular_id IS NULL;
