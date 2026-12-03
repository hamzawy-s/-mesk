-- The order success number is sequential. Require the checkout's idempotency UUID as a bearer proof.
revoke all on function public.mesk_order_success(text) from public, anon, authenticated;
revoke all on function private.mesk_order_success(text) from public, anon, authenticated;

create or replace function private.mesk_order_success(p_order_number text, p_access_key uuid)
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
  from public.orders o
  where upper(o.order_number)=upper(trim(p_order_number)) and o.idempotency_key=p_access_key limit 1;
$$;
revoke all on function private.mesk_order_success(text,uuid) from public;
grant execute on function private.mesk_order_success(text,uuid) to anon,authenticated;

create or replace function public.mesk_order_success(p_order_number text, p_access_key uuid)
returns jsonb
language sql
security invoker
set search_path = pg_catalog, public, private
as $$ select private.mesk_order_success($1,$2); $$;
revoke all on function public.mesk_order_success(text,uuid) from public;
grant execute on function public.mesk_order_success(text,uuid) to anon,authenticated;
