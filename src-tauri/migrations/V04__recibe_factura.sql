ALTER TABLE arrendatario ADD COLUMN recibe_factura INTEGER NOT NULL DEFAULT 1 CHECK (recibe_factura IN (0,1));
