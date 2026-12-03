-- MESK application schema for the existing mesk-store Supabase project.
-- No products, prices, customer records, or orders are seeded here.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to anon, authenticated;

create type public.mesk_admin_role as enum (
  'SUPER_ADMIN', 'PRODUCT_MANAGER', 'ORDER_MANAGER', 'CONTENT_MANAGER'
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.mesk_admin_role not null,
  permissions text[] not null default '{}',
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
create index user_roles_user_id_idx on public.user_roles(user_id);

create table public.customers (
  id uuid primary key references public.profiles(id) on delete cascade,
  marketing_opt_in boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  recipient_name text not null,
  phone text not null,
  governorate text not null,
  city text not null,
  address_line text not null,
  landmark text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customer_addresses_owner_idx on public.customer_addresses(customer_id);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text not null default '',
  cover_image text,
  arch_style text not null default 'horseshoe',
  display_order integer not null default 0,
  is_active boolean not null default true,
  seo_title text,
  seo_description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (arch_style in ('horseshoe', 'lobed', 'niche', 'ogee'))
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete restrict,
  name text not null,
  slug text not null unique,
  sku text unique,
  description text not null default '',
  price numeric(12,2) not null check (price >= 0),
  discount_price numeric(12,2) check (discount_price is null or (discount_price >= 0 and discount_price <= price)),
  available_qty integer not null default 0 check (available_qty >= 0),
  reserved_qty integer not null default 0 check (reserved_qty >= 0 and reserved_qty <= available_qty),
  sold_qty integer not null default 0 check (sold_qty >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  colors jsonb not null default '[]'::jsonb,
  sizes jsonb not null default '[]'::jsonb,
  materials jsonb not null default '[]'::jsonb,
  specifications jsonb not null default '{}'::jsonb,
  arch_style text not null default 'horseshoe',
  is_featured boolean not null default false,
  is_new_arrival boolean not null default false,
  is_best_seller boolean not null default false,
  is_bundle boolean not null default false,
  is_active boolean not null default false,
  seo_title text,
  seo_description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (arch_style in ('horseshoe', 'lobed', 'niche', 'ogee'))
);
create index products_category_active_idx on public.products(category_id, is_active, created_at desc);
create index products_active_featured_idx on public.products(is_active, is_featured, created_at desc);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  url text not null,
  alt_text text not null default '',
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on public.product_images(product_id, sort_order);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku text unique,
  name text not null,
  options jsonb not null default '{}'::jsonb,
  price_delta numeric(12,2) not null default 0,
  available_qty integer not null default 0 check (available_qty >= 0),
  reserved_qty integer not null default 0 check (reserved_qty >= 0 and reserved_qty <= available_qty),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index product_variants_product_idx on public.product_variants(product_id, is_active);

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null unique references public.customers(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  variant_id uuid references public.product_variants(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (cart_id, product_id, variant_id)
);
create index cart_items_cart_idx on public.cart_items(cart_id);

create sequence public.mesk_order_number_seq;
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('MSK-' || lpad(nextval('public.mesk_order_number_seq')::text, 8, '0')),
  idempotency_key uuid unique,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  shipping_address jsonb not null,
  shipping_zone_id uuid,
  shipping_fee numeric(12,2) not null default 0 check (shipping_fee >= 0),
  subtotal numeric(12,2) not null check (subtotal >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  currency text not null default 'EGP' check (currency = 'EGP'),
  status text not null default 'AWAITING_PAYMENT',
  payment_status text not null default 'UNPAID',
  expected_delivery_min_days integer,
  expected_delivery_max_days integer,
  tracking_number text,
  customer_note text,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status in ('PENDING_CONFIRMATION', 'AWAITING_PAYMENT', 'PAYMENT_UNDER_REVIEW', 'PAID', 'PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'REFUNDED')),
  check (payment_status in ('UNPAID', 'UNDER_REVIEW', 'PAID', 'REFUNDED')),
  check (discount_amount <= subtotal),
  check (total_amount = subtotal - discount_amount + shipping_fee)
);
create index orders_customer_created_idx on public.orders(customer_id, created_at desc);
create index orders_status_created_idx on public.orders(status, created_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  product_name text not null,
  sku text,
  selected_options jsonb not null default '{}'::jsonb,
  image_url text,
  unit_price numeric(12,2) not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0),
  line_total numeric(12,2) not null check (line_total = unit_price * quantity),
  created_at timestamptz not null default now()
);
create index order_items_order_idx on public.order_items(order_id);

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  previous_status text,
  new_status text not null,
  note text,
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index order_history_order_created_idx on public.order_status_history(order_id, created_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  method text not null default 'MESSENGER_MANUAL',
  status text not null default 'UNPAID',
  amount numeric(12,2) not null check (amount >= 0),
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  verification_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status in ('UNPAID', 'UNDER_REVIEW', 'PAID', 'REFUNDED')),
  check ((status <> 'PAID') or (confirmed_by is not null and confirmed_at is not null))
);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  variant_id uuid references public.product_variants(id) on delete restrict,
  movement_type text not null,
  quantity_delta integer not null check (quantity_delta <> 0),
  reference_order_id uuid references public.orders(id) on delete set null,
  note text,
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (movement_type in ('RESTOCK', 'ADJUSTMENT', 'RESERVATION', 'RELEASE', 'SALE', 'RETURN'))
);
create index inventory_movements_product_created_idx on public.inventory_movements(product_id, created_at desc);

create table public.shipping_zones (
  id uuid primary key default gen_random_uuid(),
  governorate text not null,
  city_or_zone text not null,
  fee numeric(12,2) not null check (fee >= 0),
  estimate_min_days integer not null check (estimate_min_days >= 0),
  estimate_max_days integer not null check (estimate_max_days >= estimate_min_days),
  estimate_text text not null default '',
  is_remote boolean not null default false,
  is_active boolean not null default true,
  delivery_instructions text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (governorate, city_or_zone)
);

create table public.shipping_settings (
  id boolean primary key default true check (id),
  free_shipping_threshold numeric(12,2) check (free_shipping_threshold is null or free_shipping_threshold >= 0),
  default_estimate_min_days integer not null default 2 check (default_estimate_min_days >= 0),
  default_estimate_max_days integer not null default 7 check (default_estimate_max_days >= default_estimate_min_days),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table public.banners (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  subtitle text not null default '',
  cta_primary_text text,
  cta_primary_link text,
  cta_secondary_text text,
  cta_secondary_link text,
  desktop_image text,
  mobile_image text,
  sort_order integer not null default 0,
  is_active boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index banners_active_order_idx on public.banners(is_active, sort_order);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null,
  rating integer not null check (rating between 1 and 5),
  title text,
  body text not null,
  is_approved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reviews_product_approved_idx on public.reviews(product_id, is_approved, created_at desc);

create table public.discounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null,
  value numeric(12,2) not null check (value > 0),
  min_order_amount numeric(12,2) not null default 0 check (min_order_amount >= 0),
  max_uses integer check (max_uses is null or max_uses >= 0),
  used_count integer not null default 0 check (used_count >= 0),
  product_id uuid references public.products(id) on delete cascade,
  category_id uuid references public.categories(id) on delete cascade,
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_type in ('PERCENTAGE', 'FIXED')),
  check (discount_type <> 'PERCENTAGE' or value <= 100)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete cascade,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_customer_created_idx on public.notifications(customer_id, created_at desc);

create table public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  is_public boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs(created_at desc);
create index audit_logs_actor_created_idx on public.audit_logs(actor_id, created_at desc);

-- Only approved category names are initialized; no sample catalog or business records.
insert into public.categories (name, slug, display_order) values
  ('شالات شتوي', 'winter-shawls', 1),
  ('شالات قطن', 'cotton-shawls', 2),
  ('منتجات عناية بالجسم والبشرة', 'body-skincare', 3),
  ('عطور', 'perfumes', 4),
  ('زيوت عطرية خام', 'raw-essential-oils', 5),
  ('كوفيات', 'scarves', 6),
  ('مناديل كتب كتاب بتطريز يدوي', 'wedding-handkerchiefs', 7),
  ('فساتين', 'dresses', 8),
  ('إسدال صلاة', 'prayer-isdal', 9),
  ('إسدال جيب', 'pocket-isdal', 10),
  ('مصليات', 'prayer-mats', 11),
  ('جيبونة', 'jebona', 12),
  ('جيب (تنورة)', 'skirts', 13),
  ('ساعات أصلية', 'original-watches', 14),
  ('منتجات متنوعة', 'miscellaneous', 15),
  ('عروض خاصة', 'special-offers', 16)
on conflict (slug) do nothing;

create function private.has_permission(permission_key text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select exists (
    select 1
    from public.user_roles r
    where r.user_id = (select auth.uid())
      and (r.role = 'SUPER_ADMIN' or permission_key = any(r.permissions))
  );
$$;

create function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = (select auth.uid()) and r.role = 'SUPER_ADMIN'
  );
$$;

revoke all on function private.has_permission(text) from public;
revoke all on function private.is_super_admin() from public;
grant execute on function private.has_permission(text) to anon, authenticated;
grant execute on function private.is_super_admin() to authenticated;

create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.set_updated_at() from public, anon, authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'customers', 'customer_addresses', 'categories', 'products',
    'product_variants', 'carts', 'cart_items', 'orders', 'payments',
    'shipping_zones', 'shipping_settings', 'banners', 'reviews', 'discounts', 'site_settings'
  ] loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()', table_name);
  end loop;
end;
$$;

create function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), nullif(new.raw_user_meta_data ->> 'phone', ''));
  insert into public.customers (id) values (new.id);
  return new;
