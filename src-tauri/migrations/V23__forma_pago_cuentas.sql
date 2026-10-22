-- ============================================================
-- V23 · Forma de pago de arrendatarios y proveedores, con la cuenta
-- bancaria propia asociada cuando el medio la requiere.
-- ============================================================
-- Arrendatario (nos paga a nosotros):
--   - recibo       → necesitamos SU iban (domiciliamos en su cuenta)
--   - transferencia → indicamos UNA DE NUESTRAS cuentas (adonde nos ingresa)
--   - pagaré / efectivo → ninguna cuenta
-- Proveedor (le pagamos nosotros) ya tenía `forma_pago` e `iban` (V04):
--   - recibo       → indicamos UNA DE NUESTRAS cuentas (de donde nos cobra)
--   - transferencia / pagaré → usamos SU iban (ya existente)
--   - efectivo → ninguna cuenta

ALTER TABLE arrendatario ADD COLUMN forma_pago TEXT NOT NULL DEFAULT 'transferencia';
ALTER TABLE arrendatario ADD COLUMN iban TEXT;

-- Cuenta bancaria propia (del titular) a usar al cobrar de este
-- arrendatario por transferencia.
CREATE TABLE arrendatario_cuenta_bancaria (
    id                 INTEGER PRIMARY KEY,
    arrendatario_id    INTEGER NOT NULL REFERENCES arrendatario(id),
    titular_id         INTEGER NOT NULL REFERENCES titular(id),
    cuenta_bancaria_id INTEGER NOT NULL REFERENCES cuenta_bancaria(id),
    UNIQUE (arrendatario_id, titular_id)
);

-- Cuenta bancaria propia (del titular) de la que este proveedor nos
-- cobra por recibo/domiciliación.
CREATE TABLE proveedor_cuenta_bancaria (
    id                 INTEGER PRIMARY KEY,
    proveedor_id       INTEGER NOT NULL REFERENCES proveedor(id),
    titular_id         INTEGER NOT NULL REFERENCES titular(id),
    cuenta_bancaria_id INTEGER NOT NULL REFERENCES cuenta_bancaria(id),
    UNIQUE (proveedor_id, titular_id)
);
