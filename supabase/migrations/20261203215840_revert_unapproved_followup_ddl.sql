-- Transactional storefront operations. Public RPC wrappers run as invokers;
-- privileged work is confined to private SECURITY DEFINER functions.

create or replace function private.create_mesk_order(
  p_idempotency_key uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_alt_phone text,
  p_governorate text,
  p_city text,
  p_address_line text,
  p_building_number text,
  p_floor_apartment text,
  p_delivery_instructions text,
  p_customer_note text,
  p_shipping_zone_id uuid,
  p_coupon_code text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
  caller_id uuid := (select auth.uid());
  order_row public.orders%rowtype;
  product_row public.products%rowtype;
  variant_row public.product_variants%rowtype;
  zone_row public.shipping_zones%rowtype;
  coupon_row public.discounts%rowtype;
  item jsonb;
  product_key uuid;
  variant_key uuid;
  qty integer;
  item_count integer;
  subtotal_value numeric(12,2) := 0;
  qualifying_subtotal numeric(12,2) := 0;
  discount_value numeric(12,2) := 0;
  shipping_value numeric(12,2);
  total_value numeric(12,2);
  unit_value numeric(12,2);
  original_value numeric(12,2);
  line_value numeric(12,2);
  lines jsonb := '[]'::jsonb;
  customer_phone_value text;
  order_prefix text := 'MESK';
  order_number_value text;
  settings_value jsonb;
  existing_order public.orders%rowtype;
begin
  if p_idempotency_key is null then
    raise exception 'idempotency key is required' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_customer_name,''))) not between 3 and 160
     or length(trim(coalesce(p_governorate,''))) not between 1 and 120
     or length(trim(coalesce(p_city,''))) not between 1 and 160
     or length(trim(coalesce(p_address_line,''))) not between 5 and 800
     or jsonb_typeof(p_items) <> 'array' then
    raise exception 'invalid checkout details' using errcode = '22023';
  end if;
  customer_phone_value := regexp_replace(coalesce(p_customer_phone,''), '[^0-9]', '', 'g');
  if customer_phone_value !~ '^01[0125][0-9]{8}$' then
    raise exception 'invalid Egyptian phone number' using errcode = '22023';
  end if;
  if length(coalesce(p_customer_note,'')) > 2000
     or length(coalesce(p_delivery_instructions,'')) > 1000 then
    raise exception 'checkout note is too long' using errcode = '22023';
  end if;
  item_count := jsonb_array_length(p_items);
  if item_count < 1 or item_count > 50 then
    raise exception 'invalid item count' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_items) as e(value)
    group by e.value->>'productId', coalesce(e.value->>'variantId',''), coalesce(e.value->>'selectedColor',''), coalesce(e.value->>'selectedSize','')
    having count(*) > 1
  ) then
    raise exception 'duplicate cart lines are not allowed' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as e(value)
    where coalesce((e.value->>'quantity')::integer, 0) < 1 or (e.value->>'quantity')::integer > 50
  ) then
    raise exception 'invalid item quantity' using errcode = '22023';
  end if;

  -- Replay only when the phone and authenticated owner match the original request.
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  select * into existing_order from public.orders where idempotency_key = p_idempotency_key;
  if found then
    if existing_order.customer_phone <> customer_phone_value
       or (existing_order.customer_id is not null and existing_order.customer_id is distinct from caller_id)
       or (existing_order.customer_id is null and caller_id is not null) then
      raise exception 'idempotency key already belongs to another order' using errcode = '42501';
    end if;
    return jsonb_build_object(
      'id', existing_order.id, 'orderNumber', existing_order.order_number,
      'customerId', existing_order.customer_id, 'customerName', existing_order.customer_name,
      'phone', existing_order.customer_phone, 'subtotal', existing_order.subtotal,
      'discountAmount', existing_order.discount_amount, 'shippingFee', existing_order.shipping_fee,
      'totalAmount', existing_order.total_amount, 'status', existing_order.status,
      'paymentStatus', existing_order.payment_status, 'createdAt', existing_order.created_at,
      'updatedAt', existing_order.updated_at,
      'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', oi.id, 'productId', oi.product_id, 'productName', oi.product_name,
        'productSku', oi.sku, 'productImage', oi.image_url,
        'selectedColor', oi.selected_options->>'color', 'selectedSize', oi.selected_options->>'size',
        'quantity', oi.quantity, 'unitPrice', oi.unit_price, 'lineTotal', oi.line_total
      ) order by oi.created_at) from public.order_items oi where oi.order_id = existing_order.id), '[]'::jsonb)
    );
  end if;

  select * into zone_row from public.shipping_zones
  where id = p_shipping_zone_id and is_active and governorate = trim(p_governorate)
  for share;
  if not found then
    raise exception 'shipping zone is unavailable' using errcode = '22023';
  end if;
  shipping_value := zone_row.fee;

  -- Lock catalog rows in a stable order, reprice from the database, and reserve stock.
  for item in
    select e.value from jsonb_array_elements(p_items) as e(value)
    order by e.value->>'productId', coalesce(e.value->>'variantId',''), coalesce(e.value->>'selectedColor',''), coalesce(e.value->>'selectedSize','')
  loop
    product_key := (item->>'productId')::uuid;
    qty := (item->>'quantity')::integer;
    variant_key := nullif(item->>'variantId','')::uuid;
    select * into product_row from public.products where id = product_key and is_active for update;
    if not found then
      raise exception 'a product is unavailable' using errcode = 'P0002';
    end if;

    if variant_key is null and (coalesce(item->>'selectedColor','') <> '' or coalesce(item->>'selectedSize','') <> '') then
      select v.id into variant_key from public.product_variants v
      where v.product_id = product_key and v.is_active
        and coalesce(v.options->>'color','') = coalesce(item->>'selectedColor','')
        and coalesce(v.options->>'size','') = coalesce(item->>'selectedSize','')
      order by v.id limit 1;
    end if;
    if variant_key is not null then
      select * into variant_row from public.product_variants
      where id = variant_key and product_id = product_key and is_active for update;
      if not found then raise exception 'selected product option is unavailable' using errcode = '22023'; end if;
      if variant_row.available_qty - variant_row.reserved_qty < qty then
        raise exception 'insufficient stock for selected option' using errcode = '23514';
      end if;
      update public.product_variants set reserved_qty = reserved_qty + qty where id = variant_key;
      unit_value := coalesce(product_row.discount_price, product_row.price) + variant_row.price_delta;
      original_value := product_row.price + variant_row.price_delta;
    else
      if product_row.available_qty - product_row.reserved_qty < qty then
        raise exception 'insufficient stock' using errcode = '23514';
      end if;
      update public.products set reserved_qty = reserved_qty + qty where id = product_key;
      unit_value := coalesce(product_row.discount_price, product_row.price);
      original_value := product_row.price;
    end if;
    if unit_value < 0 then raise exception 'invalid product price' using errcode = '22023'; end if;
    line_value := unit_value * qty;
    subtotal_value := subtotal_value + line_value;
    lines := lines || jsonb_build_array(jsonb_build_object(
      'product_id', product_key, 'variant_id', variant_key,
      'product_name', product_row.name, 'sku', coalesce(product_row.sku,''),
      'image_url', (select pi.url from public.product_images pi where pi.product_id = product_key order by pi.is_primary desc, pi.sort_order limit 1),
      'selected_options', jsonb_build_object('color', coalesce(item->>'selectedColor',''), 'size', coalesce(item->>'selectedSize','')),
      'unit_price', unit_value, 'original_unit_price', original_value, 'quantity', qty, 'line_total', line_value,
      'category_id', product_row.category_id, 'discount_eligible', (product_row.discount_price is null)
    ));
    insert into public.inventory_movements(product_id, variant_id, movement_type, quantity_delta, note, actor_id)
    values (product_key, variant_key, 'RESERVATION', -qty, 'Checkout stock reservation', caller_id);
  end loop;

  if coalesce(trim(p_coupon_code),'') <> '' then
    select * into coupon_row from public.discounts
    where upper(code) = upper(trim(p_coupon_code)) and is_active
      and (starts_at is null or starts_at <= now()) and (expires_at is null or expires_at > now())
    for update;
    if not found then raise exception 'coupon is invalid or expired' using errcode = '22023'; end if;
    if coupon_row.max_uses is not null and coupon_row.used_count >= coupon_row.max_uses then
      raise exception 'coupon usage limit has been reached' using errcode = '22023';
    end if;
    select coalesce(sum((e.value->>'line_total')::numeric),0) into qualifying_subtotal
    from jsonb_array_elements(lines) as e(value)
    where (coupon_row.product_id is null or (e.value->>'product_id')::uuid = coupon_row.product_id)
      and (coupon_row.category_id is null or (e.value->>'category_id')::uuid = coupon_row.category_id);
    if qualifying_subtotal <= 0 or subtotal_value < coupon_row.min_order_amount then
      raise exception 'coupon conditions are not met' using errcode = '22023';
    end if;
    if coupon_row.discount_type = 'PERCENTAGE' then
      discount_value := round(qualifying_subtotal * coupon_row.value / 100, 2);
    else
      discount_value := least(qualifying_subtotal, coupon_row.value);
    end if;
    update public.discounts set used_count = used_count + 1 where id = coupon_row.id;
  end if;

  if not exists (select 1 from public.shipping_settings where id) then
    raise exception 'shipping settings are not configured' using errcode = '22023';
  end if;
  if exists (select 1 from public.shipping_settings where id and free_shipping_threshold is not null and subtotal_value >= free_shipping_threshold) then
    shipping_value := 0;
  end if;
  total_value := subtotal_value - discount_value + shipping_value;

  select value into settings_value from public.site_settings where key = 'global' and is_public;
  order_prefix := coalesce(nullif(settings_value->>'orderPrefix',''), 'MESK');
  order_number_value := order_prefix || '-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.mesk_order_number_seq')::text, 6, '0');

  insert into public.orders (
    order_number,idempotency_key,customer_id,customer_name,customer_phone,customer_email,
    shipping_address,shipping_zone_id,shipping_fee,subtotal,discount_amount,total_amount,
    status,payment_status,expected_delivery_min_days,expected_delivery_max_days,customer_note
  ) values (
    order_number_value,p_idempotency_key,caller_id,trim(p_customer_name),customer_phone_value,nullif(trim(coalesce(p_customer_email,'')),''),
    jsonb_build_object('recipientName',trim(p_customer_name),'phone',customer_phone_value,'altPhone',regexp_replace(coalesce(p_alt_phone,''),'[^0-9]','','g'),
      'governorate',trim(p_governorate),'city',trim(p_city),'address',trim(p_address_line),'buildingNumber',coalesce(p_building_number,''),
      'floorApartment',coalesce(p_floor_apartment,''),'deliveryInstructions',coalesce(p_delivery_instructions,'')),
    zone_row.id,shipping_value,subtotal_value,discount_value,total_value,'AWAITING_PAYMENT','UNPAID',
    zone_row.estimate_min_days,zone_row.estimate_max_days,nullif(trim(coalesce(p_customer_note,'')),'')
  ) returning * into order_row;

  insert into public.order_items(order_id,product_id,variant_id,product_name,sku,selected_options,image_url,unit_price,quantity,line_total)
  select order_row.id, (e.value->>'product_id')::uuid, nullif(e.value->>'variant_id','')::uuid, e.value->>'product_name', nullif(e.value->>'sku',''),
    e.value->'selected_options', e.value->>'image_url', (e.value->>'unit_price')::numeric, (e.value->>'quantity')::integer, (e.value->>'line_total')::numeric
  from jsonb_array_elements(lines) as e(value);
  insert into public.payments(order_id,method,status,amount) values (order_row.id,'MESSENGER_MANUAL','UNPAID',total_value);
  insert into public.order_status_history(order_id,previous_status,new_status,note,actor_id)
  values (order_row.id,null,'AWAITING_PAYMENT','تم استلام الطلب وبانتظار إتمام الدفع عبر ماسنجر.',caller_id);
  insert into public.notifications(customer_id,title,body)
  select caller_id,'تم تسجيل الطلب '||order_number_value,'طلبكِ بانتظار إتمام الدفع عبر ماسنجر.' where caller_id is not null;

  return jsonb_build_object(
    'id',order_row.id,'orderNumber',order_row.order_number,'customerId',order_row.customer_id,
    'customerName',order_row.customer_name,'phone',order_row.customer_phone,'subtotal',order_row.subtotal,
    'discountAmount',order_row.discount_amount,'shippingFee',order_row.shipping_fee,'totalAmount',order_row.total_amount,
    'status',order_row.status,'paymentStatus',order_row.payment_status,'createdAt',order_row.created_at,'updatedAt',order_row.updated_at,
    'items',coalesce((select jsonb_agg(jsonb_build_object('id',oi.id,'productId',oi.product_id,'productName',oi.product_name,
      'productSku',oi.sku,'productImage',oi.image_url,'selectedColor',oi.selected_options->>'color','selectedSize',oi.selected_options->>'size',
      'quantity',oi.quantity,'unitPrice',oi.unit_price,'lineTotal',oi.line_total) order by oi.created_at)
      from public.order_items oi where oi.order_id=order_row.id),'[]'::jsonb)
  );
