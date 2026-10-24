ALTER TABLE contrato ADD COLUMN cuenta_ingresos_id INTEGER REFERENCES cuenta_contable(id);
