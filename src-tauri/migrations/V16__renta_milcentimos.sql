-- Ampliar precisión de importes de renta de céntimos (1/100 €) a milcéntimos
-- (1/1000 €) para soportar 3 decimales en los precios de alquiler.
-- Se multiplica por 10: €833,33 → 83333 céntimos → 833330 milcéntimos.
UPDATE contrato_condicion  SET importe             = importe             * 10 WHERE concepto = 'renta';
UPDATE contrato_inmueble   SET importe             = importe             * 10 WHERE importe IS NOT NULL;
UPDATE revision_renta      SET importe_propuesto   = importe_propuesto   * 10 WHERE importe_propuesto IS NOT NULL;
UPDATE revision_renta      SET importe_confirmado  = importe_confirmado  * 10 WHERE importe_confirmado IS NOT NULL;
