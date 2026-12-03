import type { Json, Tables } from '../src/shared/database.types';
import type { Announcement, Category, Product, ProductImage, ProductVariant, Review, ShippingZone } from '../src/shared/types';
import { computeStockStatus } from '../src/shared/rules';
import { getDefaultSiteSettings } from './db';
import { createServerSupabaseClient } from './supabase';

type CategoryRow = Tables<'categories'>;
type ProductRow = Tables<'products'>;
type ImageRow = Tables<'product_images'>;
type VariantRow = Tables<'product_variants'>;
type ReviewRow = Tables<'reviews'>;
type ShippingRow = Tables<'shipping_zones'>;

function asObject(value: Json): Record<string, Json | undefined> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export function mapCategory(row: CategoryRow, productCount = 0): Category {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    coverImage: row.cover_image ?? '',
    archStyle: row.arch_style as Category['archStyle'],
    displayOrder: row.display_order,
    isActive: row.is_active,
    seoTitle: row.seo_title ?? '',
    seoDescription: row.seo_description ?? '',
    productCount,
  };
}

function mapVariant(row: VariantRow): ProductVariant {
  const options = asObject(row.options);
  return {
    id: row.id,
    productId: row.product_id,
    skuSuffix: row.sku ?? '',
    color: String(options.color ?? ''),
    colorHex: String(options.colorHex ?? ''),
    size: String(options.size ?? ''),
    material: String(options.material ?? ''),
    priceOverride: row.price_delta ? row.price_delta + 0 : null,
    stockQty: Math.max(0, row.available_qty - row.reserved_qty),
  };
}

