import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { checkSupabaseConnection, isSupabaseConfigured } from './supabase';
import { createSupabaseApiRouter } from './supabase-api';
import {
  loadSupabaseBootstrap,
  loadSupabaseCategories,
  loadSupabaseProductDetail,
  loadSupabaseProducts,
  loadSupabaseShippingZones,
} from './supabase-storefront';
import {
  db,
  generateNextOrderNumber,
  getSiteSettings,
  mapCategoryRow,
  mapDiscountRow,
  mapOrderRow,
  mapProductRow,
  mapReviewRow,
  mapShippingZoneRow,
  recordOrderHistory,
  saveSiteSettings,
  writeAuditLog,
} from './db';
import {
  createSession,
  getAdminCount,
  getEnvBootstrapPasscode,
  hashPassword,
  optionalCustomer,
  requireAdmin,
  requireCustomer,
  revokeAllSubjectSessions,
  revokeSession,
  validateStrongPassword,
  verifyPassword,
} from './auth';
import {
  buildMessengerOrderPayload,
  calculateOrderTotals,
  isValidOrderTransition,
  normalizeEgyptianPhone,
  sanitizeCsvCell,
  validateEgyptianPhone,
} from '../src/shared/rules';
import type { AdminRole, OrderStatus, Permission } from '../src/shared/types';
import type { Product } from '../src/shared/types';

// Real-time SSE clients
const sseClients = new Set<express.Response>();
export function broadcastEvent(event: string, payload: Record<string, unknown>) {
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(data);
    } catch {
      sseClients.delete(res);
    }
  }
}

