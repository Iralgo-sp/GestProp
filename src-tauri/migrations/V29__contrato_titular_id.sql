ALTER TABLE contrato ADD COLUMN titular_id INTEGER REFERENCES titular(id);

-- Poblar desde datos existentes: titular vigente en la fecha de inicio del contrato
UPDATE contrato SET titular_id = (
    SELECT t.titular_id
    FROM contrato_inmueble ci
    JOIN titularidad t ON t.inmueble_id = ci.inmueble_id
    WHERE ci.contrato_id = contrato.id
      AND ci.es_principal = 1
      AND t.fecha_inicio <= contrato.fecha_inicio
      AND (t.fecha_fin IS NULL OR t.fecha_fin >= contrato.fecha_inicio)
    ORDER BY t.fecha_inicio DESC
    LIMIT 1
);

-- Fallback: si no coincide ninguna titularidad en esa fecha, usar la activa actual
UPDATE contrato SET titular_id = (
    SELECT t.titular_id
    FROM contrato_inmueble ci
    JOIN titularidad t ON t.inmueble_id = ci.inmueble_id
    WHERE ci.contrato_id = contrato.id
      AND ci.es_principal = 1
      AND t.fecha_fin IS NULL
    LIMIT 1
)
WHERE titular_id IS NULL;
