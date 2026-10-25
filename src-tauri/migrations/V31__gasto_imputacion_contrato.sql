-- V31 · contrato_id en gasto_imputacion
-- Al registrar un gasto imputado a un inmueble se guarda automáticamente
-- el contrato vigente en ese inmueble en la fecha del gasto, para poder
-- filtrar gastos por período contractual en el histórico.

PRAGMA foreign_keys = ON;

ALTER TABLE gasto_imputacion ADD COLUMN contrato_id INTEGER REFERENCES contrato(id);
