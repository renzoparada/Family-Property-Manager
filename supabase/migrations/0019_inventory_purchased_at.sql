-- La fecha "de alta" de un insumo usaba created_at (cuándo se cargó el
-- registro en el sistema), no la fecha real de compra — no se podía
-- cargar un insumo hoy con fecha de compra de hace unos días.

alter table inventory_items add column if not exists purchased_at date not null default current_date;
