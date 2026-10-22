-- ============================================================
-- V26 · Vincular cada cuenta bancaria con su cuenta contable de tesorería
-- ============================================================
-- Permite tener varias subcuentas 572.x (una por banco) y que el asiento
-- de un cobro/pago use la cuenta contable real de la cuenta bancaria
-- elegida, en vez de caer siempre en el 572 genérico.

ALTER TABLE cuenta_bancaria ADD COLUMN cuenta_contable_id INTEGER REFERENCES cuenta_contable(id);

-- Qué cuenta bancaria propia recibió/pagó el dinero de un cobro/pago
-- concreto (solo informativo + para resolver la cuenta contable del
-- asiento; "efectivo" no usa ninguna).
ALTER TABLE cobro ADD COLUMN cuenta_bancaria_id INTEGER REFERENCES cuenta_bancaria(id);
ALTER TABLE pago  ADD COLUMN cuenta_bancaria_id INTEGER REFERENCES cuenta_bancaria(id);
