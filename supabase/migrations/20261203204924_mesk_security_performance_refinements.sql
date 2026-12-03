-- Cover remaining foreign keys and collapse overlapping read policies.
create index cart_items_product_idx on public.cart_items(product_id);
create index cart_items_variant_idx on public.cart_items(variant_id);
create index discounts_category_idx on public.discounts(category_id);
create index discounts_product_idx on public.discounts(product_id);
create index inventory_movements_variant_idx on public.inventory_movements(variant_id);
create index inventory_movements_order_idx on public.inventory_movements(reference_order_id);
create index inventory_movements_actor_idx on public.inventory_movements(actor_id);
create index order_items_product_idx on public.order_items(product_id);
create index order_items_variant_idx on public.order_items(variant_id);
create index order_history_actor_idx on public.order_status_history(actor_id);
create index payments_confirmed_by_idx on public.payments(confirmed_by);
create index reviews_customer_idx on public.reviews(customer_id);
create index shipping_settings_updated_by_idx on public.shipping_settings(updated_by);
create index site_settings_updated_by_idx on public.site_settings(updated_by);
create index user_roles_granted_by_idx on public.user_roles(granted_by);

drop policy banners_public_read on public.banners;
drop policy banners_admin_all on public.banners;
create policy banners_read on public.banners for select to anon, authenticated
  using (
    (is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()))
    or private.has_permission('manage_content')
  );
create policy banners_admin_insert on public.banners for insert to authenticated
  with check (private.has_permission('manage_content'));
create policy banners_admin_update on public.banners for update to authenticated
  using (private.has_permission('manage_content')) with check (private.has_permission('manage_content'));
create policy banners_admin_delete on public.banners for delete to authenticated
  using (private.has_permission('manage_content'));

drop policy categories_public_read on public.categories;
drop policy categories_admin_all on public.categories;
create policy categories_read on public.categories for select to anon, authenticated
  using (is_active or private.has_permission('manage_categories'));
create policy categories_admin_insert on public.categories for insert to authenticated
  with check (private.has_permission('manage_categories'));
create policy categories_admin_update on public.categories for update to authenticated
  using (private.has_permission('manage_categories')) with check (private.has_permission('manage_categories'));
create policy categories_admin_delete on public.categories for delete to authenticated
  using (private.has_permission('manage_categories'));

drop policy discounts_public_read on public.discounts;
drop policy discounts_admin_all on public.discounts;
create policy discounts_read on public.discounts for select to anon, authenticated
  using (
    (is_active and (starts_at is null or starts_at <= now()) and (expires_at is null or expires_at > now()))
    or private.has_permission('manage_discounts')
  );
create policy discounts_admin_insert on public.discounts for insert to authenticated
  with check (private.has_permission('manage_discounts'));
create policy discounts_admin_update on public.discounts for update to authenticated
  using (private.has_permission('manage_discounts')) with check (private.has_permission('manage_discounts'));
create policy discounts_admin_delete on public.discounts for delete to authenticated
  using (private.has_permission('manage_discounts'));

drop policy products_public_read on public.products;
drop policy products_admin_all on public.products;
create policy products_read on public.products for select to anon, authenticated
  using (is_active or private.has_permission('manage_products'));
create policy products_admin_insert on public.products for insert to authenticated
  with check (private.has_permission('manage_products'));
create policy products_admin_update on public.products for update to authenticated
  using (private.has_permission('manage_products')) with check (private.has_permission('manage_products'));
create policy products_admin_delete on public.products for delete to authenticated
  using (private.has_permission('manage_products'));

drop policy product_images_public_read on public.product_images;
drop policy product_images_admin_all on public.product_images;
create policy product_images_read on public.product_images for select to anon, authenticated
  using (
    exists (select 1 from public.products p where p.id = product_id and p.is_active)
    or private.has_permission('manage_products')
  );
create policy product_images_admin_insert on public.product_images for insert to authenticated
  with check (private.has_permission('manage_products'));
create policy product_images_admin_update on public.product_images for update to authenticated
  using (private.has_permission('manage_products')) with check (private.has_permission('manage_products'));
create policy product_images_admin_delete on public.product_images for delete to authenticated
  using (private.has_permission('manage_products'));

drop policy product_variants_public_read on public.product_variants;
drop policy product_variants_admin_all on public.product_variants;
create policy product_variants_read on public.product_variants for select to anon, authenticated
  using (
    (is_active and exists (select 1 from public.products p where p.id = product_id and p.is_active))
    or private.has_permission('manage_products')
  );
