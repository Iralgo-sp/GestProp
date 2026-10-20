-- Carpeta personalizada donde se guardan los PDF de facturas de este
-- titular. Si es NULL, se usa la carpeta por defecto dentro de los datos
-- de la aplicación (<datos_app>/facturas/<codigo_titular>/).
ALTER TABLE titular ADD COLUMN carpeta_documentos TEXT;
