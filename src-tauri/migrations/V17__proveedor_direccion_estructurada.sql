-- Dirección estructurada para proveedores (cp, municipio, provincia)
ALTER TABLE proveedor ADD COLUMN cp        TEXT;
ALTER TABLE proveedor ADD COLUMN municipio TEXT;
ALTER TABLE proveedor ADD COLUMN provincia TEXT;
