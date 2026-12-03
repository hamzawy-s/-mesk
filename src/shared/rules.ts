import type {
  AdminRole,
  DiscountCoupon,
  OrderStatus,
  PaymentStatus,
  Permission,
  StockStatus,
} from './types';

export interface OrderStatusMeta {
  code: OrderStatus;
  labelAr: string;
  customerHintAr: string;
  tone: 'ivory' | 'sandstone' | 'blue' | 'teal' | 'burgundy' | 'terracotta';
  stepIndex: number;
}

export const ORDER_STATUS_META: Record<OrderStatus, OrderStatusMeta> = {
  PENDING_CONFIRMATION: {
    code: 'PENDING_CONFIRMATION',
    labelAr: 'في انتظار تأكيد الطلب',
    customerHintAr: 'تم استلام طلبك بنجاح وبانتظار مراجعته وتأكيده.',
    tone: 'sandstone',
    stepIndex: 1,
  },
  AWAITING_PAYMENT: {
    code: 'AWAITING_PAYMENT',
    labelAr: 'تم تأكيد الطلب وبانتظار إتمام الدفع',
    customerHintAr: 'طلبك في انتظار إتمام الدفع عبر ماسنجر.',
    tone: 'sandstone',
    stepIndex: 2,
  },
  PAYMENT_UNDER_REVIEW: {
    code: 'PAYMENT_UNDER_REVIEW',
    labelAr: 'جاري مراجعة الدفع',
    customerHintAr: 'فريقنا يراجع حاليًا بيانات التحويل الخاصة بكِ.',
    tone: 'blue',
    stepIndex: 3,
  },
  PAID: {
    code: 'PAID',
    labelAr: 'تم تأكيد الدفع',
    customerHintAr: 'تم تأكيد الدفع بنجاح، وطلبك الآن قيد التجهيز.',
    tone: 'teal',
    stepIndex: 4,
  },
  PROCESSING: {
    code: 'PROCESSING',
    labelAr: 'جاري تجهيز الطلب',
    customerHintAr: 'نجهز قطعكِ المختارة بعناية وتغليف مِسك الخاص.',
    tone: 'blue',
    stepIndex: 5,
  },
  SHIPPED: {
    code: 'SHIPPED',
    labelAr: 'تم شحن الطلب',
    customerHintAr: 'تم تسليم طلبك لشركة الشحن وهو في مساره إليكِ.',
    tone: 'blue',
    stepIndex: 6,
  },
  OUT_FOR_DELIVERY: {
    code: 'OUT_FOR_DELIVERY',
    labelAr: 'الطلب في الطريق إليكِ',
    customerHintAr: 'مندوب التوصيل في طريقه إليكِ اليوم.',
    tone: 'teal',
    stepIndex: 7,
  },
  DELIVERED: {
    code: 'DELIVERED',
    labelAr: 'تم تسليم الطلب',
    customerHintAr: 'نتمنى أن ترافقكِ تفاصيل مِسك بكل سكينة وجمال.',
    tone: 'teal',
    stepIndex: 8,
  },
  CANCELLED: {
    code: 'CANCELLED',
    labelAr: 'تم إلغاء الطلب',
    customerHintAr: 'تم إلغاء الطلب وإعادة القطع المحجوزة للمخزون.',
    tone: 'terracotta',
    stepIndex: -1,
  },
  REFUNDED: {
    code: 'REFUNDED',
    labelAr: 'تم رد المبلغ',
    customerHintAr: 'تم رد قيمة الطلب بنجاح.',
    tone: 'burgundy',
    stepIndex: -2,
  },
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  UNPAID: 'بانتظار الدفع',
  UNDER_REVIEW: 'جاري مراجعة الدفع',
  PAID: 'تم تأكيد الدفع',
  REFUNDED: 'تم رد المبلغ',
};