end;
$$;
revoke all on function private.handle_new_auth_user() from public, anon, authenticated;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

-- Authenticated manual payment confirmation is atomic, role-gated, and audited.
create function private.confirm_manual_payment(
  target_order_id uuid,
  verified_amount numeric,
  verification_note text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
  order_row public.orders%rowtype;
begin
  if (select auth.uid()) is null or not private.has_permission('confirm_payment') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if verified_amount is null or verified_amount < 0 then
    raise exception 'invalid payment amount' using errcode = '22023';
  end if;
  if length(coalesce(verification_note, '')) > 2000 then
    raise exception 'verification note too long' using errcode = '22023';
  end if;

  select * into order_row from public.orders where id = target_order_id for update;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  if order_row.payment_status not in ('UNPAID', 'UNDER_REVIEW') then
    raise exception 'payment cannot be confirmed from its current state' using errcode = '23505';
  end if;
  if order_row.status in ('CANCELLED', 'REFUNDED', 'DELIVERED') then
    raise exception 'payment cannot be confirmed for a closed order' using errcode = '22023';
  end if;
  if verified_amount <> order_row.total_amount then
    raise exception 'verified amount does not match order total' using errcode = '22023';
  end if;

  insert into public.payments (order_id, method, status, amount, confirmed_by, confirmed_at, verification_note)
  values (target_order_id, 'MESSENGER_MANUAL', 'PAID', verified_amount, (select auth.uid()), now(), nullif(verification_note, ''))
  on conflict (order_id) do update set
    status = 'PAID', amount = excluded.amount, confirmed_by = excluded.confirmed_by,
    confirmed_at = excluded.confirmed_at, verification_note = excluded.verification_note, updated_at = now()
  where public.payments.status <> 'PAID';

  if not found then
    raise exception 'payment already confirmed' using errcode = '23505';
  end if;

  update public.orders
     set payment_status = 'PAID',
         status = case when status in ('AWAITING_PAYMENT', 'PAYMENT_UNDER_REVIEW') then 'PAID' else status end,
         updated_at = now()
   where id = target_order_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'payment.confirmed', 'order', target_order_id::text,
          jsonb_build_object('payment_amount', verified_amount, 'verification_note', verification_note));
