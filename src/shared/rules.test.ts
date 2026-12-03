import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMessengerOrderPayload,
  calculateOrderTotals,
  computeStockStatus,
  hasAdminPermission,
  isValidOrderTransition,
  sanitizeCsvCell,
  validateEgyptianPhone,
} from './rules';

test('validateEgyptianPhone normalizes Arabic digits and +20 prefix', () => {
  const res1 = validateEgyptianPhone('٠١٠١٢٣٤٥٦٧٨');
  assert.equal(res1.valid, true);
  assert.equal(res1.normalized, '01012345678');

  const res2 = validateEgyptianPhone('+20 112 345 6789');
  assert.equal(res2.valid, true);
  assert.equal(res2.normalized, '01123456789');

  const bad = validateEgyptianPhone('01912345678');
  assert.equal(bad.valid, false);
});

test('calculateOrderTotals applies percentage coupon and shipping accurately', () => {
  const result = calculateOrderTotals({
    items: [
      { productId: 'p1', categoryId: 'c1', unitPrice: 500, quantity: 2 },
    ],
    shippingFee: 65,
    coupon: {
      id: 'd1',
      code: 'MESK10',
      type: 'PERCENTAGE',
      value: 10,
      minOrderAmount: 300,
      categoryId: null,
      productId: null,
      maxUses: 100,
      usedCount: 5,
      expiresAt: null,
      isActive: true,
    },
  });

  assert.equal(result.subtotal, 1000);
  assert.equal(result.discountAmount, 100);
  assert.equal(result.shippingFee, 65);
  assert.equal(result.totalAmount, 965);
  assert.equal(result.couponError, undefined);
});

test('isValidOrderTransition blocks unpaid shipping unless explicitly allowed', () => {
  const blocked = isValidOrderTransition('AWAITING_PAYMENT', 'SHIPPED', {
    paymentStatus: 'UNPAID',
    allowUnpaidShipment: false,
  });
  assert.equal(blocked.ok, false);

  const allowedWithException = isValidOrderTransition('AWAITING_PAYMENT', 'SHIPPED', {
    paymentStatus: 'UNPAID',
    allowUnpaidShipment: true,
  });
  assert.equal(allowedWithException.ok, true);

  const cancelledBlocked = isValidOrderTransition('CANCELLED', 'PROCESSING', {
    paymentStatus: 'UNPAID',
  });
  assert.equal(cancelledBlocked.ok, false);
});

test('computeStockStatus accounts for reserved stock and threshold', () => {
  assert.equal(computeStockStatus(10, 2, 3, true), 'IN_STOCK');
  assert.equal(computeStockStatus(5, 2, 3, true), 'LOW_STOCK');
  assert.equal(computeStockStatus(3, 3, 3, true), 'OUT_OF_STOCK');
  assert.equal(computeStockStatus(10, 0, 3, false), 'HIDDEN');
});

test('hasAdminPermission enforces RBAC matrix and custom overrides', () => {
  assert.equal(hasAdminPermission('PRODUCT_MANAGER', [], 'confirm_payment'), false);
  assert.equal(hasAdminPermission('ORDER_MANAGER', [], 'confirm_payment'), false);
  assert.equal(hasAdminPermission('ORDER_MANAGER', ['confirm_payment'], 'confirm_payment'), true);
  assert.equal(hasAdminPermission('SUPER_ADMIN', [], 'manage_settings'), true);
});

test('buildMessengerOrderPayload requires valid configured URL and escapes message', () => {
  const unconfigured = buildMessengerOrderPayload({
    messengerDestination: '',
    orderNumber: 'MESK-2026-000001',
    customerName: 'سارة أحمد',
    itemsSummary: 'شال كشمير × 1',
    totalEgp: 720,
  });
  assert.equal(unconfigured.configured, false);
  assert.equal(unconfigured.url, null);
  assert.match(unconfigured.message, /MESK-2026-000001/);

  const configured = buildMessengerOrderPayload({
    messengerDestination: 'https://m.me/mesk.boutique.eg',
    orderNumber: 'MESK-2026-000001',
    customerName: 'سارة أحمد',
    itemsSummary: 'شال كشمير × 1',
    totalEgp: 720,
  });
  assert.equal(configured.configured, true);
  assert.ok(configured.url?.includes('text='));
});

test('sanitizeCsvCell neutralizes spreadsheet formula injection', () => {
  assert.equal(sanitizeCsvCell('=CMD()'), `"'=CMD()"`);
  assert.equal(sanitizeCsvCell('عادي "نص"'), `"عادي ""نص"""`);
});