export function mapProduct(
  row: ProductRow,
  category: CategoryRow | undefined,
  images: ImageRow[],
  variants: VariantRow[]
): Product {
  const mappedImages: ProductImage[] = images.map((image) => ({
    id: image.id,
    productId: image.product_id,
    url: image.url,
    altText: image.alt_text,
    sortOrder: image.sort_order,
    isPrimary: image.is_primary,
  }));
  const colors = Array.isArray(row.colors) ? row.colors.filter((v): v is string => typeof v === 'string') : [];
  const sizes = Array.isArray(row.sizes) ? row.sizes.filter((v): v is string => typeof v === 'string') : [];
  const materials = Array.isArray(row.materials) ? row.materials.filter((v): v is string => typeof v === 'string') : [];
  const specs = asObject(row.specifications);
  const specifications = Object.fromEntries(
    Object.entries(specs).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
  );

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    sku: row.sku ?? '',
    categoryId: row.category_id ?? '',
    categoryName: category?.name,
    categorySlug: category?.slug,
    description: row.description,
    price: Number(row.price),
    discountPrice: row.discount_price === null ? null : Number(row.discount_price),
    availableQty: row.available_qty,
    reservedQty: row.reserved_qty,
    soldQty: row.sold_qty,
    incomingQty: 0,
    lowStockThreshold: row.low_stock_threshold,
    stockStatus: computeStockStatus(row.available_qty, row.reserved_qty, row.low_stock_threshold, row.is_active),
    colors,
    sizes,
    materials,
    specifications,
    shippingNotes: '',
    archStyle: row.arch_style as Product['archStyle'],
    isFeatured: row.is_featured,
    isNewArrival: row.is_new_arrival,
    isBestSeller: row.is_best_seller,
    isActive: row.is_active,
    isBundle: row.is_bundle,
    bundleItems: [],
    seoTitle: row.seo_title ?? '',
    seoDescription: row.seo_description ?? '',
    primaryImage: mappedImages.find((image) => image.isPrimary)?.url ?? mappedImages[0]?.url ?? '',
    images: mappedImages,
    variants: variants.map(mapVariant),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapShipping(row: ShippingRow): ShippingZone {
  return {
    id: row.id,
    governorate: row.governorate,
    cityOrZone: row.city_or_zone,
    fee: Number(row.fee),
    estimateMinDays: row.estimate_min_days,
    estimateMaxDays: row.estimate_max_days,
    estimateText: row.estimate_text,
    isRemote: row.is_remote,
    isActive: row.is_active,
    deliveryInstructions: row.delivery_instructions,
  };
}

export function mapReview(row: ReviewRow, productName?: string): Review {
  return {
    id: row.id,
    productId: row.product_id,
    productName,
    customerDisplayName: row.customer_name,
    rating: row.rating,
    comment: row.body,
    imageUrl: null,
    status: row.is_approved ? 'APPROVED' : 'PENDING',
    createdAt: row.created_at,
  };
}

export async function loadSupabaseCategories(): Promise<Category[]> {
  const client = createServerSupabaseClient();
  const { data, error } = await client.from('categories').select('*').order('display_order').range(0, 199);
  if (error) throw error;
  return (data ?? []).map((row) => mapCategory(row));
}

export async function loadSupabaseProducts(): Promise<Product[]> {
  const client = createServerSupabaseClient();
  const { data: productRows, error } = await client
    .from('products')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .range(0, 199);
  if (error) throw error;
  const rows = productRows ?? [];
  if (!rows.length) return [];

  const ids = rows.map((row) => row.id);
  const categoryIds = [...new Set(rows.map((row) => row.category_id).filter((id): id is string => Boolean(id)))];
  const [categoryResult, imageResult, variantResult] = await Promise.all([
    categoryIds.length ? client.from('categories').select('*').in('id', categoryIds) : Promise.resolve({ data: [], error: null }),
    client.from('product_images').select('*').in('product_id', ids).order('sort_order').range(0, 999),
    client.from('product_variants').select('*').eq('is_active', true).in('product_id', ids).order('created_at').range(0, 999),
  ]);
  if (categoryResult.error) throw categoryResult.error;
  if (imageResult.error) throw imageResult.error;
  if (variantResult.error) throw variantResult.error;

  const categories = new Map((categoryResult.data ?? []).map((row) => [row.id, row]));
  const images = new Map<string, ImageRow[]>();
  for (const image of imageResult.data ?? []) images.set(image.product_id, [...(images.get(image.product_id) ?? []), image]);
  const variants = new Map<string, VariantRow[]>();
  for (const variant of variantResult.data ?? []) variants.set(variant.product_id, [...(variants.get(variant.product_id) ?? []), variant]);

  return rows.map((row) => mapProduct(row, row.category_id ? categories.get(row.category_id) : undefined, images.get(row.id) ?? [], variants.get(row.id) ?? []));
}

export async function loadSupabaseShippingZones(): Promise<ShippingZone[]> {
  const client = createServerSupabaseClient();
  const { data, error } = await client.from('shipping_zones').select('*').order('is_remote').order('fee').range(0, 199);
  if (error) throw error;
  return (data ?? []).map(mapShipping);
}

export async function loadSupabaseBootstrap() {
  const client = createServerSupabaseClient();
  const [categoriesResult, products, zones, bannersResult, reviewsResult, settingsResult] = await Promise.all([
    client.from('categories').select('*').order('display_order').range(0, 199),
    loadSupabaseProducts(),
    loadSupabaseShippingZones(),
    client.from('banners').select('*').order('sort_order').range(0, 199),
    client.from('reviews').select('*').eq('is_approved', true).order('created_at', { ascending: false }).limit(12),
    client.from('site_settings').select('value').eq('key', 'global').eq('is_public', true).maybeSingle(),
  ]);
  if (categoriesResult.error) throw categoriesResult.error;
  if (bannersResult.error) throw bannersResult.error;
  if (reviewsResult.error) throw reviewsResult.error;
  if (settingsResult.error) throw settingsResult.error;

  const categories = categoriesResult.data ?? [];
  const categoryCounts = new Map<string, number>();
  for (const product of products) if (product.categoryId) categoryCounts.set(product.categoryId, (categoryCounts.get(product.categoryId) ?? 0) + 1);
  const settingsValue = settingsResult.data?.value;
  const publicSettings = settingsValue && typeof settingsValue === 'object' && !Array.isArray(settingsValue)
    ? settingsValue as Partial<ReturnType<typeof getDefaultSiteSettings>>
    : {};
  const announcementsValue = settingsValue && typeof settingsValue === 'object' && !Array.isArray(settingsValue)
    ? (settingsValue as Record<string, unknown>).announcements
    : null;
  const banners = (bannersResult.data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    ctaPrimaryText: row.cta_primary_text ?? '',
    ctaPrimaryLink: row.cta_primary_link ?? '',
    ctaSecondaryText: row.cta_secondary_text ?? '',
    ctaSecondaryLink: row.cta_secondary_link ?? '',
    desktopImage: row.desktop_image ?? '',
    mobileImage: row.mobile_image ?? '',
    sortOrder: row.sort_order,
    isActive: row.is_active,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
  }));
  const approvedReviews = (reviewsResult.data ?? []).map((row) => mapReview(row, products.find((product) => product.id === row.product_id)?.name));
  const settings = { ...getDefaultSiteSettings(), ...publicSettings };

  return {
    settings,
    announcements: Array.isArray(announcementsValue) ? announcementsValue as Announcement[] : [],
    banners,
    categories: categories.map((row) => mapCategory(row, categoryCounts.get(row.id) ?? 0)),
    featuredProducts: products.filter((product) => product.isFeatured).slice(0, 12),
    newArrivals: products.filter((product) => product.isNewArrival).slice(0, 8),
    bestSellers: products.filter((product) => product.isBestSeller || product.soldQty > 0).sort((a, b) => b.soldQty - a.soldQty).slice(0, 8),
    specialOffers: products.filter((product) => product.discountPrice !== null || product.isBundle).slice(0, 8),
    approvedReviews,
    shippingZones: zones,
  };
}