end;
$$;
revoke all on function private.confirm_manual_payment(uuid, numeric, text) from public, anon;
grant execute on function private.confirm_manual_payment(uuid, numeric, text) to authenticated;

create function public.confirm_manual_payment(
  target_order_id uuid,
  verified_amount numeric,
  verification_note text default null
)
returns void
language sql
security invoker
set search_path = pg_catalog, public, private
as $$
  select private.confirm_manual_payment(target_order_id, verified_amount, verification_note);
$$;
revoke all on function public.confirm_manual_payment(uuid, numeric, text) from public, anon;
grant execute on function public.confirm_manual_payment(uuid, numeric, text) to authenticated;

create function private.guard_order_status()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
  flow text[] := array['PENDING_CONFIRMATION', 'AWAITING_PAYMENT', 'PAYMENT_UNDER_REVIEW', 'PAID', 'PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'];
  old_pos integer;
  new_pos integer;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  if old.status in ('CANCELLED', 'REFUNDED') then
    raise exception 'closed order status cannot change' using errcode = '22023';
  end if;
  if new.status = 'REFUNDED' and (old.payment_status <> 'PAID' or not private.is_super_admin()) then
    raise exception 'refund requires a paid order and super admin' using errcode = '42501';
  end if;
  if new.status in ('PAID', 'PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED') and new.payment_status <> 'PAID' then
    raise exception 'payment must be confirmed before fulfillment' using errcode = '22023';
  end if;
  if old.status = 'DELIVERED' and new.status = 'CANCELLED' then
    raise exception 'delivered order cannot be cancelled' using errcode = '22023';
  end if;
  old_pos := array_position(flow, old.status);
  new_pos := array_position(flow, new.status);
  if old_pos is not null and new_pos is not null and new_pos < old_pos then
    raise exception 'order status cannot move backwards' using errcode = '22023';
  end if;

  insert into public.order_status_history (order_id, previous_status, new_status, actor_id)
  values (new.id, old.status, new.status, (select auth.uid()));
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'order.status_changed', 'order', new.id::text,
          jsonb_build_object('from', old.status, 'to', new.status));
  return new;
