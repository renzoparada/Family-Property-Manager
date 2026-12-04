-- Registrar una "Venta" en Inventario solo descontaba stock — el dinero
-- había que cargarlo aparte en Operación → Ingresos. Ahora una venta de
-- inventario crea también su Ingreso (cantidad × precio de venta) y la
-- transacción correspondiente, en un solo paso.

alter table inventory_movements add column if not exists account_id uuid references accounts(id);
alter table inventory_movements add column if not exists income_id uuid references incomes(id) on delete set null;
