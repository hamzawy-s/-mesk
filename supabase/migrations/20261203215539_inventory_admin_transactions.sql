create or replace function private.adjust_mesk_inventory(p_product_id uuid, p_delta integer, p_reason text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
begin
  if (select auth.uid()) is null or not private.has_permission('manage_inventory') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_delta is null or p_delta = 0 or length(trim(coalesce(p_reason,''))) not between 3 and 500 then
    raise exception 'invalid inventory adjustment' using errcode = '22023';
  end if;
  update public.products set available_qty = available_qty + p_delta
  where id = p_product_id and available_qty + p_delta >= reserved_qty;
  if not found then raise exception 'product missing or adjustment violates reserved stock' using errcode = '23514'; end if;
  insert into public.inventory_movements(product_id,movement_type,quantity_delta,note,actor_id)
  values (p_product_id,case when p_delta > 0 then 'RESTOCK' else 'ADJUSTMENT' end,p_delta,trim(p_reason),(select auth.uid()));
end;
$$;
revoke all on function private.adjust_mesk_inventory(uuid,integer,text) from public;
grant execute on function private.adjust_mesk_inventory(uuid,integer,text) to authenticated;
create or replace function public.adjust_mesk_inventory(p_product_id uuid,p_delta integer,p_reason text)
returns void language sql security invoker set search_path = pg_catalog, public, private
as $$ select private.adjust_mesk_inventory($1,$2,$3); $$;
revoke all on function public.adjust_mesk_inventory(uuid,integer,text) from public;
grant execute on function public.adjust_mesk_inventory(uuid,integer,text) to authenticated;

create or replace function private.release_expired_mesk_reservations()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
  cutoff_hours integer;
  target record;
  released integer := 0;
begin
  if (select auth.uid()) is null or not private.has_permission('manage_inventory') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select greatest(1,coalesce((value->>'reservationExpiryHours')::integer,48)) into cutoff_hours
  from public.site_settings where key='global';
  cutoff_hours := coalesce(cutoff_hours,48);
  for target in select id from public.orders where status='AWAITING_PAYMENT' and created_at < now() - make_interval(hours => cutoff_hours) for update
  loop
    perform private.update_mesk_order_status(target.id,'CANCELLED','انتهت مهلة حجز المخزون.',null);
    released := released + 1;
  end loop;
  return released;
end;
$$;
revoke all on function private.release_expired_mesk_reservations() from public;
grant execute on function private.release_expired_mesk_reservations() to authenticated;
create or replace function public.release_expired_mesk_reservations()
returns integer language sql security invoker set search_path = pg_catalog, public, private
as $$ select private.release_expired_mesk_reservations(); $$;
revoke all on function public.release_expired_mesk_reservations() from public;
grant execute on function public.release_expired_mesk_reservations() to authenticated;
