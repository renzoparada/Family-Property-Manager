-- 1) Gastos operativos vs. de inversión/mejora: para poder calcular una
--    "utilidad operativa" limpia (la que se reparte) sin que compras de
--    herramientas, reparaciones grandes o mejoras la distorsionen.
-- 2) Cuentas de capital: una cuenta marcada como capital queda fuera de
--    los selectores de Gastos/Ingresos (nadie gasta de ahí sin querer) y
--    se muestra aparte en el Panel como "capital resguardado", separado
--    del fondo operativo que sí sube y baja con el día a día.
-- 3) Quién autoriza una baja de inventario (uso interno o vencimiento),
--    trazabilidad que pedía el control de restaurante.

create type expense_type as enum ('operativo', 'inversion');

alter table expenses add column if not exists expense_type expense_type not null default 'operativo';

alter table accounts add column if not exists is_capital boolean not null default false;

alter table inventory_movements add column if not exists authorized_by uuid references auth.users(id);