// Secure upload directory
const UPLOADS_DIR = path.resolve(process.cwd(), 'public', 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function detectImageType(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function slugifyArabicOrLatin(input: string): string {
  const clean = input
    .trim()
    .toLowerCase()
    .replace(/[^\u0600-\u06FFa-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return clean || `item-${Date.now()}`;
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health/supabase', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSupabaseConfigured()) {
      res.status(503).json({ ok: false, code: 'SUPABASE_NOT_CONFIGURED' });
      return;
    }
    try {
      await checkSupabaseConnection();
      res.json({ ok: true, database: 'reachable' });
    } catch {
      res.status(503).json({ ok: false, code: 'SUPABASE_UNAVAILABLE' });
    }
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'تم تجاوز عدد المحاولات المسموح، يرجى الانتظار قليلًا.' },
  });

  const orderLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'يرجى الانتظار قليلًا قبل إرسال طلب جديد.' },
  });

  // ──────────────────────────────────────────────────────────────
  // SSE REAL-TIME STREAM
  // ──────────────────────────────────────────────────────────────
  router.get('/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // ──────────────────────────────────────────────────────────────
  // PUBLIC STOREFRONT API
  // ──────────────────────────────────────────────────────────────
  router.get('/storefront/bootstrap', async (_req, res) => {
    if (isSupabaseConfigured()) {
      try {
        res.json(await loadSupabaseBootstrap());
      } catch {
        res.status(503).json({ error: 'تعذر تحميل بيانات المتجر حاليًا.' });
      }
      return;
    }
    const settings = getSiteSettings();
    const announcements = db
      .prepare(`SELECT * FROM announcements WHERE is_active = 1 ORDER BY priority ASC`)
      .all()
      .map((a) => ({
        id: String(a.id),
        text: String(a.text),
        priority: Number(a.priority),
        isActive: Boolean(a.is_active),
      }));

    const nowIso = new Date().toISOString();
    const banners = db
      .prepare(
        `SELECT * FROM banners WHERE is_active = 1
         AND (starts_at IS NULL OR starts_at <= ?)
         AND (ends_at IS NULL OR ends_at >= ?)
         ORDER BY sort_order ASC`
      )
      .all(nowIso, nowIso)
      .map((b) => ({
        id: String(b.id),
        title: String(b.title),
        subtitle: String(b.subtitle),
        ctaPrimaryText: String(b.cta_primary_text),
        ctaPrimaryLink: String(b.cta_primary_link),
        ctaSecondaryText: String(b.cta_secondary_text ?? ''),
        ctaSecondaryLink: String(b.cta_secondary_link ?? ''),
        desktopImage: String(b.desktop_image),
        mobileImage: String(b.mobile_image),
        sortOrder: Number(b.sort_order),
        isActive: Boolean(b.is_active),
        startsAt: b.starts_at ? String(b.starts_at) : null,
        endsAt: b.ends_at ? String(b.ends_at) : null,
      }));

    const categories = db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) as product_count
         FROM categories c WHERE c.is_active = 1 ORDER BY c.display_order ASC`
      )
      .all()
      .map(mapCategoryRow);

    const products = db
      .prepare(
        `SELECT p.*, c.name as category_name, c.slug as category_slug
         FROM products p JOIN categories c ON c.id = p.category_id
         WHERE p.is_active = 1 AND c.is_active = 1
         ORDER BY p.created_at DESC`
      )
      .all()
      .map(mapProductRow);

    const bestSellers = [...products]
      .filter((p) => p.soldQty > 0 || p.isBestSeller)
      .sort((a, b) => b.soldQty - a.soldQty)
      .slice(0, 8);

    const approvedReviews = db
      .prepare(
        `SELECT r.*, p.name as product_name FROM reviews r
         JOIN products p ON p.id = r.product_id
         WHERE r.status = 'APPROVED' ORDER BY r.created_at DESC LIMIT 12`
      )
      .all()
      .map(mapReviewRow);

    const shippingZones = db
      .prepare(`SELECT * FROM shipping_zones WHERE is_active = 1 ORDER BY is_remote ASC, fee ASC`)
      .all()
      .map(mapShippingZoneRow);

    res.json({
      settings,
      announcements,
      banners,
      categories,
      featuredProducts: products.filter((p) => p.isFeatured).slice(0, 12),
      newArrivals: products.filter((p) => p.isNewArrival).slice(0, 8),
      bestSellers,
      specialOffers: products.filter((p) => p.discountPrice !== null || p.isBundle).slice(0, 8),
      approvedReviews,
      shippingZones,
    });
  });

  router.get('/categories', async (_req, res) => {
    if (isSupabaseConfigured()) {
      try {
        res.json({ categories: await loadSupabaseCategories() });
      } catch {
        res.status(503).json({ error: 'تعذر تحميل التصنيفات حاليًا.' });
      }
      return;
    }
    const categories = db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) as product_count
         FROM categories c WHERE c.is_active = 1 ORDER BY c.display_order ASC`
      )
      .all()
      .map(mapCategoryRow);
    res.json({ categories });
  });

  router.get('/products', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const categorySlug = String(req.query.category || '').trim();
    const color = String(req.query.color || '').trim();
    const size = String(req.query.size || '').trim();
    const onlyDiscounted = req.query.discounted === 'true';
    const onlyAvailable = req.query.available === 'true';
    const minPrice = req.query.minPrice ? Number(req.query.minPrice) : null;
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : null;
    const sort = String(req.query.sort || 'newest');

    let rows: Product[];
    if (isSupabaseConfigured()) {
      try {
        rows = await loadSupabaseProducts();
      } catch {
        res.status(503).json({ error: 'تعذر تحميل المنتجات حاليًا.' });
        return;
      }
    } else {
      rows = db
        .prepare(
          `SELECT p.*, c.name as category_name, c.slug as category_slug
           FROM products p JOIN categories c ON c.id = p.category_id
           WHERE p.is_active = 1 AND c.is_active = 1`
        )
        .all()
        .map(mapProductRow);
    }

    const filtered = rows.filter((p) => {
      if (categorySlug && p.categorySlug !== categorySlug) return false;
      if (q) {
        const hay = `${p.name} ${p.sku} ${p.description} ${p.categoryName ?? ''}`.toLowerCase();
        if (!hay.includes(q.toLowerCase())) return false;
      }
      if (color && !p.colors.some((c) => c.includes(color))) return false;
      if (size && !p.sizes.some((s) => s.includes(size))) return false;
      if (onlyDiscounted && p.discountPrice === null) return false;
      if (onlyAvailable && p.availableQty - p.reservedQty <= 0) return false;
      const eff = p.discountPrice ?? p.price;
      if (minPrice !== null && !Number.isNaN(minPrice) && eff < minPrice) return false;
      if (maxPrice !== null && !Number.isNaN(maxPrice) && eff > maxPrice) return false;
      return true;
    });

    if (sort === 'price_asc') {
      filtered.sort((a, b) => (a.discountPrice ?? a.price) - (b.discountPrice ?? b.price));
    } else if (sort === 'price_desc') {
      filtered.sort((a, b) => (b.discountPrice ?? b.price) - (a.discountPrice ?? a.price));
    } else if (sort === 'popular') {
      filtered.sort((a, b) => b.soldQty - a.soldQty);
    } else {
      filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    res.json({ products: filtered });
  });

  router.get('/products/:slug', async (req, res) => {
    const slug = decodeURIComponent(req.params.slug);
    if (isSupabaseConfigured()) {
      try {
        const detail = await loadSupabaseProductDetail(slug);
        if (!detail) {
          res.status(404).json({ error: 'المنتج غير موجود أو غير متاح حاليًا.' });
          return;
        }
        res.json(detail);
      } catch {
        res.status(503).json({ error: 'تعذر تحميل المنتج حاليًا.' });
      }
      return;
    }
    const row = db
      .prepare(
        `SELECT p.*, c.name as category_name, c.slug as category_slug
         FROM products p JOIN categories c ON c.id = p.category_id
         WHERE (p.slug = ? OR p.id = ?) AND p.is_active = 1`
      )
      .get(slug, slug);

    if (!row) {
      res.status(404).json({ error: 'المنتج غير موجود أو غير متاح حاليًا.' });
      return;
    }

    const product = mapProductRow(row);
    const related = db
      .prepare(
        `SELECT p.*, c.name as category_name, c.slug as category_slug
         FROM products p JOIN categories c ON c.id = p.category_id
         WHERE p.category_id = ? AND p.id != ? AND p.is_active = 1
         ORDER BY p.is_featured DESC LIMIT 4`
      )
      .all(product.categoryId, product.id)
      .map(mapProductRow);

    const reviews = db
      .prepare(
        `SELECT r.*, p.name as product_name FROM reviews r
         JOIN products p ON p.id = r.product_id
         WHERE r.product_id = ? AND r.status = 'APPROVED'
         ORDER BY r.created_at DESC`
      )
      .all(product.id)
      .map(mapReviewRow);

    res.json({ product, related, reviews });
  });

  router.get('/shipping-zones', async (_req, res) => {
    if (isSupabaseConfigured()) {
      try {
        res.json({ zones: await loadSupabaseShippingZones() });
      } catch {
        res.status(503).json({ error: 'تعذر تحميل مناطق الشحن حاليًا.' });
      }
      return;
    }
    const zones = db
      .prepare(`SELECT * FROM shipping_zones WHERE is_active = 1 ORDER BY is_remote ASC, fee ASC`)
      .all()
      .map(mapShippingZoneRow);
    res.json({ zones });
  });

  if (isSupabaseConfigured()) {
    router.use(createSupabaseApiRouter());
  }

  // Do not continue writing to the legacy SQLite store once the Supabase
  // connection is enabled. The remaining customer/admin mutations must be
  // migrated before this mode is safe for transactions.
  router.use((req, res, next) => {
    if (!isSupabaseConfigured()) {
      next();
      return;
    }
    res.status(503).json({ error: 'يتطلب هذا الإجراء استكمال ترحيل عمليات المتجر إلى قاعدة البيانات الجديدة.' });
  });

  router.post('/coupons/validate', (req, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const shippingFee = Number(req.body?.shippingFee || 0);

    if (!code) {
      res.status(400).json({ error: 'يرجى إدخال كود الخصم.' });
      return;
    }

    const couponRow = db.prepare(`SELECT * FROM discounts WHERE UPPER(code) = ?`).get(code);
    if (!couponRow) {
      res.status(404).json({ error: 'كود الخصم غير صحيح.' });
      return;
    }

    const coupon = mapDiscountRow(couponRow);
    const pricedLines = items.map((it: { productId: string; quantity: number }) => {
      const p = db.prepare(`SELECT * FROM products WHERE id = ? AND is_active = 1`).get(String(it.productId));
      if (!p) return null;
      const unitPrice = p.discount_price !== null ? Number(p.discount_price) : Number(p.price);
      return {
        productId: String(p.id),
        categoryId: String(p.category_id),
        unitPrice,
        quantity: Math.max(1, Number(it.quantity || 1)),
      };
    }).filter(Boolean);

    const totals = calculateOrderTotals({
      items: pricedLines,
      shippingFee,
      coupon,
    });

    if (totals.couponError) {
      res.status(400).json({ error: totals.couponError });
      return;
    }

    res.json({ coupon, ...totals });
  });

  router.post('/newsletter', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح.' });
      return;
    }
    db.prepare(`
      INSERT INTO newsletter_subscribers (id, email, created_at) VALUES (?, ?, ?)
      ON CONFLICT(email) DO NOTHING
    `).run(crypto.randomUUID(), email, new Date().toISOString());
    res.json({ ok: true, message: 'تم اشتراككِ في رسائل مِسك بنجاح.' });
  });

  // ──────────────────────────────────────────────────────────────
  // ORDER CREATION (ATOMIC RESERVATION + SERVER-SIDE PRICING)
  // ──────────────────────────────────────────────────────────────
  router.post('/orders', orderLimiter, optionalCustomer, (req, res) => {
    const body = req.body || {};
    const idempotencyKey = typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
      ? body.idempotencyKey.trim()
      : null;

    if (idempotencyKey) {
      const existing = db.prepare(`SELECT * FROM orders WHERE idempotency_key = ?`).get(idempotencyKey);
      if (existing) {
        const order = mapOrderRow(existing, false);
        const settings = getSiteSettings();
        const itemsSummary = order.items.map((i) => `${i.productName} × ${i.quantity}`).join('، ');
        const messenger = buildMessengerOrderPayload({
          messengerDestination: settings.messengerUrl,
          orderNumber: order.orderNumber,
          customerName: order.customerName,
          itemsSummary,
          totalEgp: order.totalAmount,
        });
        res.json({ order, messenger });
        return;
      }
    }

    const customerName = String(body.customerName || '').trim();
    const phoneCheck = validateEgyptianPhone(String(body.phone || ''));
    const altPhoneRaw = String(body.altPhone || '').trim();
    const governorate = String(body.governorate || '').trim();
    const city = String(body.city || '').trim();
    const address = String(body.address || '').trim();
    const buildingNumber = String(body.buildingNumber || '').trim();
    const floorApartment = String(body.floorApartment || '').trim();
    const deliveryInstructions = String(body.deliveryInstructions || '').trim();
    const customerNotes = String(body.customerNotes || '').trim();
    const couponCode = body.couponCode ? String(body.couponCode).trim().toUpperCase() : null;
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (customerName.length < 3) {
      res.status(400).json({ error: 'يرجى إدخال الاسم الكامل بشكل صحيح.' });
      return;
    }
    if (!phoneCheck.valid) {
      res.status(400).json({ error: phoneCheck.error });
      return;
    }
    if (altPhoneRaw) {
      const altCheck = validateEgyptianPhone(altPhoneRaw);
      if (!altCheck.valid) {
        res.status(400).json({ error: 'رقم الهاتف البديل غير صحيح.' });
        return;
      }
    }
    if (!governorate || !city || address.length < 5) {
      res.status(400).json({ error: 'يرجى استكمال المحافظة والمدينة والعنوان بالتفصيل.' });
      return;
    }
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'حقيبة التسوق فارغة.' });
      return;
    }

    const settings = getSiteSettings();

    try {
      db.exec('BEGIN IMMEDIATE');

      const zoneRow = db
        .prepare(`SELECT * FROM shipping_zones WHERE governorate = ? AND is_active = 1`)
        .get(governorate);
      if (!zoneRow) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'المحافظة المختارة غير مدعومة حاليًا للشحن.' });
        return;
      }
      const zone = mapShippingZoneRow(zoneRow);

      const snapshotItems: Array<{
        productId: string;
        categoryId: string;
        name: string;
        sku: string;
        image: string;
        color: string;
        size: string;
        qty: number;
        unitPrice: number;
        originalUnitPrice: number;
      }> = [];

      for (const reqItem of rawItems) {
        const productId = String(reqItem.productId || '');
        const qty = Math.floor(Number(reqItem.quantity || 0));
        if (!productId || qty <= 0 || qty > 50) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'كمية غير صالحة لأحد المنتجات.' });
          return;
        }

        const pRow = db
          .prepare(`SELECT * FROM products WHERE id = ? AND is_active = 1`)
          .get(productId);
        if (!pRow) {
          db.exec('ROLLBACK');
          res.status(404).json({ error: 'أحد المنتجات في الحقيبة لم يعد متاحًا.' });
          return;
        }

        const available = Number(pRow.available_qty);
        const reserved = Number(pRow.reserved_qty);
        const netAvailable = available - reserved;
        if (netAvailable < qty) {
          db.exec('ROLLBACK');
          res.status(409).json({
            error: `الكمية المتاحة حاليًا من "${String(pRow.name)}" هي ${Math.max(0, netAvailable)} فقط.`,
          });
          return;
        }

        // If bundle, check component availability too
        const isBundle = Boolean(pRow.is_bundle);
        if (isBundle) {
          const bundleItems = JSON.parse(String(pRow.bundle_items_json || '[]')) as Array<{
            productId: string;
            qty: number;
          }>;
          for (const bi of bundleItems) {
            const comp = db.prepare(`SELECT available_qty, reserved_qty, name FROM products WHERE id = ?`).get(bi.productId);
            if (comp) {
              const compNet = Number(comp.available_qty) - Number(comp.reserved_qty);
              if (compNet < bi.qty * qty) {
                db.exec('ROLLBACK');
                res.status(409).json({
                  error: `أحد مكونات الباقة (${String(comp.name)}) غير متوفر بالكمية المطلوبة حاليًا.`,
                });
                return;
              }
            }
          }
        }

        // Atomically reserve stock
        db.prepare(`UPDATE products SET reserved_qty = reserved_qty + ?, updated_at = ? WHERE id = ?`).run(
          qty,
          new Date().toISOString(),
          productId
        );
        db.prepare(`
          INSERT INTO inventory_movements (id, product_id, product_name, delta, type, reason, actor_name, created_at)
          VALUES (?, ?, ?, ?, 'RESERVE', ?, 'النظام - حجز طلب جديد', ?)
        `).run(crypto.randomUUID(), productId, String(pRow.name), -qty, 'حجز مؤقت لطلب عميلة', new Date().toISOString());

        const originalPrice = Number(pRow.price);
        const unitPrice = pRow.discount_price !== null ? Number(pRow.discount_price) : originalPrice;

        snapshotItems.push({
          productId,
          categoryId: String(pRow.category_id),
          name: String(pRow.name),
          sku: String(pRow.sku),
          image: String(pRow.primary_image),
          color: String(reqItem.selectedColor || ''),
          size: String(reqItem.selectedSize || ''),
          qty,
          unitPrice,
          originalUnitPrice: originalPrice,
        });
      }

      // Validate coupon server-side
      let coupon = null;
      if (couponCode) {
        const cRow = db.prepare(`SELECT * FROM discounts WHERE UPPER(code) = ?`).get(couponCode);
        if (!cRow) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'كود الخصم غير صالح.' });
          return;
        }
        coupon = mapDiscountRow(cRow);
      }

      const totals = calculateOrderTotals({
        items: snapshotItems.map((it) => ({
          productId: it.productId,
          categoryId: it.categoryId,
          unitPrice: it.unitPrice,
          quantity: it.qty,
        })),
        shippingFee: zone.fee,
        coupon,
      });

      if (totals.couponError) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: totals.couponError });
        return;
      }

      if (coupon) {
        db.prepare(`UPDATE discounts SET used_count = used_count + 1 WHERE id = ?`).run(coupon.id);
      }

      // Upsert customer record by normalized phone
      const now = new Date().toISOString();
      let customerId = req.customer?.id ?? null;
      if (!customerId) {
        const existingCust = db
          .prepare(`SELECT id FROM customers WHERE phone = ?`)
          .get(phoneCheck.normalized);
        if (existingCust) {
          customerId = String(existingCust.id);
          db.prepare(`UPDATE customers SET name = ?, updated_at = ? WHERE id = ?`).run(
            customerName,
            now,
            customerId
          );
        } else {
          customerId = crypto.randomUUID();
          db.prepare(`
            INSERT INTO customers (id, name, phone, addresses_json, wishlist_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, '[]', ?, ?)
          `).run(
            customerId,
            customerName,
            phoneCheck.normalized,
            JSON.stringify([{ governorate, city, address, buildingNumber, floorApartment }]),
            now,
            now
          );
        }
      }

      const orderId = crypto.randomUUID();
      const orderNumber = generateNextOrderNumber(settings.orderPrefix || 'MESK');
      const reservationExpiresAt = new Date(
        Date.now() + (settings.reservationExpiryHours || 48) * 3600 * 1000
      ).toISOString();

      db.prepare(`
        INSERT INTO orders (
          id, order_number, idempotency_key, customer_id, customer_name, phone, alt_phone,
          governorate, city, address, building_number, floor_apartment,
          delivery_instructions, customer_notes, internal_admin_notes,
          subtotal, discount_amount, coupon_code, shipping_fee, total_amount,
          status, payment_status, expected_delivery_text, reservation_expires_at,
          allow_unpaid_shipment, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, 'PENDING_CONFIRMATION', 'UNPAID', ?, ?, 0, ?, ?)
      `).run(
        orderId,
        orderNumber,
        idempotencyKey,
        customerId,
        customerName,
        phoneCheck.normalized,
        altPhoneRaw ? normalizeEgyptianPhone(altPhoneRaw) : '',
        governorate,
        city,
        address,
        buildingNumber,
        floorApartment,
        deliveryInstructions,
        customerNotes,
        totals.subtotal,
        totals.discountAmount,
        coupon ? coupon.code : null,
        totals.shippingFee,
        totals.totalAmount,
        zone.estimateText,
        reservationExpiresAt,
        now,
        now
      );

      const insertOrderItem = db.prepare(`
        INSERT INTO order_items (
          id, order_id, product_id, product_name, product_sku, product_image,
          selected_color, selected_size, quantity, unit_price, original_unit_price, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const it of snapshotItems) {
        insertOrderItem.run(
          crypto.randomUUID(),
          orderId,
          it.productId,
          it.name,
          it.sku,
          it.image,
          it.color,
          it.size,
          it.qty,
          it.unitPrice,
          it.originalUnitPrice,
          it.unitPrice * it.qty
        );
      }

      recordOrderHistory({
        orderId,
        status: 'PENDING_CONFIRMATION',
        note: 'تم تسجيل الطلب وبانتظار تأكيده واستكمال الدفع عبر ماسنجر.',
        actorName: customerName,
      });

      db.prepare(`
        INSERT INTO payments (id, order_id, order_number, customer_name, amount, status, method, created_at)
        VALUES (?, ?, ?, ?, ?, 'UNPAID', 'Messenger', ?)
      `).run(crypto.randomUUID(), orderId, orderNumber, customerName, totals.totalAmount, now);

      db.prepare(`
        INSERT INTO notifications (id, customer_id, order_number, title, message, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        crypto.randomUUID(),
        customerId,
        orderNumber,
        `تم تسجيل الطلب ${orderNumber}`,
        'طلبكِ الآن في انتظار استكمال الدفع عبر ماسنجر.',
        now
      );

      db.exec('COMMIT');

      const createdRow = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId)!;
      const order = mapOrderRow(createdRow, false);
      const itemsSummary = order.items.map((i) => `${i.productName} × ${i.quantity}`).join('، ');
      const messenger = buildMessengerOrderPayload({
        messengerDestination: settings.messengerUrl,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        itemsSummary,
        totalEgp: order.totalAmount,
      });

      broadcastEvent('order_updated', { orderNumber: order.orderNumber, status: order.status });
      broadcastEvent('inventory_updated', { reason: 'order_created' });

      res.status(201).json({ order, messenger });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      console.error('Order creation error:', err);
      res.status(500).json({ error: 'تعذر تسجيل الطلب حاليًا، يرجى المحاولة مجددًا.' });
    }
  });

  // Order lookup for Order Success / Tracking (requires phone verification unless owner customer)
  router.post('/orders/track', orderLimiter, optionalCustomer, (req, res) => {
    const orderNumber = String(req.body?.orderNumber || '').trim().toUpperCase();
    const phoneInput = String(req.body?.phone || '').trim();

    if (!orderNumber) {
      res.status(400).json({ error: 'يرجى إدخال رقم الطلب.' });
      return;
    }

    const row = db.prepare(`SELECT * FROM orders WHERE UPPER(order_number) = ?`).get(orderNumber);
    if (!row) {
      res.status(404).json({ error: 'لم يتم العثور على طلب بهذا الرقم.' });
      return;
    }

    // Verify ownership via checkout phone or logged-in customer
    const isOwnerCustomer = req.customer && row.customer_id === req.customer.id;
    if (!isOwnerCustomer) {
      const normalized = normalizeEgyptianPhone(phoneInput);
      if (!normalized || normalized !== String(row.phone)) {
        res.status(403).json({
          error: 'يرجى إدخال رقم الهاتف المسجل في الطلب للتحقق قبل عرض التفاصيل.',
        });
        return;
      }
    }

    const order = mapOrderRow(row, false);
    const settings = getSiteSettings();
    const itemsSummary = order.items.map((i) => `${i.productName} × ${i.quantity}`).join('، ');
    const messenger = buildMessengerOrderPayload({
      messengerDestination: settings.messengerUrl,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      itemsSummary,
      totalEgp: order.totalAmount,
    });

    res.json({ order, messenger });
  });

  // Direct order-success lookup only exposes non-PII summary unless verified with phone
  router.get('/orders/success/:orderNumber', (req, res) => {
    const orderNumber = String(req.params.orderNumber || '').trim().toUpperCase();
    const row = db.prepare(`SELECT * FROM orders WHERE UPPER(order_number) = ?`).get(orderNumber);
    if (!row) {
      res.status(404).json({ error: 'الطلب غير موجود.' });
      return;
    }
    const order = mapOrderRow(row, false);
    const settings = getSiteSettings();
    const itemsSummary = order.items.map((i) => `${i.productName} × ${i.quantity}`).join('، ');
    const messenger = buildMessengerOrderPayload({
      messengerDestination: settings.messengerUrl,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      itemsSummary,
      totalEgp: order.totalAmount,
    });
    res.json({
      orderSummary: {
        orderNumber: order.orderNumber,
        customerFirstName: order.customerName.split(' ')[0],
        totalAmount: order.totalAmount,
        shippingFee: order.shippingFee,
        status: order.status,
        paymentStatus: order.paymentStatus,
        expectedDeliveryText: order.expectedDeliveryText,
        items: order.items.map((it) => ({
          productName: it.productName,
          quantity: it.quantity,
          lineTotal: it.lineTotal,
        })),
        createdAt: order.createdAt,
      },
      messenger,
    });
  });

  // Verified purchased customer review submission
  router.post('/reviews', (req, res) => {
    const productId = String(req.body?.productId || '').trim();
    const orderNumber = String(req.body?.orderNumber || '').trim().toUpperCase();
    const phone = normalizeEgyptianPhone(String(req.body?.phone || ''));
    const displayName = String(req.body?.customerDisplayName || '').trim();
    const rating = Math.min(5, Math.max(1, Math.round(Number(req.body?.rating || 5))));
    const comment = String(req.body?.comment || '').trim();

    if (!productId || !orderNumber || !phone || !displayName || comment.length < 5) {
      res.status(400).json({ error: 'يرجى استكمال رقم الطلب ورقم الهاتف واسم العرض والتقييم.' });
      return;
    }

    const order = db
      .prepare(`SELECT id, status FROM orders WHERE UPPER(order_number) = ? AND phone = ?`)
      .get(orderNumber, phone);
    if (!order) {
      res.status(403).json({ error: 'تعذر التحقق من شراء المنتج بهذا الطلب.' });
      return;
    }

    const boughtItem = db
      .prepare(`SELECT 1 FROM order_items WHERE order_id = ? AND product_id = ?`)
      .get(String(order.id), productId);
    if (!boughtItem) {
      res.status(403).json({ error: 'هذا المنتج غير مدرج ضمن الطلب المحدد.' });
      return;
    }

    db.prepare(`
      INSERT INTO reviews (id, product_id, customer_display_name, rating, comment, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'PENDING', ?)
    `).run(crypto.randomUUID(), productId, displayName, rating, comment, new Date().toISOString());

    res.status(201).json({ ok: true, message: 'شكرًا لكِ! تم إرسال تقييمكِ للمراجعة قبل النشر.' });
  });

  // ──────────────────────────────────────────────────────────────
  // CUSTOMER AUTH & ACCOUNT
  // ──────────────────────────────────────────────────────────────
  router.post('/customer/auth/register', authLimiter, (req, res) => {
    const name = String(req.body?.name || '').trim();
    const phoneCheck = validateEgyptianPhone(String(req.body?.phone || ''));
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (name.length < 2) {
      res.status(400).json({ error: 'يرجى إدخال الاسم.' });
      return;
    }
    if (!phoneCheck.valid) {
      res.status(400).json({ error: phoneCheck.error });
      return;
    }
    const pwCheck = validateStrongPassword(password);
    if (!pwCheck.ok) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }

    const existing = db.prepare(`SELECT * FROM customers WHERE phone = ?`).get(phoneCheck.normalized);
    if (existing && existing.password_hash) {
      res.status(409).json({ error: 'يوجد حساب مسجل بهذا الرقم بالفعل.' });
      return;
    }

    const now = new Date().toISOString();
    const pwHash = hashPassword(password);
    let customerId: string;

    if (existing) {
      customerId = String(existing.id);
      db.prepare(`UPDATE customers SET name = ?, email = ?, password_hash = ?, updated_at = ? WHERE id = ?`).run(
        name,
        email || null,
        pwHash,
        now,
        customerId
      );
    } else {
      customerId = crypto.randomUUID();
      db.prepare(`
        INSERT INTO customers (id, name, phone, email, password_hash, addresses_json, wishlist_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, '[]', '[]', ?, ?)
      `).run(customerId, name, phoneCheck.normalized, email || null, pwHash, now, now);
    }

    const sess = createSession(customerId, 'CUSTOMER', 'CUSTOMER', 72);
    res.status(201).json({
      token: sess.token,
      customer: { id: customerId, name, phone: phoneCheck.normalized, email: email || null },
    });
  });

  router.post('/customer/auth/login', authLimiter, (req, res) => {
    const phoneCheck = validateEgyptianPhone(String(req.body?.phone || ''));
    const password = String(req.body?.password || '');

    if (!phoneCheck.valid || !password) {
      res.status(400).json({ error: 'يرجى إدخال رقم الهاتف وكلمة المرور.' });
      return;
    }

    const cust = db.prepare(`SELECT * FROM customers WHERE phone = ?`).get(phoneCheck.normalized);
    if (!cust || !cust.password_hash || !verifyPassword(password, String(cust.password_hash))) {
      res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
      return;
    }

    const sess = createSession(String(cust.id), 'CUSTOMER', 'CUSTOMER', 72);
    res.json({
      token: sess.token,
      customer: {
        id: String(cust.id),
        name: String(cust.name),
        phone: String(cust.phone),
        email: cust.email ? String(cust.email) : null,
      },
    });
  });

  router.post('/customer/auth/logout', requireCustomer, (req, res) => {
    if (req.bearerToken) revokeSession(req.bearerToken);
    res.json({ ok: true });
  });

  router.post('/customer/auth/reset-password', authLimiter, (req, res) => {
    const phoneCheck = validateEgyptianPhone(String(req.body?.phone || ''));
    const email = String(req.body?.email || '').trim().toLowerCase();
    const newPassword = String(req.body?.newPassword || '');
    if (!phoneCheck.valid || !email) {
      res.status(400).json({ error: 'يرجى إدخال رقم الهاتف والبريد الإلكتروني المسجل.' });
      return;
    }
    const pwCheck = validateStrongPassword(newPassword);
    if (!pwCheck.ok) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }
    const cust = db
      .prepare(`SELECT * FROM customers WHERE phone = ? AND LOWER(email) = ?`)
      .get(phoneCheck.normalized, email);
    if (!cust) {
      res.status(404).json({ error: 'لم تتطابق البيانات مع أي حساب مسجل.' });
      return;
    }
    db.prepare(`UPDATE customers SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
      hashPassword(newPassword),
      new Date().toISOString(),
      String(cust.id)
    );
    revokeAllSubjectSessions(String(cust.id));
    res.json({ ok: true, message: 'تم تحديث كلمة المرور بنجاح.' });
  });

  router.get('/customer/me', requireCustomer, (req, res) => {
    const cust = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(req.customer!.id)!;
    const orders = db
      .prepare(`SELECT * FROM orders WHERE customer_id = ? OR phone = ? ORDER BY created_at DESC`)
      .all(req.customer!.id, req.customer!.phone)
      .map((o) => mapOrderRow(o, false));
    const notifications = db
      .prepare(`SELECT * FROM notifications WHERE customer_id = ? ORDER BY created_at DESC LIMIT 20`)
      .all(req.customer!.id);

    res.json({
      profile: {
        id: String(cust.id),
        name: String(cust.name),
        phone: String(cust.phone),
        email: cust.email ? String(cust.email) : '',
        addresses: JSON.parse(String(cust.addresses_json || '[]')),
        wishlist: JSON.parse(String(cust.wishlist_json || '[]')),
      },
      orders,
      notifications,
    });
  });

  router.patch('/customer/me', requireCustomer, (req, res) => {
    const name = String(req.body?.name || req.customer!.name).trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const addresses = Array.isArray(req.body?.addresses) ? req.body.addresses : undefined;
    const wishlist = Array.isArray(req.body?.wishlist) ? req.body.wishlist : undefined;
    const now = new Date().toISOString();

    const cust = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(req.customer!.id)!;
    db.prepare(`
      UPDATE customers SET name = ?, email = ?, addresses_json = ?, wishlist_json = ?, updated_at = ?
      WHERE id = ?
    `).run(
      name,
      email || null,
      addresses ? JSON.stringify(addresses) : String(cust.addresses_json),
      wishlist ? JSON.stringify(wishlist) : String(cust.wishlist_json),
      now,
      req.customer!.id
    );
    res.json({ ok: true });
  });

  // ──────────────────────────────────────────────────────────────
  // ADMIN AUTHENTICATION & FIRST-RUN SETUP
  // ──────────────────────────────────────────────────────────────
  router.get('/admin/auth/bootstrap-status', (_req, res) => {
    const adminCount = getAdminCount();
    const hasEnvPasscode = Boolean(getEnvBootstrapPasscode());
    res.json({
      needsSetup: adminCount === 0 && !hasEnvPasscode,
      hasEnvPasscode,
      hasAdmins: adminCount > 0,
    });
  });

  router.post('/admin/auth/bootstrap', authLimiter, (req, res) => {
    if (getAdminCount() > 0 || getEnvBootstrapPasscode()) {
      res.status(403).json({ error: 'تم إعداد حساب المدير مسبقًا.' });
      return;
    }

    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'يرجى إدخال الاسم والبريد الإلكتروني الصحيح.' });
      return;
    }
    const pwCheck = validateStrongPassword(password);
    if (!pwCheck.ok) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }

    const adminId = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO admins (id, email, name, password_hash, role, custom_permissions_json, is_active, created_at, last_login_at)
      VALUES (?, ?, ?, ?, 'SUPER_ADMIN', '[]', 1, ?, ?)
    `).run(adminId, email, name, hashPassword(password), now, now);

    const sess = createSession(adminId, 'ADMIN', 'SUPER_ADMIN', 12);
    writeAuditLog({
      actorId: adminId,
      actorName: name,
      actorRole: 'SUPER_ADMIN',
      action: 'ADMIN_BOOTSTRAP',
      entityType: 'admin',
      entityId: adminId,
    });

    res.cookie('mesk_admin_session', sess.token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/admin',
      maxAge: 12 * 3600 * 1000,
    });

    res.status(201).json({
      token: sess.token,
      expiresAt: sess.expiresAt,
      admin: { id: adminId, email, name, role: 'SUPER_ADMIN', customPermissions: [] },
    });
  });

  router.post('/admin/auth/login', authLimiter, (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.' });
      return;
    }

    const envPass = getEnvBootstrapPasscode();
    let adminRow = db.prepare(`SELECT * FROM admins WHERE LOWER(email) = ?`).get(email);

    // If env passcode is configured and matches, allow provisioning or super-admin override
    if (envPass && password === envPass) {
      if (!adminRow && getAdminCount() === 0) {
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO admins (id, email, name, password_hash, role, custom_permissions_json, is_active, created_at, last_login_at)
          VALUES (?, ?, ?, ?, 'SUPER_ADMIN', '[]', 1, ?, ?)
        `).run(id, email, 'مدير مِسك الرئيسي', hashPassword(password), now, now);
        adminRow = db.prepare(`SELECT * FROM admins WHERE id = ?`).get(id);
      }
    }

    if (!adminRow || !adminRow.is_active) {
      res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
      return;
    }

    const matchesEnv = Boolean(envPass && adminRow.role === 'SUPER_ADMIN' && password === envPass);
    if (!matchesEnv && !verifyPassword(password, String(adminRow.password_hash))) {
      res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(`UPDATE admins SET last_login_at = ? WHERE id = ?`).run(now, String(adminRow.id));

    const role = adminRow.role as AdminRole;
    const customPermissions = JSON.parse(String(adminRow.custom_permissions_json || '[]')) as Permission[];
    const sess = createSession(String(adminRow.id), 'ADMIN', role, 12);

    writeAuditLog({
      actorId: String(adminRow.id),
      actorName: String(adminRow.name),
      actorRole: role,
      action: 'ADMIN_LOGIN',
      entityType: 'admin',
      entityId: String(adminRow.id),
    });

    res.cookie('mesk_admin_session', sess.token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/admin',
      maxAge: 12 * 3600 * 1000,
    });

    res.json({
      token: sess.token,
      expiresAt: sess.expiresAt,
      admin: {
        id: String(adminRow.id),
        email: String(adminRow.email),
        name: String(adminRow.name),
        role,
        customPermissions,
      },
    });
  });

  router.post('/admin/auth/logout', requireAdmin(), (req, res) => {
    if (req.bearerToken) revokeSession(req.bearerToken);
    res.clearCookie('mesk_admin_session', { path: '/api/admin' });
    res.json({ ok: true });
  });

  router.get('/admin/auth/me', requireAdmin(), (req, res) => {
    res.json({ admin: req.admin, token: req.bearerToken });
  });

  router.post('/admin/auth/change-password', requireAdmin(), (req, res) => {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    const pwCheck = validateStrongPassword(newPassword);
    if (!pwCheck.ok) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }
    const adminRow = db.prepare(`SELECT * FROM admins WHERE id = ?`).get(req.admin!.id)!;
    if (!verifyPassword(currentPassword, String(adminRow.password_hash))) {
      res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة.' });
      return;
    }
    db.prepare(`UPDATE admins SET password_hash = ? WHERE id = ?`).run(
      hashPassword(newPassword),
      req.admin!.id
    );
    revokeAllSubjectSessions(req.admin!.id);
    const sess = createSession(req.admin!.id, 'ADMIN', req.admin!.role, 12);
    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'CHANGE_PASSWORD',
      entityType: 'admin',
      entityId: req.admin!.id,
    });
    res.json({ ok: true, token: sess.token });
  });

  // ──────────────────────────────────────────────────────────────
  // SECURE ADMIN IMAGE UPLOAD
  // ──────────────────────────────────────────────────────────────
  router.post('/uploads', requireAdmin(), upload.single('image'), (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'يرجى اختيار صورة للرفع.' });
      return;
    }
    const detected = detectImageType(req.file.buffer);
    if (!detected) {
      res.status(400).json({ error: 'نوع الملف غير مدعوم. يُسمح فقط بصور JPG أو PNG أو WebP.' });
      return;
    }
    const safeName = `${crypto.randomUUID()}.${detected.ext}`;
    const resolvedPath = path.resolve(UPLOADS_DIR, safeName);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'مسار ملف غير صالح.' });
      return;
    }
    fs.writeFileSync(resolvedPath, req.file.buffer);
    res.status(201).json({ url: `/uploads/${safeName}` });
  });

  // ──────────────────────────────────────────────────────────────
  // ADMIN ANALYTICS & DASHBOARD OVERVIEW
  // ──────────────────────────────────────────────────────────────
  router.get('/admin/analytics', requireAdmin(), (req, res) => {
    const range = String(req.query.range || '30d');
    const customFrom = req.query.from ? String(req.query.from) : null;
    const customTo = req.query.to ? String(req.query.to) : null;

    const now = new Date();
    let startDate = new Date(now.getTime() - 30 * 86400000);
    if (range === 'today') {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (range === '7d') {
      startDate = new Date(now.getTime() - 7 * 86400000);
    } else if (range === 'month') {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (range === 'custom' && customFrom) {
      startDate = new Date(customFrom);
    }
    const endDate = range === 'custom' && customTo ? new Date(customTo + 'T23:59:59Z') : now;

    const allOrders = db.prepare(`SELECT * FROM orders ORDER BY created_at DESC`).all();
    const filteredOrders = allOrders.filter((o) => {
      const t = new Date(String(o.created_at)).getTime();
      return t >= startDate.getTime() && t <= endDate.getTime();
    });

    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    const paidValid = (o: Record<string, unknown>) =>
      o.payment_status === 'PAID' && o.status !== 'CANCELLED' && o.status !== 'REFUNDED';

    const totalSales = allOrders.filter(paidValid).reduce((s, o) => s + Number(o.total_amount), 0);
    const revenueToday = allOrders
      .filter((o) => paidValid(o) && new Date(String(o.created_at)).getTime() >= todayStart)
      .reduce((s, o) => s + Number(o.total_amount), 0);
    const revenueMonth = allOrders
      .filter((o) => paidValid(o) && new Date(String(o.created_at)).getTime() >= monthStart)
      .reduce((s, o) => s + Number(o.total_amount), 0);

    const nonCancelled = filteredOrders.filter((o) => o.status !== 'CANCELLED');
    const avgOrderValue =
      nonCancelled.length > 0
        ? Math.round(nonCancelled.reduce((s, o) => s + Number(o.total_amount), 0) / nonCancelled.length)
        : 0;

    const statusCounts: Record<string, number> = {};
    for (const o of filteredOrders) {
      const st = String(o.status);
      statusCounts[st] = (statusCounts[st] || 0) + 1;
    }

    const products = db.prepare(`SELECT * FROM products`).all().map(mapProductRow);
    const lowStockProducts = products.filter((p) => p.stockStatus === 'LOW_STOCK').length;
    const outOfStockProducts = products.filter((p) => p.stockStatus === 'OUT_OF_STOCK').length;

    // Sales over time grouped by date
    const salesByDayMap = new Map<string, { date: string; sales: number; orders: number }>();
    for (const o of filteredOrders) {
      if (o.status === 'CANCELLED') continue;
      const day = String(o.created_at).slice(0, 10);
      const curr = salesByDayMap.get(day) || { date: day, sales: 0, orders: 0 };
      curr.sales += Number(o.total_amount);
      curr.orders += 1;
      salesByDayMap.set(day, curr);
    }

    // Revenue by category from real order_items
    const revByCatRows = db
      .prepare(`
        SELECT c.name as category_name, SUM(oi.line_total) as revenue
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        JOIN products p ON p.id = oi.product_id
        JOIN categories c ON c.id = p.category_id
        WHERE o.status != 'CANCELLED'
        GROUP BY c.id
        ORDER BY revenue DESC
      `)
      .all();

    const bestSellingRows = db
      .prepare(`
        SELECT oi.product_id, oi.product_name, SUM(oi.quantity) as qty, SUM(oi.line_total) as revenue
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE o.status != 'CANCELLED'
        GROUP BY oi.product_id
        ORDER BY qty DESC
        LIMIT 6
      `)
      .all();

    res.json({
      kpis: {
        totalOrders: filteredOrders.length,
        pendingOrders: filteredOrders.filter((o) => o.status === 'PENDING_CONFIRMATION').length,
        awaitingPayment: filteredOrders.filter(
          (o) => o.payment_status === 'UNPAID' && o.status !== 'CANCELLED'
        ).length,
        paidOrders: filteredOrders.filter((o) => o.payment_status === 'PAID').length,
        processingOrders: filteredOrders.filter((o) => o.status === 'PROCESSING').length,
        shippedOrders: filteredOrders.filter(
          (o) => o.status === 'SHIPPED' || o.status === 'OUT_FOR_DELIVERY'
        ).length,
        deliveredOrders: filteredOrders.filter((o) => o.status === 'DELIVERED').length,
        cancelledOrders: filteredOrders.filter((o) => o.status === 'CANCELLED').length,
        totalSales,
        revenueToday,
        revenueMonth,
        avgOrderValue,
        lowStockProducts,
        outOfStockProducts,
      },
      charts: {
        salesOverTime: Array.from(salesByDayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
        ordersByStatus: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
        revenueByCategory: revByCatRows.map((r) => ({
          category: String(r.category_name),
          revenue: Number(r.revenue || 0),
        })),
        bestSellingProducts: bestSellingRows.map((r) => ({
          productId: String(r.product_id),
          name: String(r.product_name),
          qty: Number(r.qty || 0),
          revenue: Number(r.revenue || 0),
        })),
      },
    });
  });

  // ──────────────────────────────────────────────────────────────
  // ADMIN PRODUCTS & INVENTORY
  // ──────────────────────────────────────────────────────────────
  router.get('/admin/products', requireAdmin(), (_req, res) => {
    const products = db
      .prepare(
        `SELECT p.*, c.name as category_name, c.slug as category_slug
         FROM products p JOIN categories c ON c.id = p.category_id
         ORDER BY p.updated_at DESC`
      )
      .all()
      .map(mapProductRow);
    res.json({ products });
  });

  router.post('/admin/products', requireAdmin('manage_products'), (req, res) => {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const categoryId = String(b.categoryId || '').trim();
    const sku = String(b.sku || '').trim();
    const price = Number(b.price);
    const discountPrice = b.discountPrice !== null && b.discountPrice !== '' && b.discountPrice !== undefined
      ? Number(b.discountPrice)
      : null;
    const availableQty = Math.max(0, Math.floor(Number(b.availableQty || 0)));

    if (!name || !categoryId || !sku || Number.isNaN(price) || price <= 0) {
      res.status(400).json({ error: 'يرجى استكمال اسم المنتج والفئة ورمز SKU والسعر.' });
      return;
    }

    const catExists = db.prepare(`SELECT 1 FROM categories WHERE id = ?`).get(categoryId);
    if (!catExists) {
      res.status(400).json({ error: 'الفئة المختارة غير موجودة.' });
      return;
    }

    const id = crypto.randomUUID();
    const slugBase = slugifyArabicOrLatin(b.slug || name);
    const slug = `${slugBase}-${id.slice(0, 4)}`;
    const now = new Date().toISOString();
    const images: Array<{ url: string; altText?: string; isPrimary?: boolean }> = Array.isArray(b.images)
      ? b.images
      : [];
    const primaryImage =
      String(b.primaryImage || images.find((i) => i.isPrimary)?.url || images[0]?.url || '');

    try {
      db.exec('BEGIN IMMEDIATE');
      db.prepare(`
        INSERT INTO products (
          id, name, slug, sku, category_id, description, price, discount_price,
          available_qty, reserved_qty, sold_qty, incoming_qty, low_stock_threshold,
          colors_json, sizes_json, materials_json, specifications_json, shipping_notes,
          arch_style, is_featured, is_new_arrival, is_best_seller, is_active, is_bundle,
          bundle_items_json, seo_title, seo_description, primary_image, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        name,
        slug,
        sku,
        categoryId,
        String(b.description || ''),
        price,
        discountPrice,
        availableQty,
        Math.max(0, Math.floor(Number(b.incomingQty || 0))),
        Math.max(1, Math.floor(Number(b.lowStockThreshold || 5))),
        JSON.stringify(Array.isArray(b.colors) ? b.colors : []),
        JSON.stringify(Array.isArray(b.sizes) ? b.sizes : []),
        JSON.stringify(Array.isArray(b.materials) ? b.materials : []),
        JSON.stringify(b.specifications && typeof b.specifications === 'object' ? b.specifications : {}),
        String(b.shippingNotes || ''),
        String(b.archStyle || 'horseshoe'),
        b.isFeatured ? 1 : 0,
        b.isNewArrival ? 1 : 0,
        b.isBestSeller ? 1 : 0,
        b.isActive !== false ? 1 : 0,
        b.isBundle ? 1 : 0,
        JSON.stringify(Array.isArray(b.bundleItems) ? b.bundleItems : []),
        String(b.seoTitle || `${name} | مِسك`),
        String(b.seoDescription || b.description || ''),
        primaryImage,
        now,
        now
      );

      images.forEach((img, idx) => {
        db.prepare(`
          INSERT INTO product_images (id, product_id, url, alt_text, sort_order, is_primary)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          id,
          String(img.url),
          String(img.altText || name),
          idx,
          img.url === primaryImage || (idx === 0 && !primaryImage) ? 1 : 0
        );
      });

      if (availableQty > 0) {
        db.prepare(`
          INSERT INTO inventory_movements (id, product_id, product_name, delta, type, reason, actor_name, created_at)
          VALUES (?, ?, ?, ?, 'RESTOCK', 'رصيد افتتاحي عند إنشاء المنتج', ?, ?)
        `).run(crypto.randomUUID(), id, name, availableQty, req.admin!.name, now);
      }

      writeAuditLog({
        actorId: req.admin!.id,
        actorName: req.admin!.name,
        actorRole: req.admin!.role,
        action: 'PRODUCT_CREATE',
        entityType: 'product',
        entityId: id,
        metadata: { name, sku },
      });

      db.exec('COMMIT');
      const created = db
        .prepare(`SELECT p.*, c.name as category_name, c.slug as category_slug FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ?`)
        .get(id)!;
      res.status(201).json({ product: mapProductRow(created) });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* noop */ }
      res.status(400).json({ error: 'تعذر حفظ المنتج؛ تأكدي من عدم تكرار رمز SKU.' });
    }
  });

  router.patch('/admin/products/:id', requireAdmin('manage_products'), (req, res) => {
    const id = req.params.id;
    const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(id);
    if (!existing) {
      res.status(404).json({ error: 'المنتج غير موجود.' });
      return;
    }
    const b = req.body || {};
    const now = new Date().toISOString();

    try {
      db.exec('BEGIN IMMEDIATE');
      const images: Array<{ url: string; altText?: string; isPrimary?: boolean }> | null = Array.isArray(b.images)
        ? b.images
        : null;
      const primaryImage =
        b.primaryImage !== undefined
          ? String(b.primaryImage)
          : images
            ? String(images.find((i) => i.isPrimary)?.url || images[0]?.url || existing.primary_image)
            : String(existing.primary_image);

      db.prepare(`
        UPDATE products SET
          name = ?, sku = ?, category_id = ?, description = ?, price = ?, discount_price = ?,
          incoming_qty = ?, low_stock_threshold = ?, colors_json = ?, sizes_json = ?,
          materials_json = ?, specifications_json = ?, shipping_notes = ?, arch_style = ?,
          is_featured = ?, is_new_arrival = ?, is_best_seller = ?, is_active = ?,
          is_bundle = ?, bundle_items_json = ?, seo_title = ?, seo_description = ?,
          primary_image = ?, updated_at = ?
        WHERE id = ?
      `).run(
        b.name !== undefined ? String(b.name).trim() : String(existing.name),
        b.sku !== undefined ? String(b.sku).trim() : String(existing.sku),
        b.categoryId !== undefined ? String(b.categoryId) : String(existing.category_id),
        b.description !== undefined ? String(b.description) : String(existing.description),
        b.price !== undefined ? Number(b.price) : Number(existing.price),
        b.discountPrice !== undefined
          ? b.discountPrice === null || b.discountPrice === ''
            ? null
            : Number(b.discountPrice)
          : existing.discount_price,
        b.incomingQty !== undefined ? Math.max(0, Math.floor(Number(b.incomingQty))) : Number(existing.incoming_qty),
        b.lowStockThreshold !== undefined ? Math.max(1, Math.floor(Number(b.lowStockThreshold))) : Number(existing.low_stock_threshold),
        b.colors !== undefined ? JSON.stringify(b.colors) : String(existing.colors_json),
        b.sizes !== undefined ? JSON.stringify(b.sizes) : String(existing.sizes_json),
        b.materials !== undefined ? JSON.stringify(b.materials) : String(existing.materials_json),
        b.specifications !== undefined ? JSON.stringify(b.specifications) : String(existing.specifications_json),
        b.shippingNotes !== undefined ? String(b.shippingNotes) : String(existing.shipping_notes),
        b.archStyle !== undefined ? String(b.archStyle) : String(existing.arch_style),
        b.isFeatured !== undefined ? (b.isFeatured ? 1 : 0) : Number(existing.is_featured),
        b.isNewArrival !== undefined ? (b.isNewArrival ? 1 : 0) : Number(existing.is_new_arrival),
        b.isBestSeller !== undefined ? (b.isBestSeller ? 1 : 0) : Number(existing.is_best_seller),
        b.isActive !== undefined ? (b.isActive ? 1 : 0) : Number(existing.is_active),
        b.isBundle !== undefined ? (b.isBundle ? 1 : 0) : Number(existing.is_bundle),
        b.bundleItems !== undefined ? JSON.stringify(b.bundleItems) : String(existing.bundle_items_json),
        b.seoTitle !== undefined ? String(b.seoTitle) : String(existing.seo_title),
        b.seoDescription !== undefined ? String(b.seoDescription) : String(existing.seo_description),
        primaryImage,
        now,
        id
      );

      if (images) {
        db.prepare(`DELETE FROM product_images WHERE product_id = ?`).run(id);
        images.forEach((img, idx) => {
          db.prepare(`
            INSERT INTO product_images (id, product_id, url, alt_text, sort_order, is_primary)
            VALUES (?, ?, ?, ?, ?, ?)
          `).run(
            crypto.randomUUID(),
            id,
            String(img.url),
            String(img.altText || b.name || existing.name),
            idx,
            img.url === primaryImage ? 1 : 0
          );
        });
      }

      writeAuditLog({
        actorId: req.admin!.id,
        actorName: req.admin!.name,
        actorRole: req.admin!.role,
        action: 'PRODUCT_UPDATE',
        entityType: 'product',
        entityId: id,
      });

      db.exec('COMMIT');
      const updated = db
        .prepare(`SELECT p.*, c.name as category_name, c.slug as category_slug FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ?`)
        .get(id)!;
      res.json({ product: mapProductRow(updated) });
    } catch {
      try { db.exec('ROLLBACK'); } catch { /* noop */ }
      res.status(400).json({ error: 'تعذر تحديث بيانات المنتج.' });
    }
  });

  router.post('/admin/products/:id/duplicate', requireAdmin('manage_products'), (req, res) => {
    const src = db.prepare(`SELECT * FROM products WHERE id = ?`).get(req.params.id);
    if (!src) {
      res.status(404).json({ error: 'المنتج غير موجود.' });
      return;
    }
    const newId = crypto.randomUUID();
    const now = new Date().toISOString();
    const newSku = `${String(src.sku)}-COPY-${newId.slice(0, 4).toUpperCase()}`;
    const newSlug = `${String(src.slug)}-${newId.slice(0, 4)}`;

    db.prepare(`
      INSERT INTO products (
        id, name, slug, sku, category_id, description, price, discount_price,
        available_qty, reserved_qty, sold_qty, incoming_qty, low_stock_threshold,
        colors_json, sizes_json, materials_json, specifications_json, shipping_notes,
        arch_style, is_featured, is_new_arrival, is_best_seller, is_active, is_bundle,
        bundle_items_json, seo_title, seo_description, primary_image, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newId,
      `${String(src.name)} (نسخة)`,
      newSlug,
      newSku,
      src.category_id,
      src.description,
      src.price,
      src.discount_price,
      src.available_qty,
      src.low_stock_threshold,
      src.colors_json,
      src.sizes_json,
      src.materials_json,
      src.specifications_json,
      src.shipping_notes,
      src.arch_style,
      src.is_bundle,
      src.bundle_items_json,
      src.seo_title,
      src.seo_description,
      src.primary_image,
      now,
      now
    );

    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'PRODUCT_DUPLICATE',
      entityType: 'product',
      entityId: newId,
      metadata: { sourceId: req.params.id },
    });

    const created = db
      .prepare(`SELECT p.*, c.name as category_name, c.slug as category_slug FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ?`)
      .get(newId)!;
    res.status(201).json({ product: mapProductRow(created) });
  });

  router.delete('/admin/products/:id', requireAdmin('manage_products'), (req, res) => {
    const id = req.params.id;
    const prod = db.prepare(`SELECT name FROM products WHERE id = ?`).get(id);
    if (!prod) {
      res.status(404).json({ error: 'المنتج غير موجود.' });
      return;
    }
    db.prepare(`DELETE FROM products WHERE id = ?`).run(id);
    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'PRODUCT_DELETE',
      entityType: 'product',
      entityId: id,
      metadata: { name: String(prod.name) },
    });
    res.json({ ok: true });
  });

  // Inventory Movements & Adjustments
  router.get('/admin/inventory', requireAdmin('manage_inventory'), (_req, res) => {
    const products = db
      .prepare(`SELECT p.*, c.name as category_name, c.slug as category_slug FROM products p JOIN categories c ON c.id = p.category_id ORDER BY p.available_qty ASC`)
      .all()
      .map(mapProductRow);
    const movements = db
      .prepare(`SELECT * FROM inventory_movements ORDER BY created_at DESC LIMIT 100`)
      .all()
      .map((m) => ({
        id: String(m.id),
        productId: String(m.product_id),
        productName: String(m.product_name),
        delta: Number(m.delta),
        type: String(m.type),
        reason: String(m.reason),
        actorName: String(m.actor_name),
        createdAt: String(m.created_at),
      }));
    res.json({ products, movements });
  });

  router.post('/admin/inventory/adjust', requireAdmin('manage_inventory'), (req, res) => {
    const productId = String(req.body?.productId || '');
    const delta = Math.trunc(Number(req.body?.delta || 0));
    const reason = String(req.body?.reason || '').trim();
    const incomingQty = req.body?.incomingQty !== undefined ? Math.max(0, Math.trunc(Number(req.body.incomingQty))) : null;

    if (!productId || !reason) {
      res.status(400).json({ error: 'يرجى تحديد المنتج وسبب تعديل المخزون.' });
      return;
    }

    try {
      db.exec('BEGIN IMMEDIATE');
      const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId);
      if (!prod) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'المنتج غير موجود.' });
        return;
      }

      const nextAvail = Number(prod.available_qty) + delta;
      if (nextAvail < Number(prod.reserved_qty)) {
        db.exec('ROLLBACK');
        res.status(400).json({
          error: `لا يمكن خفض المخزون عن الكمية المحجوزة للطلبات القائمة (${Number(prod.reserved_qty)}).`,
        });
        return;
      }

      const now = new Date().toISOString();
      db.prepare(`UPDATE products SET available_qty = ?, incoming_qty = COALESCE(?, incoming_qty), updated_at = ? WHERE id = ?`).run(
        nextAvail,
        incomingQty,
        now,
        productId
      );

      if (delta !== 0) {
        db.prepare(`
          INSERT INTO inventory_movements (id, product_id, product_name, delta, type, reason, actor_name, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          productId,
          String(prod.name),
          delta,
          delta > 0 ? 'RESTOCK' : 'ADJUSTMENT',
          reason,
          req.admin!.name,
          now
        );
      }

      writeAuditLog({
        actorId: req.admin!.id,
        actorName: req.admin!.name,
        actorRole: req.admin!.role,
        action: 'INVENTORY_ADJUST',
        entityType: 'product',
        entityId: productId,
        metadata: { delta, reason, newAvailableQty: nextAvail },
      });

      db.exec('COMMIT');
      broadcastEvent('inventory_updated', { productId });
      res.json({ ok: true, availableQty: nextAvail });
    } catch {
      try { db.exec('ROLLBACK'); } catch { /* noop */ }
      res.status(500).json({ error: 'تعذر تحديث المخزون.' });
    }
  });

  router.post('/admin/inventory/release-expired', requireAdmin('manage_inventory'), (req, res) => {
    const now = new Date().toISOString();
    try {
      db.exec('BEGIN IMMEDIATE');
      const expired = db
        .prepare(`
          SELECT * FROM orders
          WHERE payment_status = 'UNPAID'
            AND status IN ('PENDING_CONFIRMATION', 'AWAITING_PAYMENT')
            AND reservation_expires_at IS NOT NULL
            AND reservation_expires_at < ?
        `)
        .all(now);

      let releasedCount = 0;
      for (const o of expired) {
        const items = db.prepare(`SELECT * FROM order_items WHERE order_id = ?`).all(String(o.id));
        for (const it of items) {
          db.prepare(`UPDATE products SET reserved_qty = MAX(0, reserved_qty - ?), updated_at = ? WHERE id = ?`).run(
            Number(it.quantity),
            now,
            String(it.product_id)
          );
          db.prepare(`
            INSERT INTO inventory_movements (id, product_id, product_name, delta, type, reason, actor_name, created_at)
            VALUES (?, ?, ?, ?, 'RELEASE', ?, ?, ?)
          `).run(
            crypto.randomUUID(),
            String(it.product_id),
            String(it.product_name),
            Number(it.quantity),
            `تحرير حجز منتهي الصلاحية للطلب ${String(o.order_number)}`,
            req.admin!.name,
            now
          );
        }
        db.prepare(`UPDATE orders SET status = 'CANCELLED', updated_at = ? WHERE id = ?`).run(now, String(o.id));
        recordOrderHistory({
          orderId: String(o.id),
          status: 'CANCELLED',
          note: 'تم إلغاء الطلب تلقائيًا لانتهاء مدة حجز الدفع وتحرير المخزون.',
          actorName: req.admin!.name,
        });
        releasedCount += 1;
      }
      db.exec('COMMIT');
      broadcastEvent('inventory_updated', { releasedCount });
      res.json({ ok: true, releasedCount });
    } catch {
      try { db.exec('ROLLBACK'); } catch { /* noop */ }
      res.status(500).json({ error: 'تعذر تحرير الحجوزات المنتهية.' });
    }
  });

  // ──────────────────────────────────────────────────────────────
  // ADMIN CATEGORIES
  // ──────────────────────────────────────────────────────────────
  router.get('/admin/categories', requireAdmin(), (_req, res) => {
    const categories = db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) as product_count
         FROM categories c ORDER BY c.display_order ASC`
      )
      .all()
      .map(mapCategoryRow);
    res.json({ categories });
  });

  router.post('/admin/categories', requireAdmin('manage_categories'), (req, res) => {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'يرجى إدخال اسم الفئة.' });
      return;
    }
    const id = `cat-${crypto.randomUUID().slice(0, 8)}`;
    const slug = slugifyArabicOrLatin(b.slug || name) + '-' + id.slice(-4);
    db.prepare(`
      INSERT INTO categories (id, name, slug, description, cover_image, arch_style, display_order, is_active, seo_title, seo_description)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      name,
      slug,
      String(b.description || ''),
      String(b.coverImage || ''),
      String(b.archStyle || 'horseshoe'),
      Math.floor(Number(b.displayOrder || 20)),
      b.isActive !== false ? 1 : 0,
      String(b.seoTitle || `${name} | مِسك`),
      String(b.seoDescription || b.description || '')
    );
    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'CATEGORY_CREATE',
      entityType: 'category',
      entityId: id,
    });
    const created = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(id)!;
    res.status(201).json({ category: mapCategoryRow(created) });
  });

  router.patch('/admin/categories/:id', requireAdmin('manage_categories'), (req, res) => {
    const id = req.params.id;
    const existing = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(id);
    if (!existing) {
      res.status(404).json({ error: 'الفئة غير موجودة.' });
      return;
    }
    const b = req.body || {};
    db.prepare(`
      UPDATE categories SET name = ?, description = ?, cover_image = ?, arch_style = ?, display_order = ?, is_active = ?, seo_title = ?, seo_description = ?
      WHERE id = ?
    `).run(
      b.name !== undefined ? String(b.name).trim() : String(existing.name),
      b.description !== undefined ? String(b.description) : String(existing.description),
      b.coverImage !== undefined ? String(b.coverImage) : String(existing.cover_image),
      b.archStyle !== undefined ? String(b.archStyle) : String(existing.arch_style),
      b.displayOrder !== undefined ? Number(b.displayOrder) : Number(existing.display_order),
      b.isActive !== undefined ? (b.isActive ? 1 : 0) : Number(existing.is_active),
      b.seoTitle !== undefined ? String(b.seoTitle) : String(existing.seo_title),
      b.seoDescription !== undefined ? String(b.seoDescription) : String(existing.seo_description),
      id
    );
    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'CATEGORY_UPDATE',
      entityType: 'category',
      entityId: id,
    });
    const updated = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(id)!;
    res.json({ category: mapCategoryRow(updated) });
  });

  router.delete('/admin/categories/:id', requireAdmin('manage_categories'), (req, res) => {
    const id = req.params.id;
    const reassignTo = req.query.reassignTo ? String(req.query.reassignTo) : null;
    const prodCount = (db.prepare(`SELECT COUNT(*) as c FROM products WHERE category_id = ?`).get(id) as { c: number }).c;

    if (prodCount > 0 && !reassignTo) {
      res.status(409).json({
        error: `تحتوي هذه الفئة على ${prodCount} منتجًا. يرجى نقل المنتجات إلى فئة أخرى قبل الحذف.`,
      });
      return;
    }

    if (prodCount > 0 && reassignTo) {
      if (reassignTo === id) {
        res.status(400).json({ error: 'يرجى اختيار فئة بديلة صالحة.' });
        return;
      }
      db.prepare(`UPDATE products SET category_id = ? WHERE category_id = ?`).run(reassignTo, id);
    }

    db.prepare(`DELETE FROM categories WHERE id = ?`).run(id);
    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'CATEGORY_DELETE',
      entityType: 'category',
      entityId: id,
    });
    res.json({ ok: true });
  });

  // ──────────────────────────────────────────────────────────────
  // ADMIN ORDERS & MANUAL PAYMENT CONFIRMATION
  // ──────────────────────────────────────────────────────────────
  router.get('/admin/orders', requireAdmin('view_orders'), (req, res) => {
    const status = String(req.query.status || '').trim();
    const paymentStatus = String(req.query.paymentStatus || '').trim();
    const governorate = String(req.query.governorate || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();

    const rows = db.prepare(`SELECT * FROM orders ORDER BY created_at DESC`).all();
    const orders = rows
      .filter((r) => {
        if (status && r.status !== status) return false;
        if (paymentStatus && r.payment_status !== paymentStatus) return false;
        if (governorate && r.governorate !== governorate) return false;
        if (q) {
          const hay = `${String(r.order_number)} ${String(r.customer_name)} ${String(r.phone)}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((r) => mapOrderRow(r, true));

    res.json({ orders });
  });

  router.get('/admin/orders/:id', requireAdmin('view_orders'), (req, res) => {
    const row = db
      .prepare(`SELECT * FROM orders WHERE id = ? OR order_number = ?`)
      .get(req.params.id, req.params.id);
    if (!row) {
      res.status(404).json({ error: 'الطلب غير موجود.' });
      return;
    }
    res.json({ order: mapOrderRow(row, true) });
  });

  router.patch('/admin/orders/:id/status', requireAdmin('manage_orders'), (req, res) => {
    const orderId = req.params.id;
    const nextStatus = String(req.body?.status || '') as OrderStatus;
    const note = String(req.body?.note || '').trim();
    const allowUnpaidShipment = req.body?.allowUnpaidShipment;

    try {
      db.exec('BEGIN IMMEDIATE');
      const row = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId);
      if (!row) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'الطلب غير موجود.' });
        return;
      }

      if (nextStatus === 'PAID') {
        db.exec('ROLLBACK');
        res.status(403).json({
          error: 'يتم تأكيد استلام الدفع حصريًا عبر إجراء تأكيد الدفع المعتمد.',
        });
        return;
      }

      const effectiveAllowUnpaid =
        allowUnpaidShipment !== undefined ? Boolean(allowUnpaidShipment) : Boolean(row.allow_unpaid_shipment);

      const transition = isValidOrderTransition(row.status as OrderStatus, nextStatus, {
        paymentStatus: row.payment_status as 'UNPAID' | 'UNDER_REVIEW' | 'PAID' | 'REFUNDED',
        allowUnpaidShipment: effectiveAllowUnpaid,
      });

      if (!transition.ok) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: transition.reason });
        return;
      }

      const now = new Date().toISOString();
      let nextPaymentStatus = String(row.payment_status);

      if (nextStatus === 'PAYMENT_UNDER_REVIEW' && nextPaymentStatus === 'UNPAID') {
        nextPaymentStatus = 'UNDER_REVIEW';
        db.prepare(`UPDATE payments SET status = 'UNDER_REVIEW' WHERE order_id = ?`).run(orderId);
      }

      if (nextStatus === 'CANCELLED') {
        const items = db.prepare(`SELECT * FROM order_items WHERE order_id = ?`).all(orderId);
        for (const it of items) {
          if (row.payment_status === 'PAID') {
            db.prepare(`UPDATE products SET available_qty = available_qty + ?, sold_qty = MAX(0, sold_qty - ?), updated_at = ? WHERE id = ?`).run(
              Number(it.quantity),
              Number(it.quantity),
              now,
              String(it.product_id)
            );
          } else {
            db.prepare(`UPDATE products SET reserved_qty = MAX(0, reserved_qty - ?), updated_at = ? WHERE id = ?`).run(
              Number(it.quantity),
              now,
              String(it.product_id)
            );
          }
          db.prepare(`
            INSERT INTO inventory_movements (id, product_id, product_name, delta, type, reason, actor_name, created_at)
            VALUES (?, ?, ?, ?, 'RELEASE', ?, ?, ?)
          `).run(
            crypto.randomUUID(),
            String(it.product_id),
            String(it.product_name),
            Number(it.quantity),
            `إلغاء الطلب ${String(row.order_number)}`,
            req.admin!.name,
            now
          );
        }
      }

      if (nextStatus === 'REFUNDED') {
        nextPaymentStatus = 'REFUNDED';
        db.prepare(`UPDATE payments SET status = 'REFUNDED' WHERE order_id = ?`).run(orderId);
      }

      db.prepare(`
        UPDATE orders SET status = ?, payment_status = ?, allow_unpaid_shipment = ?, updated_at = ?
        WHERE id = ?
      `).run(nextStatus, nextPaymentStatus, effectiveAllowUnpaid ? 1 : 0, now, orderId);

      recordOrderHistory({
        orderId,
        status: nextStatus,
        note: note || `تحديث حالة الطلب بواسطة ${req.admin!.name}`,
        actorName: req.admin!.name,
      });

      if (row.customer_id) {
        db.prepare(`
          INSERT INTO notifications (id, customer_id, order_number, title, message, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          String(row.customer_id),
          String(row.order_number),
          `تحديث الطلب ${String(row.order_number)}`,
          note || `أصبحت حالة طلبكِ الآن: ${nextStatus}`,
          now
        );
      }

      writeAuditLog({
        actorId: req.admin!.id,
        actorName: req.admin!.name,
        actorRole: req.admin!.role,
        action: 'ORDER_STATUS_UPDATE',
        entityType: 'order',
        entityId: orderId,
        metadata: { orderNumber: String(row.order_number), from: row.status, to: nextStatus, note },
      });

      db.exec('COMMIT');
      broadcastEvent('order_updated', { orderNumber: String(row.order_number), status: nextStatus });
      if (nextStatus === 'CANCELLED') broadcastEvent('inventory_updated', { reason: 'order_cancelled' });

      const updated = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId)!;
      res.json({ order: mapOrderRow(updated, true) });
    } catch {
      try { db.exec('ROLLBACK'); } catch { /* noop */ }
      res.status(500).json({ error: 'تعذر تحديث حالة الطلب.' });
    }
  });

  router.patch('/admin/orders/:id/notes', requireAdmin('manage_orders'), (req, res) => {
    const internalAdminNotes = String(req.body?.internalAdminNotes ?? '');
    db.prepare(`UPDATE orders SET internal_admin_notes = ?, updated_at = ? WHERE id = ?`).run(
      internalAdminNotes,
      new Date().toISOString(),
      req.params.id
    );
    res.json({ ok: true });
  });

  // CRITICAL: Admin-only manual payment confirmation endpoint
  router.post('/admin/payments/:orderId/confirm', requireAdmin('confirm_payment'), (req, res) => {
    const orderId = req.params.orderId;
    const verificationNote = String(req.body?.verificationNote || '').trim();
    const method = String(req.body?.method || 'Messenger').trim();

    try {
      db.exec('BEGIN IMMEDIATE');
      const orderRow = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId);
      if (!orderRow) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'الطلب غير موجود.' });
        return;
      }

      if (orderRow.status === 'CANCELLED' || orderRow.status === 'REFUNDED') {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'لا يمكن تأكيد دفع طلب ملغى أو مسترد.' });
        return;
      }

      if (orderRow.payment_status === 'PAID') {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'تم تأكيد استلام الدفع لهذا الطلب مسبقًا.' });
        return;
      }

      const now = new Date().toISOString();

      db.prepare(`
        UPDATE payments SET
          status = 'PAID',
          method = ?,
          confirmed_by_admin_id = ?,
          confirmed_by_admin_name = ?,
          confirmed_at = ?,
          verification_note = ?
        WHERE order_id = ?
      `).run(method, req.admin!.id, req.admin!.name, now, verificationNote, orderId);

      // Finalize reserved stock -> sold stock (never deduct twice)
      const items = db.prepare(`SELECT * FROM order_items WHERE order_id = ?`).all(orderId);
      for (const it of items) {
        const qty = Number(it.quantity);
        db.prepare(`
          UPDATE products SET
            available_qty = MAX(0, available_qty - ?),
            reserved_qty = MAX(0, reserved_qty - ?),
            sold_qty = sold_qty + ?,
            updated_at = ?
          WHERE id = ?
        `).run(qty, qty, qty, now, String(it.product_id));

        db.prepare(`
          INSERT INTO inventory_movements (id, product_id, product_name, delta, type, reason, actor_name, created_at)
          VALUES (?, ?, ?, ?, 'SOLD', ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          String(it.product_id),
          String(it.product_name),
          -qty,
          `تأكيد دفع وبيع الطلب ${String(orderRow.order_number)}`,
          req.admin!.name,
          now
        );
      }

      db.prepare(`
        UPDATE orders SET payment_status = 'PAID', status = 'PROCESSING', updated_at = ?
        WHERE id = ?
      `).run(now, orderId);

      recordOrderHistory({
        orderId,
        status: 'PAID',
        note: `تم تأكيد استلام الدفع بنجاح (${method}).`,
        actorName: req.admin!.name,
      });
      recordOrderHistory({
        orderId,
        status: 'PROCESSING',
        note: 'طلبكِ الآن قيد التجهيز.',
        actorName: req.admin!.name,
      });

      if (orderRow.customer_id) {
        db.prepare(`
          INSERT INTO notifications (id, customer_id, order_number, title, message, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          String(orderRow.customer_id),
          String(orderRow.order_number),
          `تم تأكيد الدفع للطلب ${String(orderRow.order_number)}`,
          'تم تأكيد الدفع بنجاح، وطلبكِ الآن قيد التجهيز.',
          now
        );
      }

      writeAuditLog({
        actorId: req.admin!.id,
        actorName: req.admin!.name,
        actorRole: req.admin!.role,
        action: 'CONFIRM_PAYMENT',
        entityType: 'order',
        entityId: orderId,
        metadata: {
          orderNumber: String(orderRow.order_number),
          amount: Number(orderRow.total_amount),
          method,
          verificationNote,
        },
      });

      db.exec('COMMIT');
      broadcastEvent('payment_confirmed', { orderNumber: String(orderRow.order_number) });
      broadcastEvent('order_updated', { orderNumber: String(orderRow.order_number), status: 'PROCESSING' });
      broadcastEvent('inventory_updated', { reason: 'payment_confirmed' });

      const updated = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId)!;
      res.json({ order: mapOrderRow(updated, true) });
    } catch {
      try { db.exec('ROLLBACK'); } catch { /* noop */ }
      res.status(500).json({ error: 'تعذر تأكيد الدفع.' });
    }
  });

  router.get('/admin/payments', requireAdmin('view_orders'), (_req, res) => {
    const payments = db
      .prepare(`SELECT * FROM payments ORDER BY created_at DESC`)
      .all()
      .map((p) => ({
        id: String(p.id),
        orderId: String(p.order_id),
        orderNumber: String(p.order_number),
        customerName: String(p.customer_name),
        amount: Number(p.amount),
        status: String(p.status),
        method: String(p.method),
        confirmedByAdminId: p.confirmed_by_admin_id ? String(p.confirmed_by_admin_id) : null,
        confirmedByAdminName: p.confirmed_by_admin_name ? String(p.confirmed_by_admin_name) : null,
        confirmedAt: p.confirmed_at ? String(p.confirmed_at) : null,
        verificationNote: String(p.verification_note ?? ''),
        createdAt: String(p.created_at),
      }));
    res.json({ payments });
  });

  // ──────────────────────────────────────────────────────────────
  // ADMIN CUSTOMERS
  // ──────────────────────────────────────────────────────────────
  router.get('/admin/customers', requireAdmin('manage_customers'), (_req, res) => {
    const customers = db
      .prepare(`
        SELECT c.*,
          (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) as order_count,
          (SELECT COALESCE(SUM(o.total_amount), 0) FROM orders o WHERE o.customer_id = c.id AND o.status != 'CANCELLED') as total_spent,
          (SELECT MAX(o.created_at) FROM orders o WHERE o.customer_id = c.id) as last_order_at
        FROM customers c
        ORDER BY last_order_at DESC NULLS LAST, c.created_at DESC
      `)
      .all()
      .map((c) => ({
        id: String(c.id),
        name: String(c.name),
        phone: String(c.phone),
        email: c.email ? String(c.email) : '',
        orderCount: Number(c.order_count || 0),
        totalSpent: Number(c.total_spent || 0),
        lastOrderAt: c.last_order_at ? String(c.last_order_at) : null,
        notes: String(c.notes || ''),
      }));
    res.json({ customers });
  });

  router.get('/admin/customers/:id', requireAdmin('manage_customers'), (req, res) => {
    const cust = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(req.params.id);
    if (!cust) {
      res.status(404).json({ error: 'العميلة غير موجودة.' });
      return;
    }
    const orders = db
      .prepare(`SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC`)
      .all(req.params.id)
      .map((o) => mapOrderRow(o, true));
    res.json({
      customer: {
        id: String(cust.id),
        name: String(cust.name),
        phone: String(cust.phone),
        email: cust.email ? String(cust.email) : '',
        addresses: JSON.parse(String(cust.addresses_json || '[]')),
        notes: String(cust.notes || ''),
        createdAt: String(cust.created_at),
      },
      orders,
    });
  });

  router.patch('/admin/customers/:id', requireAdmin('manage_customers'), (req, res) => {
    db.prepare(`UPDATE customers SET notes = ?, updated_at = ? WHERE id = ?`).run(
      String(req.body?.notes ?? ''),
      new Date().toISOString(),
      req.params.id
    );
    res.json({ ok: true });
  });

  // ──────────────────────────────────────────────────────────────
  // ADMIN SHIPPING
  // ──────────────────────────────────────────────────────────────
  router.get('/admin/shipping', requireAdmin('manage_shipping'), (_req, res) => {
    const zones = db.prepare(`SELECT * FROM shipping_zones ORDER BY is_remote ASC, fee ASC`).all().map(mapShippingZoneRow);
    res.json({ zones });
  });

  router.post('/admin/shipping', requireAdmin('manage_shipping'), (req, res) => {
    const b = req.body || {};
    const governorate = String(b.governorate || '').trim();
    const fee = Math.max(0, Number(b.fee || 0));
    if (!governorate) {
      res.status(400).json({ error: 'يرجى إدخال اسم المحافظة.' });
      return;
    }
    const id = `zone-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO shipping_zones (id, governorate, city_or_zone, fee, estimate_min_days, estimate_max_days, estimate_text, is_remote, is_active, delivery_instructions)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      governorate,
      String(b.cityOrZone || ''),
      fee,
      Number(b.estimateMinDays || 2),
      Number(b.estimateMaxDays || 7),
      String(b.estimateText || 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.'),
      b.isRemote ? 1 : 0,
      b.isActive !== false ? 1 : 0,
      String(b.deliveryInstructions || '')
    );
    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'SHIPPING_ZONE_CREATE',
      entityType: 'shipping_zone',
      entityId: id,
    });
    res.status(201).json({ ok: true });
  });

  router.patch('/admin/shipping/:id', requireAdmin('manage_shipping'), (req, res) => {
    const existing = db.prepare(`SELECT * FROM shipping_zones WHERE id = ?`).get(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'منطقة الشحن غير موجودة.' });
      return;
    }
    const b = req.body || {};
    db.prepare(`
      UPDATE shipping_zones SET
        city_or_zone = ?, fee = ?, estimate_min_days = ?, estimate_max_days = ?,
        estimate_text = ?, is_remote = ?, is_active = ?, delivery_instructions = ?
      WHERE id = ?
    `).run(
      b.cityOrZone !== undefined ? String(b.cityOrZone) : String(existing.city_or_zone),
      b.fee !== undefined ? Math.max(0, Number(b.fee)) : Number(existing.fee),
      b.estimateMinDays !== undefined ? Number(b.estimateMinDays) : Number(existing.estimate_min_days),
      b.estimateMaxDays !== undefined ? Number(b.estimateMaxDays) : Number(existing.estimate_max_days),
      b.estimateText !== undefined ? String(b.estimateText) : String(existing.estimate_text),
      b.isRemote !== undefined ? (b.isRemote ? 1 : 0) : Number(existing.is_remote),
      b.isActive !== undefined ? (b.isActive ? 1 : 0) : Number(existing.is_active),
      b.deliveryInstructions !== undefined ? String(b.deliveryInstructions) : String(existing.delivery_instructions),
      req.params.id
    );
    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'SHIPPING_ZONE_UPDATE',
      entityType: 'shipping_zone',
      entityId: req.params.id,
    });
    res.json({ ok: true });
  });

  // ──────────────────────────────────────────────────────────────
  // ADMIN CONTENT, BANNERS, ANNOUNCEMENTS, REVIEWS & DISCOUNTS
  // ──────────────────────────────────────────────────────────────
  router.get('/admin/content', requireAdmin('manage_content'), (_req, res) => {
    const settings = getSiteSettings();
    const banners = db.prepare(`SELECT * FROM banners ORDER BY sort_order ASC`).all().map((b) => ({
      id: String(b.id),
      title: String(b.title),
      subtitle: String(b.subtitle),
      ctaPrimaryText: String(b.cta_primary_text),
      ctaPrimaryLink: String(b.cta_primary_link),
      ctaSecondaryText: String(b.cta_secondary_text ?? ''),
      ctaSecondaryLink: String(b.cta_secondary_link ?? ''),
      desktopImage: String(b.desktop_image),
      mobileImage: String(b.mobile_image),
      sortOrder: Number(b.sort_order),
      isActive: Boolean(b.is_active),
      startsAt: b.starts_at ? String(b.starts_at) : null,
      endsAt: b.ends_at ? String(b.ends_at) : null,
    }));
    const announcements = db.prepare(`SELECT * FROM announcements ORDER BY priority ASC`).all().map((a) => ({
      id: String(a.id),
      text: String(a.text),
      priority: Number(a.priority),
      isActive: Boolean(a.is_active),
    }));
    res.json({ settings, banners, announcements });
  });

  router.patch('/admin/content', requireAdmin('manage_content'), (req, res) => {
    const b = req.body || {};
    if (b.settings) {
      saveSiteSettings(b.settings);
    }
    if (Array.isArray(b.announcements)) {
      db.prepare(`DELETE FROM announcements`).run();
      const ins = db.prepare(`INSERT INTO announcements (id, text, priority, is_active) VALUES (?, ?, ?, ?)`);
      b.announcements.forEach((a: { id?: string; text: string; priority?: number; isActive?: boolean }, i: number) => {
        if (String(a.text || '').trim()) {
          ins.run(a.id || crypto.randomUUID(), String(a.text).trim(), Number(a.priority ?? i + 1), a.isActive !== false ? 1 : 0);
        }
      });
    }
    if (Array.isArray(b.banners)) {
      db.prepare(`DELETE FROM banners`).run();
      const insB = db.prepare(`
        INSERT INTO banners (id, title, subtitle, cta_primary_text, cta_primary_link, cta_secondary_text, cta_secondary_link, desktop_image, mobile_image, sort_order, is_active, starts_at, ends_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      b.banners.forEach((bn: Record<string, unknown>, i: number) => {
        insB.run(
          String(bn.id || crypto.randomUUID()),
          String(bn.title || ''),
          String(bn.subtitle || ''),
          String(bn.ctaPrimaryText || 'اكتشفي المجموعة'),
          String(bn.ctaPrimaryLink || '/shop'),
          String(bn.ctaSecondaryText || ''),
          String(bn.ctaSecondaryLink || ''),
          String(bn.desktopImage || ''),
          String(bn.mobileImage || bn.desktopImage || ''),
          Number(bn.sortOrder ?? i + 1),
          bn.isActive !== false ? 1 : 0,
          bn.startsAt ? String(bn.startsAt) : null,
          bn.endsAt ? String(bn.endsAt) : null
        );
      });
    }
    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'CONTENT_UPDATE',
      entityType: 'site_content',
      entityId: 'global',
    });
    res.json({ ok: true, settings: getSiteSettings() });
  });

  router.get('/admin/reviews', requireAdmin('manage_reviews'), (_req, res) => {
    const reviews = db
      .prepare(`SELECT r.*, p.name as product_name FROM reviews r JOIN products p ON p.id = r.product_id ORDER BY r.created_at DESC`)
      .all()
      .map(mapReviewRow);
    res.json({ reviews });
  });

  router.patch('/admin/reviews/:id', requireAdmin('manage_reviews'), (req, res) => {
    const status = String(req.body?.status || '');
    if (!['APPROVED', 'REJECTED', 'PENDING'].includes(status)) {
      res.status(400).json({ error: 'حالة غير صالحة.' });
      return;
    }
    db.prepare(`UPDATE reviews SET status = ? WHERE id = ?`).run(status, req.params.id);
    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'REVIEW_MODERATE',
      entityType: 'review',
      entityId: req.params.id,
      metadata: { status },
    });
    res.json({ ok: true });
  });

  router.get('/admin/discounts', requireAdmin('manage_discounts'), (_req, res) => {
    const discounts = db.prepare(`SELECT * FROM discounts ORDER BY code ASC`).all().map(mapDiscountRow);
    res.json({ discounts });
  });

  router.post('/admin/discounts', requireAdmin('manage_discounts'), (req, res) => {
    const b = req.body || {};
    const code = String(b.code || '').trim().toUpperCase();
    const type = b.type === 'FIXED' ? 'FIXED' : 'PERCENTAGE';
    const value = Math.max(1, Number(b.value || 0));
    if (!code || Number.isNaN(value)) {
      res.status(400).json({ error: 'يرجى إدخال كود الخصم وقيمته.' });
      return;
    }
    const id = crypto.randomUUID();
    try {
      db.prepare(`
        INSERT INTO discounts (id, code, type, value, min_order_amount, category_id, product_id, max_uses, expires_at, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        code,
        type,
        value,
        Math.max(0, Number(b.minOrderAmount || 0)),
        b.categoryId ? String(b.categoryId) : null,
        b.productId ? String(b.productId) : null,
        b.maxUses ? Number(b.maxUses) : null,
        b.expiresAt ? String(b.expiresAt) : null,
        b.isActive !== false ? 1 : 0
      );
      res.status(201).json({ ok: true });
    } catch {
      res.status(409).json({ error: 'كود الخصم مستخدم بالفعل.' });
    }
  });

  router.patch('/admin/discounts/:id', requireAdmin('manage_discounts'), (req, res) => {
    db.prepare(`UPDATE discounts SET is_active = ? WHERE id = ?`).run(
      req.body?.isActive ? 1 : 0,
      req.params.id
    );
    res.json({ ok: true });
  });

  // ──────────────────────────────────────────────────────────────
  // ADMIN USERS, SETTINGS, EXPORTS & AUDIT LOGS
  // ──────────────────────────────────────────────────────────────
  router.get('/admin/users', requireAdmin('manage_users'), (_req, res) => {
    const users = db
      .prepare(`SELECT id, email, name, role, custom_permissions_json, is_active, created_at, last_login_at FROM admins ORDER BY created_at DESC`)
      .all()
      .map((u) => ({
        id: String(u.id),
        email: String(u.email),
        name: String(u.name),
        role: u.role as AdminRole,
        customPermissions: JSON.parse(String(u.custom_permissions_json || '[]')) as Permission[],
        isActive: Boolean(u.is_active),
        createdAt: String(u.created_at),
        lastLoginAt: u.last_login_at ? String(u.last_login_at) : null,
      }));
    res.json({ users });
  });

  router.post('/admin/users', requireAdmin('manage_users'), (req, res) => {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const email = String(b.email || '').trim().toLowerCase();
    const password = String(b.password || '');
    const role = (['SUPER_ADMIN', 'PRODUCT_MANAGER', 'ORDER_MANAGER', 'CONTENT_MANAGER'].includes(b.role)
      ? b.role
      : 'ORDER_MANAGER') as AdminRole;
    const customPermissions = Array.isArray(b.customPermissions) ? b.customPermissions : [];

    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'يرجى إدخال الاسم والبريد الإلكتروني الصحيح.' });
      return;
    }
    const pwCheck = validateStrongPassword(password);
    if (!pwCheck.ok) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    try {
      db.prepare(`
        INSERT INTO admins (id, email, name, password_hash, role, custom_permissions_json, is_active, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?)
      `).run(id, email, name, hashPassword(password), role, JSON.stringify(customPermissions), now);

      writeAuditLog({
        actorId: req.admin!.id,
        actorName: req.admin!.name,
        actorRole: req.admin!.role,
        action: 'ADMIN_USER_CREATE',
        entityType: 'admin',
        entityId: id,
        metadata: { email, role, customPermissions },
      });
      res.status(201).json({ ok: true });
    } catch {
      res.status(409).json({ error: 'البريد الإلكتروني مستخدم لحساب إداري آخر.' });
    }
  });

  router.patch('/admin/users/:id', requireAdmin('manage_users'), (req, res) => {
    const targetId = req.params.id;
    const existing = db.prepare(`SELECT * FROM admins WHERE id = ?`).get(targetId);
    if (!existing) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    const b = req.body || {};
    const nextRole = b.role ? String(b.role) : String(existing.role);
    const nextPerms = Array.isArray(b.customPermissions)
      ? JSON.stringify(b.customPermissions)
      : String(existing.custom_permissions_json);
    const nextActive = b.isActive !== undefined ? (b.isActive ? 1 : 0) : Number(existing.is_active);

    if (targetId === req.admin!.id && nextActive === 0) {
      res.status(400).json({ error: 'لا يمكنكِ تعطيل حسابكِ الحالي.' });
      return;
    }

    db.prepare(`UPDATE admins SET role = ?, custom_permissions_json = ?, is_active = ? WHERE id = ?`).run(
      nextRole,
      nextPerms,
      nextActive,
      targetId
    );
    if (nextActive === 0) revokeAllSubjectSessions(targetId);

    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'ADMIN_USER_UPDATE',
      entityType: 'admin',
      entityId: targetId,
      metadata: { nextRole, nextActive },
    });
    res.json({ ok: true });
  });

  router.get('/admin/settings', requireAdmin('manage_settings'), (_req, res) => {
    res.json({ settings: getSiteSettings() });
  });

  router.patch('/admin/settings', requireAdmin('manage_settings'), (req, res) => {
    const updated = saveSiteSettings(req.body || {});
    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'SETTINGS_UPDATE',
      entityType: 'settings',
      entityId: 'global',
    });
    res.json({ settings: updated });
  });

  router.get('/admin/audit-logs', requireAdmin('view_audit_logs'), (_req, res) => {
    const logs = db
      .prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200`)
      .all()
      .map((l) => ({
        id: String(l.id),
        actorId: String(l.actor_id),
        actorName: String(l.actor_name),
        actorRole: String(l.actor_role),
        action: String(l.action),
        entityType: String(l.entity_type),
        entityId: String(l.entity_id),
        metadata: JSON.parse(String(l.metadata_json || '{}')),
        createdAt: String(l.created_at),
      }));
    res.json({ logs });
  });

  router.get('/admin/export/:type', requireAdmin('export_data'), (req, res) => {
    const type = req.params.type;
    let csv = '\uFEFF'; // UTF-8 BOM for Arabic Excel compatibility

    if (type === 'orders') {
      const rows = db.prepare(`SELECT * FROM orders ORDER BY created_at DESC`).all();
      csv += 'OrderNumber,CustomerName,Phone,Governorate,City,TotalEGP,PaymentStatus,OrderStatus,CreatedAt\n';
      for (const r of rows) {
        csv += [
          r.order_number,
          r.customer_name,
          r.phone,
          r.governorate,
          r.city,
          r.total_amount,
          r.payment_status,
          r.status,
          r.created_at,
        ]
          .map(sanitizeCsvCell)
          .join(',') + '\n';
      }
    } else if (type === 'products') {
      const rows = db.prepare(`SELECT p.*, c.name as cat_name FROM products p JOIN categories c ON c.id = p.category_id`).all();
      csv += 'SKU,Name,Category,Price,DiscountPrice,AvailableQty,ReservedQty,SoldQty\n';
      for (const r of rows) {
        csv += [
          r.sku,
          r.name,
          r.cat_name,
          r.price,
          r.discount_price ?? '',
          r.available_qty,
          r.reserved_qty,
          r.sold_qty,
        ]
          .map(sanitizeCsvCell)
          .join(',') + '\n';
      }
    } else if (type === 'customers') {
      const rows = db.prepare(`SELECT * FROM customers ORDER BY created_at DESC`).all();
      csv += 'Name,Phone,Email,CreatedAt\n';
      for (const r of rows) {
        csv += [r.name, r.phone, r.email ?? '', r.created_at].map(sanitizeCsvCell).join(',') + '\n';
      }
    } else {
      res.status(400).json({ error: 'نوع التصدير غير مدعوم.' });
      return;
    }

    writeAuditLog({
      actorId: req.admin!.id,
      actorName: req.admin!.name,
      actorRole: req.admin!.role,
      action: 'DATA_EXPORT',
      entityType: type,
      entityId: type,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="mesk-${type}.csv"`);
    res.send(csv);
  });

  return router;
}