end;
$$;
revoke all on function private.guard_order_status() from public, anon, authenticated;
create trigger guard_order_status before update of status on public.orders
  for each row execute function private.guard_order_status();

-- Enable RLS for every application table. Policies below grant only the required paths.
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.customers enable row level security;
alter table public.customer_addresses enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payments enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.shipping_zones enable row level security;
alter table public.shipping_settings enable row level security;
alter table public.banners enable row level security;
alter table public.reviews enable row level security;
alter table public.discounts enable row level security;
alter table public.notifications enable row level security;
alter table public.site_settings enable row level security;
alter table public.audit_logs enable row level security;

grant select on public.categories, public.products, public.product_images, public.product_variants,
  public.shipping_zones, public.shipping_settings, public.banners, public.reviews, public.discounts,
  public.site_settings to anon, authenticated;
grant select, insert, update on public.profiles, public.customers to authenticated;
grant select, insert, update, delete on public.customer_addresses, public.carts, public.cart_items to authenticated;
grant select, insert, update, delete on public.user_roles to authenticated;
grant select on public.orders, public.order_items, public.order_status_history,
  public.payments, public.notifications to authenticated;
grant select, insert, update, delete on public.categories, public.products, public.product_images,
  public.product_variants, public.shipping_zones, public.shipping_settings, public.banners,
  public.reviews, public.discounts, public.site_settings to authenticated;
