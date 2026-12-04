-- Espejo de 0020 pero para compras: si al registrar una Entrada eliges
-- una cuenta de pago, se crea también el Gasto (y su transacción)
-- correspondiente en Operación, igual que una Venta genera su Ingreso.

alter table inventory_movements add column if not exists expense_id uuid references expenses(id) on delete set null;