export const ROLE_PERMISSIONS: Record<AdminRole, Permission[]> = {
  SUPER_ADMIN: [
    'manage_products',
    'manage_categories',
    'manage_inventory',
    'view_orders',
    'manage_orders',
    'confirm_payment',
    'manage_customers',
    'manage_shipping',
    'manage_content',
    'manage_reviews',
    'manage_discounts',
    'view_reports',
    'export_data',
    'manage_users',
    'manage_settings',
    'view_audit_logs',
  ],
  PRODUCT_MANAGER: [
    'manage_products',
    'manage_categories',
    'manage_inventory',
    'manage_discounts',
  ],
  ORDER_MANAGER: [
    'view_orders',
    'manage_orders',
    'manage_customers',
    'manage_shipping',
  ],
  CONTENT_MANAGER: [
    'manage_content',
    'manage_reviews',
  ],
};

export function hasAdminPermission(
  role: AdminRole,
  customPermissions: Permission[],
  required: Permission
): boolean {
  if (role === 'SUPER_ADMIN') return true;
  const base = ROLE_PERMISSIONS[role] || [];
  return base.includes(required) || customPermissions.includes(required);
}

const ARABIC_DIGITS: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

export function normalizeEgyptianPhone(input: string): string {
  const ascii = input
    .trim()
    .replace(/[٠-٩]/g, (d) => ARABIC_DIGITS[d] ?? d)
    .replace(/[\s\-()]/g, '');
  if (ascii.startsWith('+20')) {
    return '0' + ascii.slice(3);
  }
  if (ascii.startsWith('0020')) {
    return '0' + ascii.slice(4);
  }
  if (ascii.startsWith('20') && ascii.length === 12) {
    return '0' + ascii.slice(2);
  }
  return ascii;
}

export function validateEgyptianPhone(input: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = normalizeEgyptianPhone(input);
  if (!/^01[0125][0-9]{8}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'يرجى إدخال رقم هاتف مصري صحيح مكون من 11 رقمًا يبدأ بـ 010 أو 011 أو 012 أو 015.',
    };
  }
  return { valid: true, normalized };
}

export function computeStockStatus(
  availableQty: number,
  reservedQty: number,
  lowStockThreshold: number,
  isActive: boolean
): StockStatus {
  if (!isActive) return 'HIDDEN';
  const net = Math.max(0, availableQty - reservedQty);
  if (net <= 0) return 'OUT_OF_STOCK';
  if (net <= lowStockThreshold) return 'LOW_STOCK';
  return 'IN_STOCK';
}

export function isValidOrderTransition(
  current: OrderStatus,
  next: OrderStatus,
  options: { paymentStatus: PaymentStatus; allowUnpaidShipment?: boolean }
): { ok: boolean; reason?: string } {
  if (current === next) {
    return { ok: false, reason: 'الطلب في هذه الحالة بالفعل.' };
  }

  if (current === 'CANCELLED') {
    return { ok: false, reason: 'لا يمكن استكمال طلب ملغى.' };
  }

  if (current === 'REFUNDED') {
    return { ok: false, reason: 'تم رد مبلغ هذا الطلب ولا يمكن تغيير حالته.' };
  }

  if (next === 'REFUNDED') {
    if (options.paymentStatus !== 'PAID') {
      return { ok: false, reason: 'لا يمكن تسجيل رد مبلغ لطلب غير مدفوع.' };
    }
    return { ok: true };
  }

  if (next === 'CANCELLED') {
    if (current === 'DELIVERED') {
      return { ok: false, reason: 'لا يمكن إلغاء طلب تم تسليمه؛ يرجى استخدام خيار الاسترداد.' };
    }
    return { ok: true };
  }

  if (
    (next === 'PROCESSING' || next === 'SHIPPED' || next === 'OUT_FOR_DELIVERY' || next === 'DELIVERED') &&
    options.paymentStatus !== 'PAID' &&
    !options.allowUnpaidShipment
  ) {
    return {
      ok: false,
      reason: 'يجب تأكيد استلام الدفع أولًا قبل تجهيز أو شحن الطلب (ما لم يتم تفعيل استثناء معتمد).',
    };
  }

  if (next === 'PAID' && options.paymentStatus === 'PAID') {
    return { ok: false, reason: 'تم تأكيد الدفع لهذا الطلب مسبقًا.' };
  }

  const orderFlow: OrderStatus[] = [
    'PENDING_CONFIRMATION',
    'AWAITING_PAYMENT',
    'PAYMENT_UNDER_REVIEW',
    'PAID',
    'PROCESSING',
    'SHIPPED',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
  ];

  const currIdx = orderFlow.indexOf(current);
  const nextIdx = orderFlow.indexOf(next);
  if (currIdx !== -1 && nextIdx !== -1 && nextIdx < currIdx) {
    return { ok: false, reason: 'لا يمكن الرجوع بحالة الطلب إلى مرحلة سابقة.' };
  }

  return { ok: true };
}