grant select on public.inventory_movements, public.audit_logs to authenticated;
grant usage, select on sequence public.mesk_order_number_seq to authenticated;
grant update (status, tracking_number, expected_delivery_min_days, expected_delivery_max_days, admin_note)
  on public.orders to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy profiles_read_self_or_admin on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.has_permission('manage_customers'));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy customers_read_self_or_admin on public.customers for select to authenticated
  using (id = (select auth.uid()) or private.has_permission('manage_customers'));
create policy customers_update_self on public.customers for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy roles_read_self on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or private.is_super_admin());
create policy roles_manage_super_admin on public.user_roles for all to authenticated
  using (private.is_super_admin()) with check (private.is_super_admin());

create policy addresses_owner_all on public.customer_addresses for all to authenticated
  using (customer_id = (select auth.uid())) with check (customer_id = (select auth.uid()));
create policy categories_public_read on public.categories for select to anon, authenticated using (is_active);
create policy categories_admin_all on public.categories for all to authenticated
  using (private.has_permission('manage_categories')) with check (private.has_permission('manage_categories'));
create policy products_public_read on public.products for select to anon, authenticated using (is_active);
create policy products_admin_all on public.products for all to authenticated
  using (private.has_permission('manage_products')) with check (private.has_permission('manage_products'));
create policy product_images_public_read on public.product_images for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.is_active));
create policy product_images_admin_all on public.product_images for all to authenticated
  using (private.has_permission('manage_products')) with check (private.has_permission('manage_products'));
create policy product_variants_public_read on public.product_variants for select to anon, authenticated
  using (is_active and exists (select 1 from public.products p where p.id = product_id and p.is_active));
create policy product_variants_admin_all on public.product_variants for all to authenticated
  using (private.has_permission('manage_products')) with check (private.has_permission('manage_products'));

create policy carts_owner_all on public.carts for all to authenticated
  using (customer_id = (select auth.uid())) with check (customer_id = (select auth.uid()));
create policy cart_items_owner_all on public.cart_items for all to authenticated
  using (exists (select 1 from public.carts c where c.id = cart_id and c.customer_id = (select auth.uid())))
  with check (exists (select 1 from public.carts c where c.id = cart_id and c.customer_id = (select auth.uid())));

create policy orders_customer_read on public.orders for select to authenticated
  using (customer_id = (select auth.uid()));
create policy orders_admin_read on public.orders for select to authenticated
  using (private.has_permission('view_orders'));
create policy orders_admin_update on public.orders for update to authenticated
  using (private.has_permission('manage_orders')) with check (private.has_permission('manage_orders'));
create policy order_items_customer_read on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid())));
create policy order_items_admin_read on public.order_items for select to authenticated
  using (private.has_permission('view_orders'));
create policy order_history_customer_read on public.order_status_history for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid())));
create policy order_history_admin_read on public.order_status_history for select to authenticated
  using (private.has_permission('view_orders'));
create policy payments_customer_read on public.payments for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid())));
create policy payments_admin_read on public.payments for select to authenticated
  using (private.has_permission('view_orders'));

create policy inventory_admin_read on public.inventory_movements for select to authenticated
  using (private.has_permission('manage_inventory'));
create policy shipping_public_read on public.shipping_zones for select to anon, authenticated using (is_active);
create policy shipping_admin_all on public.shipping_zones for all to authenticated
  using (private.has_permission('manage_shipping')) with check (private.has_permission('manage_shipping'));
create policy shipping_settings_public_read on public.shipping_settings for select to anon, authenticated using (true);
create policy shipping_settings_admin_all on public.shipping_settings for all to authenticated
  using (private.has_permission('manage_shipping')) with check (private.has_permission('manage_shipping'));
create policy banners_public_read on public.banners for select to anon, authenticated
  using (is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));
create policy banners_admin_all on public.banners for all to authenticated
  using (private.has_permission('manage_content')) with check (private.has_permission('manage_content'));