export async function loadSupabaseProductDetail(slug: string) {
  const client = createServerSupabaseClient();
  let productResult = await client.from('products').select('*').eq('slug', slug).eq('is_active', true).maybeSingle();
  if (!productResult.data && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(slug)) {
    productResult = await client.from('products').select('*').eq('id', slug).eq('is_active', true).maybeSingle();
  }
  if (productResult.error) throw productResult.error;
  if (!productResult.data) return null;

  const productRow = productResult.data;
  const productRowsResult = await client.from('products').select('*').eq('category_id', productRow.category_id ?? '').eq('is_active', true).order('is_featured', { ascending: false }).range(0, 4);
  if (productRowsResult.error) throw productRowsResult.error;
  const selectedRows = [productRow, ...(productRowsResult.data ?? []).filter((row) => row.id !== productRow.id)].slice(0, 5);
  const ids = selectedRows.map((row) => row.id);
  const categoryId = productRow.category_id;
  const [categoryResult, imagesResult, variantsResult, reviewsResult] = await Promise.all([
    categoryId ? client.from('categories').select('*').eq('id', categoryId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    client.from('product_images').select('*').in('product_id', ids).order('sort_order').range(0, 999),
    client.from('product_variants').select('*').eq('is_active', true).in('product_id', ids).order('created_at').range(0, 999),
    client.from('reviews').select('*').eq('product_id', productRow.id).eq('is_approved', true).order('created_at', { ascending: false }).range(0, 99),
  ]);
  if (categoryResult.error) throw categoryResult.error;
  if (imagesResult.error) throw imagesResult.error;
  if (variantsResult.error) throw variantsResult.error;
  if (reviewsResult.error) throw reviewsResult.error;
  const category = categoryResult.data;
  const mapSelected = (row: ProductRow) => mapProduct(
    row,
    category ?? undefined,
    (imagesResult.data ?? []).filter((image) => image.product_id === row.id),
    (variantsResult.data ?? []).filter((variant) => variant.product_id === row.id)
  );
  const product = mapSelected(productRow);
  return {
    product,
    related: selectedRows.slice(1).map(mapSelected),
    reviews: (reviewsResult.data ?? []).map((row) => mapReview(row, product.name)),
  };
}
