-- ============================================================
-- V15 · Histórico de ingresos y gastos del inmueble, anteriores
--        a darlo de alta en la app — necesario para calcular bien
--        la rentabilidad de inmuebles que llevan tiempo alquilados
-- ============================================================

PRAGMA foreign_keys = ON;

ALTER TABLE inmueble ADD COLUMN historico_ingresos INTEGER; -- céntimos
ALTER TABLE inmueble ADD COLUMN historico_gastos   INTEGER; -- céntimos