create policy product_variants_admin_insert on public.product_variants for insert to authenticated
  with check (private.has_permission('manage_products'));
create policy product_variants_admin_update on public.product_variants for update to authenticated
  using (private.has_permission('manage_products')) with check (private.has_permission('manage_products'));
create policy product_variants_admin_delete on public.product_variants for delete to authenticated
  using (private.has_permission('manage_products'));

drop policy orders_customer_read on public.orders;
drop policy orders_admin_read on public.orders;
create policy orders_read on public.orders for select to authenticated
  using (customer_id = (select auth.uid()) or private.has_permission('view_orders'));

drop policy order_items_customer_read on public.order_items;
drop policy order_items_admin_read on public.order_items;
create policy order_items_read on public.order_items for select to authenticated
  using (
    private.has_permission('view_orders')
    or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid()))
  );

drop policy order_history_customer_read on public.order_status_history;
drop policy order_history_admin_read on public.order_status_history;
create policy order_history_read on public.order_status_history for select to authenticated
  using (
    private.has_permission('view_orders')
    or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid()))
  );

drop policy payments_customer_read on public.payments;
drop policy payments_admin_read on public.payments;
create policy payments_read on public.payments for select to authenticated
  using (
    private.has_permission('view_orders')
    or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid()))
  );

drop policy reviews_public_read on public.reviews;
drop policy reviews_customer_insert on public.reviews;
drop policy reviews_admin_all on public.reviews;
create policy reviews_read on public.reviews for select to anon, authenticated
  using (is_approved or private.has_permission('manage_reviews'));
create policy reviews_insert on public.reviews for insert to authenticated
  with check ((customer_id = (select auth.uid()) and not is_approved) or private.has_permission('manage_reviews'));
create policy reviews_admin_update on public.reviews for update to authenticated
  using (private.has_permission('manage_reviews')) with check (private.has_permission('manage_reviews'));
create policy reviews_admin_delete on public.reviews for delete to authenticated
  using (private.has_permission('manage_reviews'));

drop policy shipping_public_read on public.shipping_zones;
drop policy shipping_admin_all on public.shipping_zones;
create policy shipping_zones_read on public.shipping_zones for select to anon, authenticated
  using (is_active or private.has_permission('manage_shipping'));
create policy shipping_zones_admin_insert on public.shipping_zones for insert to authenticated
  with check (private.has_permission('manage_shipping'));
create policy shipping_zones_admin_update on public.shipping_zones for update to authenticated
  using (private.has_permission('manage_shipping')) with check (private.has_permission('manage_shipping'));
create policy shipping_zones_admin_delete on public.shipping_zones for delete to authenticated
  using (private.has_permission('manage_shipping'));

drop policy shipping_settings_public_read on public.shipping_settings;
drop policy shipping_settings_admin_all on public.shipping_settings;
create policy shipping_settings_read on public.shipping_settings for select to anon, authenticated
  using (true);
create policy shipping_settings_admin_insert on public.shipping_settings for insert to authenticated
  with check (private.has_permission('manage_shipping'));
create policy shipping_settings_admin_update on public.shipping_settings for update to authenticated
  using (private.has_permission('manage_shipping')) with check (private.has_permission('manage_shipping'));
create policy shipping_settings_admin_delete on public.shipping_settings for delete to authenticated
  using (private.has_permission('manage_shipping'));

drop policy site_settings_public_read on public.site_settings;
drop policy site_settings_admin_all on public.site_settings;
create policy site_settings_read on public.site_settings for select to anon, authenticated
  using (is_public or private.has_permission('manage_settings'));
create policy site_settings_admin_insert on public.site_settings for insert to authenticated
  with check (private.has_permission('manage_settings'));
create policy site_settings_admin_update on public.site_settings for update to authenticated
  using (private.has_permission('manage_settings')) with check (private.has_permission('manage_settings'));
create policy site_settings_admin_delete on public.site_settings for delete to authenticated
  using (private.has_permission('manage_settings'));

drop policy roles_read_self on public.user_roles;
drop policy roles_manage_super_admin on public.user_roles;
create policy roles_read_self_or_admin on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or private.is_super_admin());
create policy roles_super_admin_insert on public.user_roles for insert to authenticated
  with check (private.is_super_admin());
create policy roles_super_admin_update on public.user_roles for update to authenticated
  using (private.is_super_admin()) with check (private.is_super_admin());
create policy roles_super_admin_delete on public.user_roles for delete to authenticated
  using (private.is_super_admin());

-- SVG uploads are kept in the repository brand assets to avoid public active content.
update storage.buckets
set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/avif']
where id = 'mesk-brand';