create policy reviews_public_read on public.reviews for select to anon, authenticated using (is_approved);
create policy reviews_customer_insert on public.reviews for insert to authenticated
  with check (customer_id = (select auth.uid()) and not is_approved);
create policy reviews_admin_all on public.reviews for all to authenticated
  using (private.has_permission('manage_reviews')) with check (private.has_permission('manage_reviews'));
create policy discounts_public_read on public.discounts for select to anon, authenticated
  using (is_active and (starts_at is null or starts_at <= now()) and (expires_at is null or expires_at > now()));
create policy discounts_admin_all on public.discounts for all to authenticated
  using (private.has_permission('manage_discounts')) with check (private.has_permission('manage_discounts'));
create policy notifications_owner_read on public.notifications for select to authenticated
  using (customer_id = (select auth.uid()));
create policy notifications_owner_update on public.notifications for update to authenticated
  using (customer_id = (select auth.uid())) with check (customer_id = (select auth.uid()));
create policy site_settings_public_read on public.site_settings for select to anon, authenticated using (is_public);
create policy site_settings_admin_all on public.site_settings for all to authenticated
  using (private.has_permission('manage_settings')) with check (private.has_permission('manage_settings'));
create policy audit_admin_read on public.audit_logs for select to authenticated
  using (private.has_permission('view_audit_logs'));

-- Public catalog images are readable; only authorized admins may manage files.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('mesk-products', 'mesk-products', true, 5242880, array['image/jpeg','image/png','image/webp','image/avif']),
  ('mesk-categories', 'mesk-categories', true, 5242880, array['image/jpeg','image/png','image/webp','image/avif']),
  ('mesk-banners', 'mesk-banners', true, 10485760, array['image/jpeg','image/png','image/webp','image/avif']),
  ('mesk-brand', 'mesk-brand', true, 5242880, array['image/jpeg','image/png','image/webp','image/avif','image/svg+xml'])
on conflict (id) do nothing;

create policy mesk_asset_admin_insert on storage.objects for insert to authenticated
  with check (
    bucket_id in ('mesk-products', 'mesk-categories', 'mesk-banners', 'mesk-brand')
    and (
      (bucket_id = 'mesk-products' and private.has_permission('manage_products'))
      or (bucket_id = 'mesk-categories' and private.has_permission('manage_categories'))
      or (bucket_id in ('mesk-banners', 'mesk-brand') and private.has_permission('manage_content'))
    )
  );
create policy mesk_asset_admin_update on storage.objects for update to authenticated
  using (
    bucket_id in ('mesk-products', 'mesk-categories', 'mesk-banners', 'mesk-brand')
    and (
      (bucket_id = 'mesk-products' and private.has_permission('manage_products'))
      or (bucket_id = 'mesk-categories' and private.has_permission('manage_categories'))
      or (bucket_id in ('mesk-banners', 'mesk-brand') and private.has_permission('manage_content'))
    )
  ) with check (
    bucket_id in ('mesk-products', 'mesk-categories', 'mesk-banners', 'mesk-brand')
    and (
      (bucket_id = 'mesk-products' and private.has_permission('manage_products'))
      or (bucket_id = 'mesk-categories' and private.has_permission('manage_categories'))
      or (bucket_id in ('mesk-banners', 'mesk-brand') and private.has_permission('manage_content'))
    )
  );
create policy mesk_asset_admin_delete on storage.objects for delete to authenticated
  using (
    bucket_id in ('mesk-products', 'mesk-categories', 'mesk-banners', 'mesk-brand')
    and (
      (bucket_id = 'mesk-products' and private.has_permission('manage_products'))
      or (bucket_id = 'mesk-categories' and private.has_permission('manage_categories'))
      or (bucket_id in ('mesk-banners', 'mesk-brand') and private.has_permission('manage_content'))
    )
  );