export interface PricedLineInput {
  productId: string;
  categoryId: string;
  unitPrice: number;
  quantity: number;
}

export function calculateOrderTotals(params: {
  items: PricedLineInput[];
  shippingFee: number;
  coupon?: DiscountCoupon | null;
  now?: Date;
}): {
  subtotal: number;
  discountAmount: number;
  shippingFee: number;
  totalAmount: number;
  couponError?: string;
} {
  const subtotal = Math.round(
    params.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0) * 100
  ) / 100;

  let discountAmount = 0;
  let couponError: string | undefined;

  if (params.coupon) {
    const c = params.coupon;
    const now = params.now ?? new Date();

    if (!c.isActive) {
      couponError = 'كود الخصم غير مفعل حاليًا.';
    } else if (c.expiresAt && new Date(c.expiresAt).getTime() < now.getTime()) {
      couponError = 'انتهت صلاحية كود الخصم.';
    } else if (c.maxUses !== null && c.usedCount >= c.maxUses) {
      couponError = 'تم استنفاد الحد الأقصى لاستخدام هذا الكود.';
    } else if (subtotal < c.minOrderAmount) {
      couponError = `الحد الأدنى للطلب لتطبيق الكود هو ${c.minOrderAmount} ج.م.`;
    } else {
      const eligibleSubtotal = params.items
        .filter((it) => {
          if (c.productId && it.productId !== c.productId) return false;
          if (c.categoryId && it.categoryId !== c.categoryId) return false;
          return true;
        })
        .reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);

      if (eligibleSubtotal <= 0) {
        couponError = 'كود الخصم لا ينطبق على المنتجات المختارة.';
      } else if (c.type === 'PERCENTAGE') {
        discountAmount = Math.min(eligibleSubtotal, Math.round((eligibleSubtotal * c.value) / 100));
      } else {
        discountAmount = Math.min(eligibleSubtotal, c.value);
      }
    }
  }

  const shippingFee = Math.max(0, Math.round(params.shippingFee));
  const totalAmount = Math.max(0, Math.round(subtotal - discountAmount + shippingFee));

  return {
    subtotal,
    discountAmount,
    shippingFee,
    totalAmount,
    couponError,
  };
}

export function buildMessengerOrderPayload(params: {
  messengerDestination: string;
  orderNumber: string;
  customerName: string;
  itemsSummary: string;
  totalEgp: number;
}): { configured: boolean; url: string | null; message: string } {
  const message = [
    `مرحبًا مِسك، أود استكمال طلب رقم ${params.orderNumber}.`,
    ``,
    `الاسم: ${params.customerName}`,
    `المنتجات: ${params.itemsSummary}`,
    `الإجمالي: ${params.totalEgp} جنيه`,
    ``,
    `أرغب في استكمال إجراءات الدفع.`,
  ].join('\n');

  const dest = params.messengerDestination.trim();
  if (!dest) {
    return { configured: false, url: null, message };
  }

  try {
    const parsed = new URL(dest);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { configured: false, url: null, message };
    }
    parsed.searchParams.set('text', message);
    return { configured: true, url: parsed.toString(), message };
  } catch {
    return { configured: false, url: null, message };
  }
}

export function formatEgp(amount: number): string {
  return `${Math.round(amount).toLocaleString('en-US')} ج.م`;
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const guarded = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${guarded.replace(/"/g, '""')}"`;
}
