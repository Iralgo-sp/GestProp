-- Categorías predefinidas de gasto para clasificar facturas de proveedores.
INSERT OR IGNORE INTO categoria (tipo, codigo, nombre, activa, orden) VALUES
    ('gasto', 'COMUNIDAD',    'Comunidad de propietarios', 1, 10),
    ('gasto', 'IBI',          'IBI y tasas municipales',   1, 20),
    ('gasto', 'SEGURO',       'Seguros',                   1, 30),
    ('gasto', 'MANTENIMIENTO','Mantenimiento y reparaciones', 1, 40),
    ('gasto', 'SUMINISTROS',  'Suministros',               1, 50),
    ('gasto', 'GESTION',      'Gestión y administración',  1, 60),
    ('gasto', 'REFORMA',      'Obras y reformas',          1, 70),
    ('gasto', 'FINANCIERO',   'Gastos financieros',        1, 80),
    ('gasto', 'FISCAL',       'Gastos fiscales y legales', 1, 90),
    ('gasto', 'OTROS',        'Otros gastos',              1, 100);
