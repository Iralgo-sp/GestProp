-- Líneas de detalle por gasto (multi-IVA)
CREATE TABLE gasto_linea (
    id        INTEGER PRIMARY KEY,
    gasto_id  INTEGER NOT NULL REFERENCES gasto(id) ON DELETE CASCADE,
    concepto  TEXT,
    base      INTEGER NOT NULL DEFAULT 0,    -- céntimos
    tipo_iva  INTEGER NOT NULL DEFAULT 0,    -- centésimas (2100 = 21 %)
    cuota_iva INTEGER NOT NULL DEFAULT 0,    -- céntimos calculado
    posicion  INTEGER NOT NULL DEFAULT 0
);
