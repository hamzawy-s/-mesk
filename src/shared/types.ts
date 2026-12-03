export type OrderStatus =
  | 'PENDING_CONFIRMATION'
  | 'AWAITING_PAYMENT'
  | 'PAYMENT_UNDER_REVIEW'
  | 'PAID'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'REFUNDED';

export type PaymentStatus = 'UNPAID' | 'UNDER_REVIEW' | 'PAID' | 'REFUNDED';

export type AdminRole =
  | 'SUPER_ADMIN'
  | 'PRODUCT_MANAGER'
  | 'ORDER_MANAGER'
  | 'CONTENT_MANAGER';

export type Permission =
  | 'manage_products'
  | 'manage_categories'
  | 'manage_inventory'
  | 'view_orders'
  | 'manage_orders'
  | 'confirm_payment'
  | 'manage_customers'
  | 'manage_shipping'
  | 'manage_content'
  | 'manage_reviews'
  | 'manage_discounts'
  | 'view_reports'
  | 'export_data'
  | 'manage_users'
  | 'manage_settings'
  | 'view_audit_logs';

export type ArchVariant = 'horseshoe' | 'lobed' | 'ogee' | 'niche';

export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'HIDDEN';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  coverImage: string;
  archStyle: ArchVariant;
  displayOrder: number;
  isActive: boolean;
  seoTitle: string;
  seoDescription: string;
  productCount?: number;
}

export interface ProductVariant {
  id: string;
  productId: string;
  skuSuffix: string;
  color: string;
  colorHex: string;
  size: string;
  material: string;
  priceOverride: number | null;
  stockQty: number;
}

export interface ProductImage {
  id: string;
  productId: string;
  url: string;
  altText: string;
  sortOrder: number;
  isPrimary: boolean;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  sku: string;
  categoryId: string;
  categoryName?: string;
  categorySlug?: string;
  description: string;
  price: number;
  discountPrice: number | null;
  availableQty: number;
  reservedQty: number;
  soldQty: number;
  incomingQty: number;
  lowStockThreshold: number;
  stockStatus: StockStatus;
  colors: string[];
  sizes: string[];
  materials: string[];
  specifications: Record<string, string>;
  shippingNotes: string;
  archStyle: ArchVariant;
  isFeatured: boolean;
  isNewArrival: boolean;
  isBestSeller: boolean;
  isActive: boolean;
  isBundle: boolean;
  bundleItems?: { productId: string; productName: string; qty: number }[];
  seoTitle: string;
  seoDescription: string;
  primaryImage: string;
  images: ProductImage[];
  variants: ProductVariant[];
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  slug: string;
  name: string;
  image: string;
  unitPrice: number;
  originalPrice: number;
  quantity: number;
  selectedColor?: string;
  selectedSize?: string;
  variantId?: string;
  maxAvailable: number;
}

export interface ShippingZone {
  id: string;
  governorate: string;
  cityOrZone: string;
  fee: number;
  estimateMinDays: number;
  estimateMaxDays: number;
  estimateText: string;
  isRemote: boolean;
  isActive: boolean;
  deliveryInstructions: string;
}

export interface OrderItemSnapshot {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  productSku: string;
  productImage: string;
  selectedColor: string;
  selectedSize: string;
  quantity: number;
  unitPrice: number;
  originalUnitPrice: number;
  lineTotal: number;
}

export interface OrderStatusHistoryEntry {
  id: string;
  orderId: string;
  status: OrderStatus;
  statusLabelAr: string;
  note: string;
  actorName: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  amount: number;
  status: PaymentStatus;
  method: string;
  confirmedByAdminId: string | null;
  confirmedByAdminName: string | null;
  confirmedAt: string | null;
  verificationNote: string;
  createdAt: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string | null;
  customerName: string;
  phone: string;
  altPhone: string;
  governorate: string;
  city: string;
  address: string;
  buildingNumber: string;
  floorApartment: string;
  deliveryInstructions: string;
  customerNotes: string;
  internalAdminNotes?: string;
  subtotal: number;
  discountAmount: number;
  couponCode: string | null;
  shippingFee: number;
  totalAmount: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  expectedDeliveryText: string;
  reservationExpiresAt: string | null;
  allowUnpaidShipment: boolean;
  items: OrderItemSnapshot[];
  statusHistory: OrderStatusHistoryEntry[];
  payment?: PaymentRecord;
  createdAt: string;
  updatedAt: string;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  ctaPrimaryText: string;
  ctaPrimaryLink: string;
  ctaSecondaryText: string;
  ctaSecondaryLink: string;
  desktopImage: string;
  mobileImage: string;
  sortOrder: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

export interface Announcement {
  id: string;
  text: string;
  priority: number;
  isActive: boolean;
}

export interface Review {
  id: string;
  productId: string;
  productName?: string;
  customerDisplayName: string;
  rating: number;
  comment: string;
  imageUrl: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}

export interface DiscountCoupon {
  id: string;
  code: string;
  type: 'PERCENTAGE' | 'FIXED';
  value: number;
  minOrderAmount: number;
  categoryId: string | null;
  productId: string | null;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
}

export interface SiteSettings {
  storeName: string;
  storeSubtitle: string;
  logoUrl: string;
  currency: string;
  language: string;
  timezone: string;
  announcementEnabled: boolean;
  facebookUrl: string;
  messengerUrl: string;
  instagramUrl: string;
  tiktokUrl: string;
  pinterestUrl: string;
  storyTitle: string;
  storyBody: string;
  storyImage: string;
  orderPrefix: string;
  reservationExpiryHours: number;
  defaultLowStockThreshold: number;
  defaultRemoteEstimate: string;
  seoTitle: string;
  seoDescription: string;
  socialShareImage: string;
  shippingPolicyText: string;
  privacyPolicyText: string;
  termsText: string;
  faqItems: { q: string; a: string }[];
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  customPermissions: Permission[];
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface InventoryMovement {
  id: string;
  productId: string;
  productName: string;
  delta: number;
  type: 'ADJUSTMENT' | 'RESTOCK' | 'RESERVE' | 'RELEASE' | 'SOLD';
  reason: string;
  actorName: string;
  createdAt: string;
}
