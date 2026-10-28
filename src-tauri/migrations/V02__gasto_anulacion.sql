-- Permite anular un gasto (igual que cobro/pago) antes de poder eliminarlo
-- definitivamente. `estado='anulado'` ya estaba admitido en el CHECK de
-- `gasto` desde V01, pero no existía ningún comando que lo usara.
ALTER TABLE gasto ADD COLUMN motivo_anulacion TEXT;
