-- Control de inventario de insumos a la venta (alimentos y bebidas):
-- catálogo de productos + un libro de movimientos para saber cuánto
-- queda en stock, qué rota más (se vende más) o menos, y por qué salió
-- cada unidad — venta, uso interno (administrativo/comercial) o
-- vencimiento, cada uno trackeable por separado. Deliberadamente no
-- toca Gastos/Ingresos/transacciones — es un control de cantidades, no
-- un libro contable; la compra de insumos y la venta siguen
-- registrándose aparte como Gasto/Ingreso con el monto real.

create type inventory_movement_type as enum ('entrada', 'venta', 'uso_interno', 'vencimiento');

create table inventory_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table inventory_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  property_id uuid not null references properties(id) on delete cascade,
  category_id uuid references inventory_categories(id),
  name text not null,
  unit text not null default 'unidad',
  cost_price numeric(14,2),
  sale_price numeric(14,2),
  min_stock numeric(14,3),
  notes text,
  is_active boolean not null default true,
  discontinued_at date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index on inventory_items (organization_id);
create index on inventory_items (property_id);

create table inventory_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  item_id uuid not null references inventory_items(id) on delete cascade,
  movement_type inventory_movement_type not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_cost numeric(14,2),
  date date not null default current_date,
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index on inventory_movements (organization_id);
create index on inventory_movements (item_id);

create trigger trg_inventory_items_updated_at before update on inventory_items
  for each row execute function fn_set_updated_at();

alter table inventory_categories enable row level security;
alter table inventory_items enable row level security;
alter table inventory_movements enable row level security;

create policy inventory_categories_select on inventory_categories for select
  using (fn_is_org_member(organization_id));
create policy inventory_categories_write on inventory_categories for all
  using (fn_can_write(organization_id)) with check (fn_can_write(organization_id));

create policy inventory_items_select on inventory_items for select using (fn_is_org_member(organization_id));
create policy inventory_items_write on inventory_items for all
  using (fn_can_write(organization_id)) with check (fn_can_write(organization_id));

create policy inventory_movements_select on inventory_movements for select
  using (fn_is_org_member(organization_id));
create policy inventory_movements_write on inventory_movements for all
  using (fn_can_write(organization_id)) with check (fn_can_write(organization_id));

create trigger trg_audit_inventory_items after insert or update or delete on inventory_items
  for each row execute function fn_audit_log();
create trigger trg_audit_inventory_movements after insert or update or delete on inventory_movements
  for each row execute function fn_audit_log();

create or replace function fn_seed_inventory_categories(p_organization_id uuid) returns void as $$
begin
  insert into inventory_categories (organization_id, name) values
    (p_organization_id, 'Alimentos'),
    (p_organization_id, 'Bebidas'),
    (p_organization_id, 'Desechables'),
    (p_organization_id, 'Otros')
  on conflict (organization_id, name) do nothing;
end;
$$ language plpgsql security definer set search_path = public;

-- Backfill existing organizations.
do $$
declare
  org record;
begin
  for org in select id from organizations loop
    perform fn_seed_inventory_categories(org.id);
  end loop;
end $$;

-- New organizations get Inventario categories seeded from day one too.
create or replace function fn_create_organization(
  p_org_name text,
  p_property_name text default null
) returns uuid as $$
declare
  v_org_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  insert into organizations (name) values (p_org_name) returning id into v_org_id;

  insert into organization_members (organization_id, user_id, role, initial_share_percentage)
  values (v_org_id, auth.uid(), 'admin', 100);

  perform fn_seed_expense_categories(v_org_id);
  perform fn_seed_income_categories(v_org_id);
  perform fn_seed_inventory_categories(v_org_id);

  insert into accounts (organization_id, type, name, opening_balance)
  values (v_org_id, 'caja', 'Caja General', 0);

  if p_property_name is not null and length(trim(p_property_name)) > 0 then
    insert into properties (organization_id, name) values (v_org_id, p_property_name);
  end if;

  return v_org_id;
end;
$$ language plpgsql security definer set search_path = public;