end;
$$;
revoke all on function private.create_mesk_order(uuid,text,text,text,text,text,text,text,text,text,text,text,uuid,text,jsonb) from public;
grant execute on function private.create_mesk_order(uuid,text,text,text,text,text,text,text,text,text,text,text,uuid,text,jsonb) to anon, authenticated;

create or replace function public.create_mesk_order(
  p_idempotency_key uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_alt_phone text,
  p_governorate text,
  p_city text,
  p_address_line text,
  p_building_number text,
  p_floor_apartment text,
  p_delivery_instructions text,
  p_customer_note text,
  p_shipping_zone_id uuid,
  p_coupon_code text,
  p_items jsonb
)
returns jsonb
language sql
security invoker
set search_path = pg_catalog, public, private
as $$
  select private.create_mesk_order($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15);
$$;
revoke all on function public.create_mesk_order(uuid,text,text,text,text,text,text,text,text,text,text,text,uuid,text,jsonb) from public;
grant execute on function public.create_mesk_order(uuid,text,text,text,text,text,text,text,text,text,text,text,uuid,text,jsonb) to anon, authenticated;

create or replace function private.track_mesk_order(p_order_number text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
  order_row public.orders%rowtype;
  phone_value text := regexp_replace(coalesce(p_phone,''),'[^0-9]','','g');
  caller_id uuid := (select auth.uid());
begin
  select * into order_row from public.orders where upper(order_number)=upper(trim(p_order_number));
  if not found then return null; end if;
  if phone_value <> order_row.customer_phone and (caller_id is null or caller_id is distinct from order_row.customer_id) then
    return null;
  end if;
  return jsonb_build_object(
    'id',order_row.id,'orderNumber',order_row.order_number,'customerId',order_row.customer_id,
    'customerName',order_row.customer_name,'phone',order_row.customer_phone,'subtotal',order_row.subtotal,
    'discountAmount',order_row.discount_amount,'shippingFee',order_row.shipping_fee,'totalAmount',order_row.total_amount,
    'status',order_row.status,'paymentStatus',order_row.payment_status,'expectedDeliveryMinDays',order_row.expected_delivery_min_days,
    'expectedDeliveryMaxDays',order_row.expected_delivery_max_days,'trackingNumber',order_row.tracking_number,
    'shippingAddress',order_row.shipping_address,'customerNotes',order_row.customer_note,
    'createdAt',order_row.created_at,'updatedAt',order_row.updated_at,
    'items',coalesce((select jsonb_agg(jsonb_build_object('id',oi.id,'orderId',oi.order_id,'productId',oi.product_id,
      'productName',oi.product_name,'productSku',oi.sku,'productImage',oi.image_url,
      'selectedColor',oi.selected_options->>'color','selectedSize',oi.selected_options->>'size',
      'quantity',oi.quantity,'unitPrice',oi.unit_price,'originalUnitPrice',oi.unit_price,'lineTotal',oi.line_total) order by oi.created_at)
      from public.order_items oi where oi.order_id=order_row.id),'[]'::jsonb),
    'statusHistory',coalesce((select jsonb_agg(jsonb_build_object('id',h.id,'orderId',h.order_id,'status',h.new_status,
      'statusLabelAr',h.note,'note',coalesce(h.note,''),'actorName',case when h.actor_id is null then 'النظام' else 'إدارة مِسك' end,
      'createdAt',h.created_at) order by h.created_at) from public.order_status_history h where h.order_id=order_row.id),'[]'::jsonb),
    'payment',(select jsonb_build_object('id',p.id,'orderId',p.order_id,'status',p.status,'amount',p.amount,'method',p.method,
      'confirmedByAdminId',p.confirmed_by,'confirmedAt',p.confirmed_at,'verificationNote',coalesce(p.verification_note,''),'createdAt',p.created_at)
      from public.payments p where p.order_id=order_row.id)
  );
end;
$$;
revoke all on function private.track_mesk_order(text,text) from public;
grant execute on function private.track_mesk_order(text,text) to anon,authenticated;

create or replace function public.track_mesk_order(p_order_number text, p_phone text)
returns jsonb
language sql
security invoker
set search_path = pg_catalog, public, private
as $$ select private.track_mesk_order($1,$2); $$;
revoke all on function public.track_mesk_order(text,text) from public;
grant execute on function public.track_mesk_order(text,text) to anon,authenticated;

create or replace function private.mesk_order_success(p_order_number text)
returns jsonb
language sql
security definer
set search_path = pg_catalog, public, auth, private
as $$
  select jsonb_build_object('orderSummary',jsonb_build_object(
    'orderNumber',o.order_number,'customerFirstName',split_part(o.customer_name,' ',1),'totalAmount',o.total_amount,
    'shippingFee',o.shipping_fee,'status',o.status,'paymentStatus',o.payment_status,
    'expectedDeliveryText',coalesce(o.expected_delivery_min_days::text||'-'||o.expected_delivery_max_days::text||' يومًا',''),
    'items',coalesce((select jsonb_agg(jsonb_build_object('productName',i.product_name,'quantity',i.quantity,'lineTotal',i.line_total)
      order by i.created_at) from public.order_items i where i.order_id=o.id),'[]'::jsonb),'createdAt',o.created_at))
  from public.orders o where upper(o.order_number)=upper(trim(p_order_number)) limit 1;
$$;
revoke all on function private.mesk_order_success(text) from public;
grant execute on function private.mesk_order_success(text) to anon,authenticated;

create or replace function public.mesk_order_success(p_order_number text)
returns jsonb
language sql
security invoker
set search_path = pg_catalog, public, private
as $$ select private.mesk_order_success($1); $$;
revoke all on function public.mesk_order_success(text) from public;
grant execute on function public.mesk_order_success(text) to anon,authenticated;

create or replace function private.update_mesk_order_status(p_order_id uuid,p_next_status text,p_note text default null,p_tracking_number text default null)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare o public.orders%rowtype;
begin
  if (select auth.uid()) is null or not private.has_permission('manage_orders') then
    raise exception 'not authorized' using errcode='42501';
  end if;
  if p_next_status not in ('AWAITING_PAYMENT','PAYMENT_UNDER_REVIEW','PROCESSING','SHIPPED','OUT_FOR_DELIVERY','DELIVERED','CANCELLED','REFUNDED') then
    raise exception 'invalid status' using errcode='22023';
  end if;
  select * into o from public.orders where id=p_order_id for update;
  if not found then raise exception 'order not found' using errcode='P0002'; end if;
  if p_next_status='REFUNDED' and not private.is_super_admin() then raise exception 'super admin required' using errcode='42501'; end if;
  if p_next_status in ('PROCESSING','SHIPPED','OUT_FOR_DELIVERY','DELIVERED') and o.payment_status <> 'PAID' then
    raise exception 'payment must be confirmed before fulfillment' using errcode='22023';
  end if;
  if p_next_status='CANCELLED' and o.status='DELIVERED' then raise exception 'delivered order cannot be cancelled' using errcode='22023'; end if;
  update public.orders set status=p_next_status,
    payment_status=case when p_next_status='REFUNDED' then 'REFUNDED' else payment_status end,
    tracking_number=coalesce(nullif(trim(p_tracking_number),''),tracking_number),
    admin_note=coalesce(nullif(trim(p_note),''),admin_note)
  where id=p_order_id;
  if p_next_status='REFUNDED' then
    update public.payments set status='REFUNDED', updated_at=now() where order_id=p_order_id and status='PAID';
  end if;
  if p_next_status='CANCELLED' then
    update public.products p set reserved_qty=greatest(0,p.reserved_qty-i.quantity)
    from public.order_items i where i.order_id=p_order_id and i.variant_id is null and p.id=i.product_id;
    update public.product_variants v set reserved_qty=greatest(0,v.reserved_qty-i.quantity)
    from public.order_items i where i.order_id=p_order_id and i.variant_id=v.id;
    insert into public.inventory_movements(product_id,variant_id,movement_type,quantity_delta,reference_order_id,note,actor_id)
    select i.product_id,i.variant_id,'RELEASE',i.quantity,p_order_id,'Order cancelled; reserved stock released',(select auth.uid())
    from public.order_items i where i.order_id=p_order_id;
  end if;
end;
$$;
revoke all on function private.update_mesk_order_status(uuid,text,text,text) from public;
grant execute on function private.update_mesk_order_status(uuid,text,text,text) to authenticated;

create or replace function public.update_mesk_order_status(p_order_id uuid,p_next_status text,p_note text default null,p_tracking_number text default null)
returns void
language sql
security invoker
set search_path = pg_catalog, public, private
as $$ select private.update_mesk_order_status($1,$2,$3,$4); $$;
revoke all on function public.update_mesk_order_status(uuid,text,text,text) from public;
grant execute on function public.update_mesk_order_status(uuid,text,text,text) to authenticated;

-- Restores the pre-follow-up functions and removes DDL added by the follow-up. 
DROP FUNCTION IF EXISTS public.mesk_order_success(text,uuid);
DROP FUNCTION IF EXISTS private.mesk_order_success(text,uuid);
DROP FUNCTION IF EXISTS public.adjust_mesk_inventory(uuid,integer,text);
DROP FUNCTION IF EXISTS private.adjust_mesk_inventory(uuid,integer,text);
DROP FUNCTION IF EXISTS public.release_expired_mesk_reservations();
DROP FUNCTION IF EXISTS private.release_expired_mesk_reservations();

