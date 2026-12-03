-- Nuevo rol "supervisor" (solo lectura de Tareas/Reservas/Necesidades,
-- controlado a nivel de app) y promoción de "socio" al mismo nivel que
-- "admin" para las acciones de más alto privilegio (gestionar miembros,
-- editar % de participación, distribuir utilidades) — ahora que "socio"
-- es el rol superior y "admin" queda restringido a un subconjunto de
-- menús en la app.

alter type member_role add value if not exists 'supervisor';

-- fn_is_admin_or_socio ya existía (0007) para visibilidad de adjuntos;
-- se reutiliza aquí para las escrituras que antes exigían solo 'admin'.
drop policy if exists organizations_update on organizations;
create policy organizations_update on organizations for update
  using (fn_is_admin_or_socio(id));

drop policy if exists org_members_insert on organization_members;
create policy org_members_insert on organization_members for insert
  with check (fn_is_admin_or_socio(organization_id) or user_id = auth.uid());

drop policy if exists org_members_update on organization_members;
create policy org_members_update on organization_members for update
  using (fn_is_admin_or_socio(organization_id));

drop policy if exists org_members_delete on organization_members;
create policy org_members_delete on organization_members for delete
  using (fn_is_admin_or_socio(organization_id));

drop policy if exists profit_distributions_write on profit_distributions;
create policy profit_distributions_write on profit_distributions for all
  using (fn_is_admin_or_socio(organization_id)) with check (fn_is_admin_or_socio(organization_id));

drop policy if exists profit_distribution_lines_write on profit_distribution_lines;
create policy profit_distribution_lines_write on profit_distribution_lines for all
  using (fn_is_admin_or_socio((select organization_id from profit_distributions where id = profit_distribution_lines.distribution_id)))
  with check (fn_is_admin_or_socio((select organization_id from profit_distributions where id = profit_distribution_lines.distribution_id)));

-- Qué propiedades puede ver un miembro con rol "admin" en Reportes —
-- el rol admin ahora solo ve, dentro de Reportes, las propiedades en las
-- que un socio lo haya agregado explícitamente.
create table if not exists member_properties (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references organization_members(id) on delete cascade,
  property_id uuid not null references properties(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (member_id, property_id)
);

alter table member_properties enable row level security;

create policy member_properties_select on member_properties for select
  using (fn_is_org_member((select organization_id from properties where id = member_properties.property_id)));
create policy member_properties_write on member_properties for all
  using (fn_is_admin_or_socio((select organization_id from properties where id = member_properties.property_id)))
  with check (fn_is_admin_or_socio((select organization_id from properties where id = member_properties.property_id)));

-- IMPORTANTE: quien crea una organización (fn_create_organization) quedaba
-- como 'admin' al 100% — con el nuevo significado de 'admin' (menú
-- restringido), eso dejaría al dueño de la app encerrado fuera de sus
-- propios Gastos/Ingresos/Cuentas/Miembros. El creador de una organización
-- ahora debe quedar como 'socio' (el rol superior, sin restricciones).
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
  values (v_org_id, auth.uid(), 'socio', 100);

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

-- Corrige las membresías ya creadas por este mecanismo: fn_create_organization
-- siempre insertaba al creador con 100% (inviteMember siempre arranca en 0%),
-- así que 'admin' + 100% identifica de forma confiable a quien creó la
-- organización, sin importar cuántos otros miembros tenga.
update organization_members
set role = 'socio'
where role = 'admin'
  and initial_share_percentage = 100;
