import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import type { User } from '@supabase/supabase-js';
import { hasAdminPermission, normalizeEgyptianPhone, validateEgyptianPhone, calculateOrderTotals, buildMessengerOrderPayload } from '../src/shared/rules';
import type { AdminRole, Permission, Product } from '../src/shared/types';
import type { Tables } from '../src/shared/database.types';
import { createServerSupabaseClient } from './supabase';
import { getDefaultSiteSettings } from './db';
import { mapCategory, mapProduct, mapReview, mapShipping } from './supabase-storefront';

type AuthContext = { client: ReturnType<typeof createServerSupabaseClient>; user: User; token: string; role?: AdminRole; permissions?: Permission[] };
type CategoryRow = Tables<'categories'>;
type ProductRow = Tables<'products'>;

const uploads = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

function tokenFor(req: Request): string | null {
  const auth = req.headers.authorization;
  return auth?.startsWith('Bearer ') ? auth.slice(7).trim() || null : null;
}

async function authFor(req: Request, res: Response): Promise<AuthContext | null> {
  const token = tokenFor(req);
  if (!token) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول أولًا.' });
    return null;
  }
  const client = createServerSupabaseClient(token);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) {
    res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجددًا.' });
    return null;
  }
  return { client, user: data.user, token };
}

function admin(required?: Permission) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = await authFor(req, res);
      if (!auth) return;
      const { data: roles, error } = await auth.client.from('user_roles').select('role,permissions').eq('user_id', auth.user.id);
      if (error) throw error;
      if (!roles?.length) {
        res.status(403).json({ error: 'هذا الحساب غير مخول بدخول لوحة الإدارة.' });
        return;
      }
      const role = (roles.find((r) => r.role === 'SUPER_ADMIN')?.role ?? roles[0].role) as AdminRole;
      const permissions = [...new Set(roles.flatMap((r) => r.permissions ?? []))] as Permission[];
      if (required && !hasAdminPermission(role, permissions, required)) {
        res.status(403).json({ error: 'ليس لديكِ صلاحية لتنفيذ هذا الإجراء.' });
        return;
      }
      res.locals.meskAuth = { ...auth, role, permissions } satisfies AuthContext;
      next();
    } catch {
      res.status(503).json({ error: 'تعذر التحقق من صلاحيات الإدارة حاليًا.' });
    }
  };
}

function customer() {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = await authFor(req, res);
      if (!auth) return;
      res.locals.meskAuth = auth satisfies AuthContext;
      next();
    } catch {
      res.status(503).json({ error: 'تعذر التحقق من جلسة الحساب حاليًا.' });
    }
  };
}

function context(res: Response): AuthContext {
  return res.locals.meskAuth as AuthContext;
}

function profilePayload(user: User, profile: { full_name: string; phone: string | null } | null) {
  return {
    id: user.id,
    name: profile?.full_name || String(user.user_metadata?.full_name || ''),
    phone: profile?.phone || String(user.user_metadata?.phone || ''),
    email: user.email ?? null,
  };
}

function slugify(value: string): string {
  return value.trim().toLowerCase().replace(/[^\u0600-\u06FFa-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

function apiOrder(row: Record<string, any>, items: Record<string, any>[] = [], history: Record<string, any>[] = [], payment?: Record<string, any>, includeAdmin = false) {
  const address = row.shipping_address && typeof row.shipping_address === 'object' ? row.shipping_address : {};
  return {
    id: row.id,
    orderNumber: row.order_number,
    customerId: row.customer_id,
    customerName: row.customer_name,
    phone: row.customer_phone,
    altPhone: address.altPhone || '',
    governorate: address.governorate || '',
    city: address.city || '',
    address: address.address || '',
    buildingNumber: address.buildingNumber || '',
    floorApartment: address.floorApartment || '',
    deliveryInstructions: address.deliveryInstructions || '',
    customerNotes: row.customer_note || '',
    ...(includeAdmin ? { internalAdminNotes: row.admin_note || '' } : {}),
    subtotal: Number(row.subtotal),
    discountAmount: Number(row.discount_amount),
    couponCode: null,
    shippingFee: Number(row.shipping_fee),
    totalAmount: Number(row.total_amount),
    status: row.status,
    paymentStatus: row.payment_status,
    expectedDeliveryText: row.expected_delivery_min_days === null ? '' : `من ${row.expected_delivery_min_days} إلى ${row.expected_delivery_max_days} أيام عمل`,
    reservationExpiresAt: null,
    allowUnpaidShipment: false,
    trackingNumber: row.tracking_number ?? null,
    items: items.map((item) => ({
      id: item.id,
      orderId: item.order_id,
      productId: item.product_id ?? '',
      productName: item.product_name,
      productSku: item.sku ?? '',
      productImage: item.image_url ?? '',
      selectedColor: item.selected_options?.color ?? '',
      selectedSize: item.selected_options?.size ?? '',
      quantity: item.quantity,
      unitPrice: Number(item.unit_price),
      originalUnitPrice: Number(item.unit_price),
      lineTotal: Number(item.line_total),
    })),
    statusHistory: history.map((entry) => ({
      id: entry.id,
      orderId: entry.order_id,
      status: entry.new_status,
      statusLabelAr: entry.note ?? entry.new_status,
      note: entry.note ?? '',
      actorName: entry.actor_id ? 'إدارة مِسك' : 'النظام',
      createdAt: entry.created_at,
    })),
    payment: payment ? {
      id: payment.id,
      orderId: payment.order_id,
      orderNumber: row.order_number,
      customerName: row.customer_name,
      amount: Number(payment.amount),
      status: payment.status,
      method: payment.method,
      confirmedByAdminId: payment.confirmed_by,
      confirmedByAdminName: payment.confirmed_by ? 'إدارة مِسك' : null,
      confirmedAt: payment.confirmed_at,
      verificationNote: payment.verification_note ?? '',
      createdAt: payment.created_at,
    } : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function loadOrder(client: ReturnType<typeof createServerSupabaseClient>, id: string, includeAdmin = false) {
  const { data: row, error } = await client.from('orders').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!row) return null;
  const [items, history, payment] = await Promise.all([
    client.from('order_items').select('*').eq('order_id', id).order('created_at'),
    client.from('order_status_history').select('*').eq('order_id', id).order('created_at'),
    client.from('payments').select('*').eq('order_id', id).maybeSingle(),
  ]);
  if (items.error) throw items.error;
  if (history.error) throw history.error;
  if (payment.error) throw payment.error;
  return apiOrder(row, items.data ?? [], history.data ?? [], payment.data ?? undefined, includeAdmin);
}

function rpcError(error: { code?: string; message?: string }, res: Response) {
  if (error.code === '42501') return res.status(403).json({ error: 'ليس لديكِ صلاحية لتنفيذ هذا الإجراء.' });
  if (error.code === '23514') return res.status(409).json({ error: 'الكمية المطلوبة لم تعد متاحة بالمخزون.' });
  if (error.code === 'P0002') return res.status(404).json({ error: 'المنتج أو الطلب غير متاح.' });
  if (error.code === '23505') return res.status(409).json({ error: 'تم تسجيل الطلب مسبقًا.' });
  if (error.code === '22023') return res.status(400).json({ error: error.message || 'يرجى مراجعة بيانات الطلب.' });
  return res.status(503).json({ error: 'تعذر إتمام العملية حاليًا.' });
}

async function currentMessengerUrl(client: ReturnType<typeof createServerSupabaseClient>): Promise<string> {
  const { data } = await client.from('site_settings').select('value').eq('key', 'global').eq('is_public', true).maybeSingle();
  const value = data?.value;
  return value && typeof value === 'object' && !Array.isArray(value) ? String((value as Record<string, unknown>).messengerUrl ?? '') : '';
}

function imageKind(buffer: Buffer): { ext: string; mime: string } | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return { ext: 'png', mime: 'image/png' };
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp' && /avif|avis/.test(buffer.toString('ascii', 8, 12))) return { ext: 'avif', mime: 'image/avif' };
  return null;
}

export function createSupabaseApiRouter(): express.Router {
  const router = express.Router();
  const routeMethods = router as unknown as Record<string, (...args: any[]) => unknown>;
  for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    const register = routeMethods[method].bind(router);
    routeMethods[method] = (...args: any[]) => register(...args.map((arg) => typeof arg === 'function'
      ? ((req: Request, res: Response, next: NextFunction) => Promise.resolve(arg(req, res, next)).catch(next))
      : arg));
  }
  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false });
  const orderLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false });

  // Supabase Auth owns customer credentials. The admin bootstrap endpoint is intentionally closed;
  // the initial administrator must be provisioned by the trusted server-side script.
  router.get('/admin/auth/bootstrap-status', (_req, res) => res.json({ needsSetup: false, hasEnvPasscode: false, hasAdmins: true }));
  router.post('/admin/auth/bootstrap', (_req, res) => res.status(403).json({ error: 'الحساب الإداري الأول يجب تفعيله من خلال إجراء إداري موثوق.' }));

  router.post('/customer/auth/register', authLimiter, async (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const phoneCheck = validateEgyptianPhone(String(req.body?.phone ?? ''));
    const password = String(req.body?.password ?? '');
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !phoneCheck.valid || password.length < 8) {
      res.status(400).json({ error: 'يرجى مراجعة الاسم والبريد والهاتف وكلمة المرور.' });
      return;
    }
    try {
      const client = createServerSupabaseClient();
      const { data, error } = await client.auth.signUp({
        email, password,
        options: { data: { full_name: name, phone: phoneCheck.normalized } },
      });
      if (error) {
        res.status(400).json({ error: 'تعذر إنشاء الحساب. تحققي من البيانات أو استخدمي تسجيل الدخول.' });
        return;
      }
      res.status(201).json({
        token: data.session?.access_token ?? null,
        customer: data.user ? { id: data.user.id, name, phone: phoneCheck.normalized, email } : null,
        requiresEmailConfirmation: !data.session,
        message: data.session ? 'تم إنشاء الحساب.' : 'أرسلنا رابط التحقق إلى بريدك الإلكتروني.',
      });
    } catch {
      res.status(503).json({ error: 'خدمة التسجيل غير متاحة حاليًا.' });
    }
  });

  router.post('/customer/auth/login', authLimiter, async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!email || !password) return void res.status(400).json({ error: 'أدخلي البريد الإلكتروني وكلمة المرور.' });
    try {
      const client = createServerSupabaseClient();
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error || !data.user || !data.session) return void res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
      const authorized = createServerSupabaseClient(data.session.access_token);
      const { data: profile } = await authorized.from('profiles').select('full_name,phone').eq('id', data.user.id).maybeSingle();
      res.json({ token: data.session.access_token, customer: profilePayload(data.user, profile) });
    } catch {
      res.status(503).json({ error: 'تعذر تسجيل الدخول حاليًا.' });
    }
  });

  router.post('/customer/auth/reset-password', authLimiter, async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return void res.status(400).json({ error: 'أدخلي بريدًا إلكترونيًا صحيحًا.' });
    try {
      const client = createServerSupabaseClient();
      const redirect = process.env.APP_URL ? `${process.env.APP_URL.replace(/\/$/, '')}/account?recovery=1` : undefined;
      const { error } = await client.auth.resetPasswordForEmail(email, redirect ? { redirectTo: redirect } : undefined);
      if (error) throw error;
      res.json({ message: 'إذا كان البريد مسجلًا، سيصلك رابط استعادة كلمة المرور.' });
    } catch {
      res.status(503).json({ error: 'تعذر إرسال رابط الاستعادة حاليًا.' });
    }
  });

  router.post('/customer/auth/logout', customer(), async (_req, res) => {
    const auth = context(res);
    const { error } = await auth.client.auth.signOut({ scope: 'local' });
    if (error) return void res.status(503).json({ error: 'تعذر إنهاء الجلسة حاليًا.' });
    res.json({ ok: true });
  });

  router.get('/customer/me', customer(), async (_req, res) => {
    const auth = context(res);
    const [profile, orders, notifications] = await Promise.all([
      auth.client.from('profiles').select('full_name,phone').eq('id', auth.user.id).maybeSingle(),
      auth.client.from('orders').select('*').eq('customer_id', auth.user.id).order('created_at', { ascending: false }).range(0, 99),
      auth.client.from('notifications').select('id,title,body,read_at,created_at').eq('customer_id', auth.user.id).order('created_at', { ascending: false }).range(0, 99),
    ]);
    if (profile.error || orders.error || notifications.error) return void res.status(503).json({ error: 'تعذر تحميل بيانات الحساب حاليًا.' });
    const orderRows = orders.data ?? [];
    const ids = orderRows.map((row) => row.id);
    const [items, history, payments] = ids.length ? await Promise.all([
      auth.client.from('order_items').select('*').in('order_id', ids),
      auth.client.from('order_status_history').select('*').in('order_id', ids).order('created_at'),
      auth.client.from('payments').select('*').in('order_id', ids),
    ]) : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
    if (items.error || history.error || payments.error) return void res.status(503).json({ error: 'تعذر تحميل سجل الطلبات حاليًا.' });
    const user = profilePayload(auth.user, profile.data);
    res.json({
      customer: user,
      orders: orderRows.map((row) => apiOrder(row, (items.data ?? []).filter((x) => x.order_id === row.id), (history.data ?? []).filter((x) => x.order_id === row.id), (payments.data ?? []).find((x) => x.order_id === row.id), false)),
      notifications: (notifications.data ?? []).map((x) => ({ id: x.id, order_number: '', title: x.title, message: x.body, created_at: x.created_at, read_at: x.read_at })),
    });
  });

  router.patch('/customer/me', customer(), async (req, res) => {
    const auth = context(res);
    const full_name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 160) : undefined;
    const phoneInput = typeof req.body?.phone === 'string' ? req.body.phone : undefined;
    const phone = phoneInput === undefined ? undefined : validateEgyptianPhone(phoneInput);
    if (full_name !== undefined && full_name.length < 2) return void res.status(400).json({ error: 'يرجى إدخال الاسم كاملًا.' });
    if (phone && !phone.valid) return void res.status(400).json({ error: phone.error });
    const update = { ...(full_name !== undefined ? { full_name } : {}), ...(phone ? { phone: phone.normalized } : {}) };
    if (!Object.keys(update).length) return void res.status(400).json({ error: 'لا توجد تغييرات صالحة.' });
    const { error } = await auth.client.from('profiles').update(update).eq('id', auth.user.id);
    if (error) return void res.status(503).json({ error: 'تعذر حفظ بيانات الحساب.' });
    res.json({ ok: true });
  });

  router.put('/customer/cart', customer(), async (req, res) => {
    const auth = context(res);
    const items = Array.isArray(req.body?.items) ? req.body.items : null;
    if (!items || items.length > 100 || items.some((x: any) => !/^[0-9a-f-]{36}$/i.test(String(x.productId)) || !Number.isInteger(Number(x.quantity)) || Number(x.quantity) < 1 || Number(x.quantity) > 50)) {
      return void res.status(400).json({ error: 'حقيبة التسوق تحتوي على بيانات غير صالحة.' });
    }
    const { data: cart, error: cartError } = await auth.client.from('carts').upsert({ customer_id: auth.user.id }, { onConflict: 'customer_id' }).select('id').single();
    if (cartError) return void res.status(503).json({ error: 'تعذر حفظ حقيبة التسوق.' });
    const { error: deleteError } = await auth.client.from('cart_items').delete().eq('cart_id', cart.id);
    if (deleteError) return void res.status(503).json({ error: 'تعذر تحديث حقيبة التسوق.' });
    if (items.length) {
      const rows = items.map((x: any) => ({ cart_id: cart.id, product_id: x.productId, variant_id: x.variantId || null, quantity: Number(x.quantity) }));
      const { error } = await auth.client.from('cart_items').insert(rows);
      if (error) return void res.status(400).json({ error: 'تعذر حفظ بعض عناصر الحقيبة.' });
    }
    res.json({ ok: true });
  });

  router.post('/orders', orderLimiter, async (req, res) => {
    const token = tokenFor(req);
    let client = createServerSupabaseClient();
    if (token) {
      client = createServerSupabaseClient(token);
      const { error } = await client.auth.getUser(token);
      if (error) return void res.status(401).json({ error: 'انتهت صلاحية الجلسة، سجّلي الدخول مجددًا.' });
    }
    const body = req.body ?? {};
    const phone = validateEgyptianPhone(String(body.phone ?? ''));
    const zoneId = String(body.shippingZoneId ?? '');
    const name = String(body.customerName ?? '').trim();
    const items = Array.isArray(body.items) ? body.items : [];
    if (!phone.valid || name.length < 3 || !zoneId || items.length < 1 || items.length > 50) {
      return void res.status(400).json({ error: 'يرجى مراجعة بيانات التوصيل واختيار منطقة شحن متاحة.' });
    }
    const idempotencyKey = /^[0-9a-f-]{36}$/i.test(String(body.idempotencyKey ?? '')) ? String(body.idempotencyKey) : crypto.randomUUID();
    const rpcItems = items.map((x: any) => ({
      productId: String(x.productId), quantity: Number(x.quantity), variantId: x.variantId || null,
      selectedColor: String(x.selectedColor || ''), selectedSize: String(x.selectedSize || ''),
    }));
    const { data, error } = await client.rpc('create_mesk_order', {
      p_idempotency_key: idempotencyKey,
      p_customer_name: name,
      p_customer_phone: phone.normalized,
      p_customer_email: String(body.email ?? ''),
      p_alt_phone: body.altPhone ? normalizeEgyptianPhone(String(body.altPhone)) : '',
      p_governorate: String(body.governorate ?? ''),
      p_city: String(body.city ?? ''),
      p_address_line: String(body.address ?? ''),
      p_building_number: String(body.buildingNumber ?? ''),
      p_floor_apartment: String(body.floorApartment ?? ''),
      p_delivery_instructions: String(body.deliveryInstructions ?? ''),
      p_customer_note: String(body.customerNotes ?? ''),
      p_shipping_zone_id: zoneId,
      p_coupon_code: String(body.couponCode ?? ''),
      p_items: rpcItems,
    });
    if (error) return rpcError(error, res);
    const order = data as unknown as { id: string; orderNumber: string; customerName: string; totalAmount: number; items: Array<{ productName: string; quantity: number }> };
    const messenger = buildMessengerOrderPayload({
      messengerDestination: await currentMessengerUrl(client),
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      itemsSummary: order.items.map((x) => `${x.productName} × ${x.quantity}`).join('، '),
      totalEgp: order.totalAmount,
    });
    res.status(201).json({ order, messenger, message: 'تم تأكيد طلبك بنجاح، برجاء إتمام الدفع عبر ماسنجر.' });
  });

  router.post('/orders/track', async (req, res) => {
    const orderNumber = String(req.body?.orderNumber ?? '').trim().toUpperCase();
    const phoneCheck = validateEgyptianPhone(String(req.body?.phone ?? ''));
    if (!orderNumber) return void res.status(400).json({ error: 'يرجى إدخال رقم الطلب.' });
    if (!phoneCheck.valid && !tokenFor(req)) return void res.status(400).json({ error: 'يرجى إدخال رقم الهاتف المسجل بالطلب.' });
    const client = tokenFor(req) ? createServerSupabaseClient(tokenFor(req)!) : createServerSupabaseClient();
    const { data, error } = await client.rpc('track_mesk_order', { p_order_number: orderNumber, p_phone: phoneCheck.valid ? phoneCheck.normalized : '' });
    if (error) return rpcError(error, res);
    if (!data) return void res.status(404).json({ error: 'لم يتم العثور على طلب مطابق لبيانات التحقق.' });
    const value = data as unknown as Record<string, any>;
    const items = Array.isArray(value.items) ? value.items : [];
    const messenger = buildMessengerOrderPayload({ messengerDestination: await currentMessengerUrl(client), orderNumber, customerName: value.customerName, itemsSummary: items.map((x) => `${x.productName} × ${x.quantity}`).join('، '), totalEgp: Number(value.totalAmount) });
    const history = Array.isArray(value.statusHistory) ? value.statusHistory : [];
    res.json({ order: apiOrder({ ...value, order_number: value.orderNumber, customer_id: value.customerId, customer_name: value.customerName,
      customer_phone: value.phone, shipping_address: value.shippingAddress, subtotal: value.subtotal, discount_amount: value.discountAmount,
      shipping_fee: value.shippingFee, total_amount: value.totalAmount, payment_status: value.paymentStatus, expected_delivery_min_days: value.expectedDeliveryMinDays,
      expected_delivery_max_days: value.expectedDeliveryMaxDays, tracking_number: value.trackingNumber, customer_note: value.customerNotes,
      created_at: value.createdAt, updated_at: value.updatedAt }, items.map((x: any) => ({ ...x, order_id: x.orderId, product_id: x.productId, product_name: x.productName,
        sku: x.productSku, image_url: x.productImage, selected_options: { color: x.selectedColor, size: x.selectedSize }, unit_price: x.unitPrice, line_total: x.lineTotal })),
      history.map((x: any) => ({ ...x, order_id: x.orderId, new_status: x.status, created_at: x.createdAt, actor_id: null })), value.payment ? { ...value.payment, order_id: value.id, confirmed_by: value.payment.confirmedByAdminId, confirmed_at: value.payment.confirmedAt, verification_note: value.payment.verificationNote, created_at: value.payment.createdAt } : undefined), messenger });
  });

  router.post('/coupons/validate', async (req, res) => {
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    const lines = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!code || !lines.length || lines.length > 50) return void res.status(400).json({ error: 'أدخلي كود الخصم واختاري المنتجات.' });
    const client = createServerSupabaseClient();
    const [couponResult, productsResult] = await Promise.all([
      client.from('discounts').select('*').eq('code', code).maybeSingle(),
      client.from('products').select('id,category_id,price,discount_price').in('id', lines.map((x: any) => String(x.productId))),
    ]);
    if (couponResult.error || productsResult.error || !couponResult.data) return void res.status(400).json({ error: 'كود الخصم غير صالح أو منتهي.' });
    const products = new Map((productsResult.data ?? []).map((p) => [p.id, p]));
    const items: Array<{ productId: string; categoryId: string; unitPrice: number; quantity: number }> = lines.map((line: any) => {
      const p = products.get(String(line.productId));
      return { productId: String(line.productId), categoryId: p?.category_id ?? '', unitPrice: Number(p?.discount_price ?? p?.price ?? 0), quantity: Math.max(1, Math.min(50, Math.floor(Number(line.quantity) || 1))) };
    });
    if (items.some((x) => !products.has(x.productId))) return void res.status(400).json({ error: 'أحد المنتجات لم يعد متاحًا.' });
    const row = couponResult.data;
    const coupon = { id: row.id, code: row.code, type: row.discount_type as 'FIXED' | 'PERCENTAGE', value: Number(row.value), minOrderAmount: Number(row.min_order_amount), categoryId: row.category_id, productId: row.product_id, maxUses: row.max_uses, usedCount: row.used_count, expiresAt: row.expires_at, isActive: row.is_active };
    const totals = calculateOrderTotals({ items, shippingFee: Math.max(0, Number(req.body?.shippingFee) || 0), coupon });
    if (totals.couponError) return void res.status(400).json({ error: totals.couponError });
    res.json({ coupon: { code: row.code }, discountAmount: totals.discountAmount });
  });

  router.post('/reviews', customer(), async (req, res) => {
    const auth = context(res);
    const productId = String(req.body?.productId ?? '');
    const orderNumber = String(req.body?.orderNumber ?? '').trim().toUpperCase();
    const phone = validateEgyptianPhone(String(req.body?.phone ?? ''));
    const rating = Number(req.body?.rating);
    const body = String(req.body?.comment ?? '').trim();
    const customerName = String(req.body?.customerDisplayName ?? '').trim();
    if (!phone.valid || !orderNumber || !Number.isInteger(rating) || rating < 1 || rating > 5 || body.length < 3 || body.length > 3000 || customerName.length < 2) return void res.status(400).json({ error: 'راجعي بيانات التقييم.' });
    const { data: proof, error: proofError } = await auth.client.rpc('track_mesk_order', { p_order_number: orderNumber, p_phone: phone.normalized });
    const order = proof as unknown as { status?: string; items?: Array<{ productId?: string }> } | null;
    if (proofError || !order || order.status !== 'DELIVERED' || !order.items?.some((x) => x.productId === productId)) return void res.status(403).json({ error: 'يمكن التقييم بعد استلام المنتج من طلب مطابق.' });
    const { error } = await auth.client.from('reviews').insert({ product_id: productId, customer_id: auth.user.id, customer_name: customerName, rating, body, is_approved: false });
    if (error) return void res.status(400).json({ error: 'تعذر إرسال التقييم.' });
    res.status(201).json({ message: 'تم إرسال تقييمكِ للمراجعة.' });
  });

  router.get('/orders/success/:orderNumber', async (req, res) => {
    const orderNumber = String(req.params.orderNumber ?? '').trim().toUpperCase();
    const accessKey = String(req.headers['x-mesk-order-key'] ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(accessKey)) return void res.status(403).json({ error: 'افتحي تفاصيل الطلب من نفس جلسة إتمام الشراء.' });
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('mesk_order_success', { p_order_number: orderNumber, p_access_key: accessKey });
    if (error) return rpcError(error, res);
    if (!data) return void res.status(404).json({ error: 'الطلب غير موجود.' });
    const payload = data as unknown as { orderSummary: { orderNumber: string; customerFirstName: string; totalAmount: number; items: Array<{ productName: string; quantity: number }> } };
    const messenger = buildMessengerOrderPayload({ messengerDestination: await currentMessengerUrl(client), orderNumber, customerName: payload.orderSummary.customerFirstName, itemsSummary: payload.orderSummary.items.map((x) => `${x.productName} × ${x.quantity}`).join('، '), totalEgp: Number(payload.orderSummary.totalAmount) });
    res.json({ ...payload, messenger });
  });

  router.get('/admin/auth/me', admin(), (_req, res) => {
    const auth = context(res);
    res.json({ token: auth.token, admin: { id: auth.user.id, email: auth.user.email ?? '', name: String(auth.user.user_metadata?.full_name ?? auth.user.email ?? ''), role: auth.role,
      customPermissions: auth.permissions ?? [], isActive: true, createdAt: auth.user.created_at, lastLoginAt: auth.user.last_sign_in_at ?? null } });
  });

  router.post('/admin/auth/login', async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!email || !password) return void res.status(400).json({ error: 'أدخلي البريد الإلكتروني وكلمة المرور.' });
    const client = createServerSupabaseClient();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data.user || !data.session) return void res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
    const authorized = createServerSupabaseClient(data.session.access_token);
    const { data: roles, error: roleError } = await authorized.from('user_roles').select('role,permissions').eq('user_id', data.user.id);
    if (roleError || !roles?.length) {
      await client.auth.signOut({ scope: 'local' });
      return void res.status(403).json({ error: 'هذا الحساب غير مخول بدخول لوحة الإدارة.' });
    }
    const role = (roles.find((r) => r.role === 'SUPER_ADMIN')?.role ?? roles[0].role) as AdminRole;
    const permissions = [...new Set(roles.flatMap((r) => r.permissions ?? []))] as Permission[];
    const { data: profile } = await authorized.from('profiles').select('full_name').eq('id', data.user.id).maybeSingle();
    res.json({ token: data.session.access_token, expiresAt: new Date(data.session.expires_at! * 1000).toISOString(), admin: { id: data.user.id, email, name: profile?.full_name || email, role, customPermissions: permissions, isActive: true, createdAt: data.user.created_at, lastLoginAt: data.user.last_sign_in_at ?? null } });
  });

  router.post('/admin/auth/logout', admin(), async (_req, res) => {
    const { error } = await context(res).client.auth.signOut({ scope: 'local' });
    if (error) return void res.status(503).json({ error: 'تعذر إنهاء الجلسة حاليًا.' });
    res.json({ ok: true });
  });

  router.get('/admin/categories', admin('manage_categories'), async (_req, res) => {
    const client = context(res).client;
    const { data, error } = await client.from('categories').select('*').order('display_order').range(0, 199);
    if (error) return void res.status(503).json({ error: 'تعذر تحميل الأقسام.' });
    const ids = (data ?? []).map((x) => x.id);
    const counts = ids.length ? await client.from('products').select('category_id').in('category_id', ids) : { data: [], error: null };
    if (counts.error) return void res.status(503).json({ error: 'تعذر تحميل الأقسام.' });
    const byCategory = new Map<string, number>();
    for (const product of counts.data ?? []) if (product.category_id) byCategory.set(product.category_id, (byCategory.get(product.category_id) ?? 0) + 1);
    res.json({ categories: (data ?? []).map((x) => mapCategory(x, byCategory.get(x.id) ?? 0)) });
  });

  router.post('/admin/categories', admin('manage_categories'), async (req, res) => {
    const auth = context(res);
    const name = String(req.body?.name ?? '').trim();
    const slug = slugify(String(req.body?.slug || name));
    if (name.length < 2 || !slug) return void res.status(400).json({ error: 'أدخلي اسم القسم.' });
    const payload = { name, slug, description: String(req.body?.description ?? ''), cover_image: req.body?.coverImage || null,
      arch_style: req.body?.archStyle || 'horseshoe', display_order: Number(req.body?.displayOrder ?? 0), is_active: req.body?.isActive !== false,
      seo_title: String(req.body?.seoTitle ?? ''), seo_description: String(req.body?.seoDescription ?? '') };
    const { data, error } = await auth.client.from('categories').insert(payload as never).select('*').single();
    if (error) return void res.status(error.code === '23505' ? 409 : 400).json({ error: 'تعذر إضافة القسم. تحققي من الاسم والرابط.' });
    res.status(201).json({ category: mapCategory(data) });
  });

  router.patch('/admin/categories/:id', admin('manage_categories'), async (req, res) => {
    const body = req.body ?? {};
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = String(body.name).trim();
    if (body.slug !== undefined) update.slug = slugify(String(body.slug));
    if (body.description !== undefined) update.description = String(body.description);
    if (body.coverImage !== undefined) update.cover_image = body.coverImage || null;
    if (body.archStyle !== undefined) update.arch_style = body.archStyle;
    if (body.displayOrder !== undefined) update.display_order = Number(body.displayOrder);
    if (body.isActive !== undefined) update.is_active = Boolean(body.isActive);
    if (body.seoTitle !== undefined) update.seo_title = String(body.seoTitle);
    if (body.seoDescription !== undefined) update.seo_description = String(body.seoDescription);
    const { data, error } = await context(res).client.from('categories').update(update as never).eq('id', req.params.id).select('*').maybeSingle();
    if (error) return void res.status(error.code === '23505' ? 409 : 400).json({ error: 'تعذر تحديث القسم.' });
    if (!data) return void res.status(404).json({ error: 'القسم غير موجود.' });
    res.json({ category: mapCategory(data) });
  });

  router.delete('/admin/categories/:id', admin('manage_categories'), async (req, res) => {
    const auth = context(res);
    const { data: products, error: checkError } = await auth.client.from('products').select('id').eq('category_id', req.params.id).limit(1);
    if (checkError) return void res.status(503).json({ error: 'تعذر التحقق من منتجات القسم.' });
    if (products?.length) return void res.status(409).json({ error: 'انقلي منتجات القسم إلى قسم آخر قبل حذفه.' });
    const { error } = await auth.client.from('categories').delete().eq('id', req.params.id);
    if (error) return void res.status(400).json({ error: 'تعذر حذف القسم.' });
    res.json({ ok: true });
  });

  router.get('/admin/products', admin('manage_products'), async (_req, res) => {
    const client = context(res).client;
    const { data: rows, error } = await client.from('products').select('*').order('created_at', { ascending: false }).range(0, 199);
    if (error) return void res.status(503).json({ error: 'تعذر تحميل المنتجات.' });
    const ids = (rows ?? []).map((x) => x.id);
    if (!ids.length) return void res.json({ products: [] });
    const categoryIds = [...new Set((rows ?? []).map((x) => x.category_id).filter((x): x is string => Boolean(x)))];
    const [cats, images, variants] = await Promise.all([
      categoryIds.length ? client.from('categories').select('*').in('id', categoryIds) : Promise.resolve({ data: [], error: null }),
      client.from('product_images').select('*').in('product_id', ids).order('sort_order'),
      client.from('product_variants').select('*').in('product_id', ids).order('created_at'),
    ]);
    if (cats.error || images.error || variants.error) return void res.status(503).json({ error: 'تعذر تحميل بيانات المنتجات.' });
    const categories = new Map((cats.data ?? []).map((x) => [x.id, x]));
    res.json({ products: (rows ?? []).map((row) => mapProduct(row, row.category_id ? categories.get(row.category_id) : undefined,
      (images.data ?? []).filter((x) => x.product_id === row.id), (variants.data ?? []).filter((x) => x.product_id === row.id))) });
  });

  const saveProduct = async (req: Request, res: Response, existingId?: string) => {
    const auth = context(res);
    const b = req.body ?? {};
    const price = Number(b.price);
    const discount = b.discountPrice == null || b.discountPrice === '' ? null : Number(b.discountPrice);
    const qty = Number(b.availableQty ?? 0);
    const name = String(b.name ?? '').trim();
    const categoryId = String(b.categoryId ?? '');
    const slug = slugify(String(b.slug || name));
    if (!name || !categoryId || !slug || !Number.isFinite(price) || price < 0 || (discount !== null && (!Number.isFinite(discount) || discount < 0 || discount > price)) || !Number.isInteger(qty) || qty < 0) {
      return void res.status(400).json({ error: 'راجعي اسم المنتج والقسم والسعر والكمية.' });
    }
    const update: Record<string, unknown> = {
      category_id: categoryId, name, slug, sku: String(b.sku ?? '').trim() || null, description: String(b.description ?? ''),
      price, discount_price: discount, available_qty: qty,
      colors: Array.isArray(b.colors) ? b.colors : [], sizes: Array.isArray(b.sizes) ? b.sizes : [],
      materials: Array.isArray(b.materials) ? b.materials : [], specifications: b.specifications && typeof b.specifications === 'object' ? b.specifications : {},
      arch_style: b.archStyle || 'horseshoe', is_featured: Boolean(b.isFeatured), is_new_arrival: Boolean(b.isNewArrival),
      is_best_seller: Boolean(b.isBestSeller), is_bundle: Boolean(b.isBundle), is_active: Boolean(b.isActive),
      seo_title: String(b.seoTitle ?? ''), seo_description: String(b.seoDescription ?? ''),
    };
    const productResult = existingId
      ? await auth.client.from('products').update(update as never).eq('id', existingId).select('*').maybeSingle()
      : await auth.client.from('products').insert(update as never).select('*').single();
    if (productResult.error) return void res.status(productResult.error.code === '23505' ? 409 : 400).json({ error: 'تعذر حفظ المنتج. تحققي من الرابط ورقم SKU.' });
    if (!productResult.data) return void res.status(404).json({ error: 'المنتج غير موجود.' });
    const productId = productResult.data.id;
    if (Array.isArray(b.images)) {
      const { error: removeError } = await auth.client.from('product_images').delete().eq('product_id', productId);
      if (removeError) return void res.status(503).json({ error: 'تم حفظ بيانات المنتج وتعذر تحديث صوره.' });
      const imageRows = b.images.filter((x: any) => typeof x?.url === 'string' && /^https:\/\//i.test(x.url)).map((x: any, index: number) => ({
        product_id: productId, url: x.url, alt_text: String(x.altText || name).slice(0, 250), sort_order: index, is_primary: Boolean(x.isPrimary) || index === 0,
      }));
      if (imageRows.length) {
        const { error } = await auth.client.from('product_images').insert(imageRows);
        if (error) return void res.status(503).json({ error: 'تم حفظ بيانات المنتج وتعذر ربط صوره.' });
      }
    }
    res.status(existingId ? 200 : 201).json({ product: productResult.data });
  };
  router.post('/admin/products', admin('manage_products'), (req, res) => { void saveProduct(req, res); });
  router.patch('/admin/products/:id', admin('manage_products'), (req, res) => { void saveProduct(req, res, req.params.id); });
  router.post('/admin/products/:id/duplicate', admin('manage_products'), async (req, res) => {
    const client = context(res).client;
    const { data: source, error } = await client.from('products').select('*').eq('id', req.params.id).maybeSingle();
    if (error || !source) return void res.status(404).json({ error: 'المنتج غير موجود.' });
    const payload = { ...source, id: undefined, slug: `${source.slug}-copy-${crypto.randomUUID().slice(0,8)}`, sku: null, is_active: false, available_qty: 0, reserved_qty: 0, sold_qty: 0 };
    const { data, error: insertError } = await client.from('products').insert(payload).select('*').single();
    if (insertError) return void res.status(400).json({ error: 'تعذر نسخ المنتج.' });
    res.status(201).json({ product: data });
  });
  router.delete('/admin/products/:id', admin('manage_products'), async (req, res) => {
    const { error } = await context(res).client.from('products').update({ is_active: false, available_qty: 0 }).eq('id', req.params.id);
    if (error) return void res.status(400).json({ error: 'تعذر إيقاف المنتج.' });
    res.json({ ok: true, deactivated: true });
  });

  router.post('/uploads', admin('manage_products'), uploads.single('image'), async (req, res) => {
    const auth = context(res);
    const file = req.file;
    if (!file) return void res.status(400).json({ error: 'اختاري صورة للرفع.' });
    const kind = imageKind(file.buffer);
    if (!kind || file.mimetype !== kind.mime) return void res.status(415).json({ error: 'نوع الصورة غير مدعوم.' });
    const role = auth.role!;
    const bucket = role === 'SUPER_ADMIN' || role === 'PRODUCT_MANAGER' ? 'mesk-products' : 'mesk-brand';
    const objectPath = `${auth.user.id}/${crypto.randomUUID()}.${kind.ext}`;
    const { error } = await auth.client.storage.from(bucket).upload(objectPath, file.buffer, { contentType: kind.mime, upsert: false, cacheControl: '31536000' });
    if (error) return void res.status(400).json({ error: 'تعذر رفع الصورة إلى التخزين.' });
    const { data } = auth.client.storage.from(bucket).getPublicUrl(objectPath);
    res.status(201).json({ url: data.publicUrl, bucket, path: objectPath, mimeType: kind.mime, size: file.size });
  });

  router.get('/admin/orders', admin('view_orders'), async (req, res) => {
    const client = context(res).client;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    let query = client.from('orders').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
    if (req.query.status) query = query.eq('status', String(req.query.status));
    const { data, error, count } = await query;
    if (error) return void res.status(503).json({ error: 'تعذر تحميل الطلبات.' });
    const orders = await Promise.all((data ?? []).map((row) => loadOrder(client, row.id, true)));
    res.json({ orders: orders.filter(Boolean), pagination: { total: count ?? 0, limit, offset } });
  });
  router.get('/admin/orders/:id', admin('view_orders'), async (req, res) => {
    const order = await loadOrder(context(res).client, req.params.id, true);
    if (!order) return void res.status(404).json({ error: 'الطلب غير موجود.' });
    res.json({ order });
  });
  router.patch('/admin/orders/:id/status', admin('manage_orders'), async (req, res) => {
    const auth = context(res);
    const status = String(req.body?.status ?? '');
    const allowed = ['AWAITING_PAYMENT','PAYMENT_UNDER_REVIEW','PROCESSING','SHIPPED','OUT_FOR_DELIVERY','DELIVERED','CANCELLED','REFUNDED'];
    if (!allowed.includes(status)) return void res.status(400).json({ error: 'حالة الطلب غير صالحة.' });
    const { error } = await auth.client.rpc('update_mesk_order_status', { p_order_id: req.params.id, p_next_status: status, p_note: String(req.body?.note ?? ''), p_tracking_number: String(req.body?.trackingNumber ?? '') });
    if (error) return rpcError(error, res);
    const order = await loadOrder(auth.client, req.params.id, true);
    res.json({ order });
  });
  router.patch('/admin/orders/:id/notes', admin('manage_orders'), async (req, res) => {
    const note = String(req.body?.internalAdminNotes ?? '').slice(0, 4000);
    const { error } = await context(res).client.from('orders').update({ admin_note: note }).eq('id', req.params.id);
    if (error) return void res.status(400).json({ error: 'تعذر حفظ الملاحظة.' });
    res.json({ ok: true });
  });
  router.get('/admin/payments', admin('view_orders'), async (_req, res) => {
    const client = context(res).client;
    const { data, error } = await client.from('payments').select('*').order('created_at', { ascending: false }).range(0, 199);
    if (error) return void res.status(503).json({ error: 'تعذر تحميل المدفوعات.' });
    const rows = await Promise.all((data ?? []).map(async (payment) => {
      const { data: order } = await client.from('orders').select('order_number,customer_name').eq('id', payment.order_id).maybeSingle();
      return { id: payment.id, orderId: payment.order_id, orderNumber: order?.order_number ?? '', customerName: order?.customer_name ?? '', amount: Number(payment.amount), status: payment.status,
        method: payment.method, confirmedByAdminId: payment.confirmed_by, confirmedByAdminName: payment.confirmed_by ? 'إدارة مِسك' : null, confirmedAt: payment.confirmed_at,
        verificationNote: payment.verification_note ?? '', createdAt: payment.created_at };
    }));
    res.json({ payments: rows });
  });
  router.post('/admin/payments/:orderId/confirm', admin('confirm_payment'), async (req, res) => {
    const auth = context(res);
    const { data: order, error: orderError } = await auth.client.from('orders').select('total_amount').eq('id', req.params.orderId).maybeSingle();
    if (orderError || !order) return void res.status(404).json({ error: 'الطلب غير موجود.' });
    const { error } = await auth.client.rpc('confirm_manual_payment', {
      target_order_id: req.params.orderId,
      verified_amount: Number(order.total_amount),
      verification_note: String(req.body?.verificationNote ?? '').slice(0, 2000),
    });
    if (error) return rpcError(error, res);
    res.json({ order: await loadOrder(auth.client, req.params.orderId, true) });
  });

  router.get('/admin/shipping', admin('manage_shipping'), async (_req, res) => {
    const { data, error } = await context(res).client.from('shipping_zones').select('*').order('is_remote').order('governorate');
    if (error) return void res.status(503).json({ error: 'تعذر تحميل مناطق الشحن.' });
    res.json({ zones: (data ?? []).map(mapShipping) });
  });
  router.patch('/admin/shipping/:id', admin('manage_shipping'), async (req, res) => {
    const body = req.body ?? {};
    const update: Record<string, unknown> = {};
    if (body.fee !== undefined && Number.isFinite(Number(body.fee)) && Number(body.fee) >= 0) update.fee = Number(body.fee);
    if (body.estimateText !== undefined) update.estimate_text = String(body.estimateText).slice(0, 250);
    if (body.isActive !== undefined) update.is_active = Boolean(body.isActive);
    const { data, error } = await context(res).client.from('shipping_zones').update(update as never).eq('id', req.params.id).select('*').maybeSingle();
    if (error) return void res.status(400).json({ error: 'تعذر تحديث منطقة الشحن.' });
    if (!data) return void res.status(404).json({ error: 'منطقة الشحن غير موجودة.' });
    res.json({ zone: mapShipping(data) });
  });

  router.get('/admin/inventory', admin('manage_inventory'), async (_req, res) => {
    const client = context(res).client;
    const { data: rows, error } = await client.from('products').select('*').order('name').range(0, 999);
    if (error) return void res.status(503).json({ error: 'تعذر تحميل المخزون.' });
    const ids = (rows ?? []).map((x) => x.id);
    const [categories, images, variants, movementResult] = await Promise.all([
      client.from('categories').select('*').range(0, 999),
      ids.length ? client.from('product_images').select('*').in('product_id', ids).order('sort_order') : Promise.resolve({ data: [], error: null }),
      ids.length ? client.from('product_variants').select('*').in('product_id', ids) : Promise.resolve({ data: [], error: null }),
      client.from('inventory_movements').select('*').order('created_at', { ascending: false }).range(0, 99),
    ]);
    if (categories.error || images.error || variants.error || movementResult.error) return void res.status(503).json({ error: 'تعذر تحميل تفاصيل المخزون.' });
    const categoryMap = new Map((categories.data ?? []).map((x) => [x.id, x]));
    const products = (rows ?? []).map((row) => mapProduct(row, row.category_id ? categoryMap.get(row.category_id) : undefined, (images.data ?? []).filter((x) => x.product_id === row.id), (variants.data ?? []).filter((x) => x.product_id === row.id)));
    const names = new Map(products.map((x) => [x.id, x.name]));
    const movements = (movementResult.data ?? []).map((x) => ({ id: x.id, productId: x.product_id, productName: names.get(x.product_id) ?? '', delta: x.quantity_delta, type: x.movement_type === 'RESERVATION' ? 'RESERVE' : x.movement_type === 'RELEASE' ? 'RELEASE' : x.movement_type === 'SALE' ? 'SOLD' : x.movement_type, reason: x.note ?? '', actorName: x.actor_id ? 'إدارة مِسك' : 'النظام', createdAt: x.created_at }));
    res.json({ products, movements });
  });
  router.post('/admin/inventory/adjust', admin('manage_inventory'), async (req, res) => {
    const delta = Number(req.body?.delta);
    const reason = String(req.body?.reason ?? '').trim();
    if (!Number.isInteger(delta) || delta === 0 || reason.length < 3 || reason.length > 500) return void res.status(400).json({ error: 'أدخلي سببًا وكمية صحيحة للتعديل.' });
    const { error } = await context(res).client.rpc('adjust_mesk_inventory', { p_product_id: String(req.body?.productId ?? ''), p_delta: delta, p_reason: reason });
    if (error) return rpcError(error, res);
    res.json({ ok: true });
  });
  router.post('/admin/inventory/release-expired', admin('manage_inventory'), async (_req, res) => {
    const { data, error } = await context(res).client.rpc('release_expired_mesk_reservations');
    if (error) return rpcError(error, res);
    res.json({ releasedCount: data ?? 0 });
  });

  router.get('/admin/customers', admin('manage_customers'), async (_req, res) => {
    const client = context(res).client;
    const { data: customers, error } = await client.from('customers').select('id,profiles(full_name,phone)').order('created_at', { ascending: false }).range(0, 499);
    if (error) return void res.status(503).json({ error: 'تعذر تحميل العميلات.' });
    const ids = (customers ?? []).map((x) => x.id);
    const { data: orders, error: orderError } = ids.length ? await client.from('orders').select('customer_id,total_amount,created_at').in('customer_id', ids).eq('payment_status', 'PAID') : { data: [], error: null };
    if (orderError) return void res.status(503).json({ error: 'تعذر تحميل سجل المشتريات.' });
    const summary = new Map<string, { count: number; total: number; last: string | null }>();
    for (const order of orders ?? []) {
      if (!order.customer_id) continue;
      const value = summary.get(order.customer_id) ?? { count: 0, total: 0, last: null };
      value.count += 1; value.total += Number(order.total_amount);
      if (!value.last || order.created_at > value.last) value.last = order.created_at;
      summary.set(order.customer_id, value);
    }
    res.json({ customers: (customers ?? []).map((x) => {
      const profile = Array.isArray(x.profiles) ? x.profiles[0] : x.profiles;
      const value = summary.get(x.id) ?? { count: 0, total: 0, last: null };
      return { id: x.id, name: profile?.full_name ?? '', phone: profile?.phone ?? '', orderCount: value.count, totalSpent: value.total, lastOrderAt: value.last };
    }) });
  });
  router.get('/admin/customers/:id', admin('manage_customers'), async (req, res) => {
    const client = context(res).client;
    const [profile, orders] = await Promise.all([
      client.from('profiles').select('id,full_name,phone').eq('id', req.params.id).maybeSingle(),
      client.from('orders').select('id,order_number,total_amount,created_at').eq('customer_id', req.params.id).order('created_at', { ascending: false }).range(0, 99),
    ]);
    if (profile.error || orders.error) return void res.status(503).json({ error: 'تعذر تحميل بيانات العميلة.' });
    if (!profile.data) return void res.status(404).json({ error: 'العميلة غير موجودة.' });
    res.json({ customer: { name: profile.data.full_name, phone: profile.data.phone ?? '', email: '', notes: '' }, orders: (orders.data ?? []).map((x) => ({ id: x.id, orderNumber: x.order_number, totalAmount: Number(x.total_amount), createdAt: x.created_at })) });
  });

  router.get('/admin/content', admin('manage_content'), async (_req, res) => {
    const client = context(res).client;
    const [settings, banners] = await Promise.all([
      client.from('site_settings').select('value').eq('key', 'global').maybeSingle(),
      client.from('banners').select('*').order('sort_order').range(0, 99),
    ]);
    if (settings.error || banners.error) return void res.status(503).json({ error: 'تعذر تحميل محتوى المتجر.' });
    const value = settings.data?.value && typeof settings.data.value === 'object' && !Array.isArray(settings.data.value) ? settings.data.value as Record<string, unknown> : {};
    res.json({ settings: { ...getDefaultSiteSettings(), ...value }, announcements: Array.isArray(value.announcements) ? value.announcements : [], banners: (banners.data ?? []).map((b) => ({ id: b.id, title: b.title, subtitle: b.subtitle, ctaPrimaryText: b.cta_primary_text ?? '', ctaPrimaryLink: b.cta_primary_link ?? '', ctaSecondaryText: b.cta_secondary_text ?? '', ctaSecondaryLink: b.cta_secondary_link ?? '', desktopImage: b.desktop_image ?? '', mobileImage: b.mobile_image ?? '', sortOrder: b.sort_order, isActive: b.is_active, startsAt: b.starts_at, endsAt: b.ends_at })) });
  });
  router.patch('/admin/content', admin('manage_content'), async (req, res) => {
    const auth = context(res);
    const settings = req.body?.settings && typeof req.body.settings === 'object' ? req.body.settings : {};
    const value = { ...settings, announcements: Array.isArray(req.body?.announcements) ? req.body.announcements : [] };
    const { error: settingError } = await auth.client.from('site_settings').upsert({ key: 'global', value: value as never, is_public: true, updated_by: auth.user.id }, { onConflict: 'key' });
    if (settingError) return void res.status(400).json({ error: 'تعذر حفظ إعدادات المحتوى.' });
    const banners = Array.isArray(req.body?.banners) ? req.body.banners : [];
    for (let i = 0; i < banners.length; i += 1) {
      const b = banners[i];
      if (!b?.id) continue;
      const update = { title: String(b.title ?? ''), subtitle: String(b.subtitle ?? ''), cta_primary_text: String(b.ctaPrimaryText ?? ''), cta_primary_link: String(b.ctaPrimaryLink ?? ''), cta_secondary_text: String(b.ctaSecondaryText ?? ''), cta_secondary_link: String(b.ctaSecondaryLink ?? ''), desktop_image: b.desktopImage || null, mobile_image: b.mobileImage || null, is_active: Boolean(b.isActive), sort_order: Number(b.sortOrder ?? i) };
      const { error } = await auth.client.from('banners').update(update).eq('id', String(b.id));
      if (error) return void res.status(400).json({ error: 'تعذر حفظ أحد البنرات.' });
    }
    res.json({ ok: true });
  });

  router.get('/admin/settings', admin('manage_settings'), async (_req, res) => {
    const { data, error } = await context(res).client.from('site_settings').select('value').eq('key', 'global').maybeSingle();
    if (error) return void res.status(503).json({ error: 'تعذر تحميل الإعدادات.' });
    const value = data?.value && typeof data.value === 'object' && !Array.isArray(data.value) ? data.value as Record<string, unknown> : {};
    res.json({ settings: { ...getDefaultSiteSettings(), ...value } });
  });
  router.patch('/admin/settings', admin('manage_settings'), async (req, res) => {
    const auth = context(res);
    const { data: existing } = await auth.client.from('site_settings').select('value').eq('key', 'global').maybeSingle();
    const prior = existing?.value && typeof existing.value === 'object' && !Array.isArray(existing.value) ? existing.value as Record<string, unknown> : {};
    const incoming = req.body && typeof req.body === 'object' ? req.body : {};
    const { error } = await auth.client.from('site_settings').upsert({ key: 'global', value: { ...prior, ...incoming } as never, is_public: true, updated_by: auth.user.id }, { onConflict: 'key' });
    if (error) return void res.status(400).json({ error: 'تعذر حفظ الإعدادات.' });
    res.json({ ok: true });
  });

  router.get('/admin/reviews', admin('manage_reviews'), async (_req, res) => {
    const { data, error } = await context(res).client.from('reviews').select('*,products(name)').order('created_at', { ascending: false }).range(0, 199);
    if (error) return void res.status(503).json({ error: 'تعذر تحميل التقييمات.' });
    res.json({ reviews: (data ?? []).map((x) => ({ ...mapReview(x, Array.isArray(x.products) ? x.products[0]?.name : x.products?.name), status: x.is_approved ? 'APPROVED' : 'PENDING' })) });
  });
  router.patch('/admin/reviews/:id', admin('manage_reviews'), async (req, res) => {
    const status = String(req.body?.status ?? '');
    if (!['APPROVED', 'REJECTED'].includes(status)) return void res.status(400).json({ error: 'حالة التقييم غير صالحة.' });
    if (status === 'REJECTED') {
      const { error } = await context(res).client.from('reviews').delete().eq('id', req.params.id);
      if (error) return void res.status(400).json({ error: 'تعذر إزالة التقييم.' });
      return void res.json({ ok: true });
    }
    const { error } = await context(res).client.from('reviews').update({ is_approved: true }).eq('id', req.params.id);
    if (error) return void res.status(400).json({ error: 'تعذر اعتماد التقييم.' });
    res.json({ ok: true });
  });

  router.get('/admin/discounts', admin('manage_discounts'), async (_req, res) => {
    const { data, error } = await context(res).client.from('discounts').select('*').order('created_at', { ascending: false }).range(0, 199);
    if (error) return void res.status(503).json({ error: 'تعذر تحميل أكواد الخصم.' });
    res.json({ discounts: (data ?? []).map((x) => ({ id: x.id, code: x.code, type: x.discount_type, value: Number(x.value), minOrderAmount: Number(x.min_order_amount), categoryId: x.category_id, productId: x.product_id, maxUses: x.max_uses, usedCount: x.used_count, expiresAt: x.expires_at, isActive: x.is_active })) });
  });
  router.post('/admin/discounts', admin('manage_discounts'), async (req, res) => {
    const b = req.body ?? {};
    const code = String(b.code ?? '').trim().toUpperCase();
    const type = String(b.type ?? '');
    const value = Number(b.value);
    const minimum = Number(b.minOrderAmount ?? 0);
    if (!/^[A-Z0-9_-]{3,40}$/.test(code) || !['FIXED', 'PERCENTAGE'].includes(type) || !Number.isFinite(value) || value <= 0 || (type === 'PERCENTAGE' && value > 100) || !Number.isFinite(minimum) || minimum < 0) return void res.status(400).json({ error: 'راجعي بيانات كود الخصم.' });
    const { data, error } = await context(res).client.from('discounts').insert({ code, discount_type: type, value, min_order_amount: minimum, is_active: true }).select('*').single();
    if (error) return void res.status(error.code === '23505' ? 409 : 400).json({ error: 'تعذر إنشاء كود الخصم.' });
    res.status(201).json({ discount: data });
  });
  router.patch('/admin/discounts/:id', admin('manage_discounts'), async (req, res) => {
    const { error } = await context(res).client.from('discounts').update({ is_active: Boolean(req.body?.isActive) }).eq('id', req.params.id);
    if (error) return void res.status(400).json({ error: 'تعذر تعديل كود الخصم.' });
    res.json({ ok: true });
  });

  router.get('/admin/audit-logs', admin('view_audit_logs'), async (_req, res) => {
    const { data, error } = await context(res).client.from('audit_logs').select('*').order('created_at', { ascending: false }).range(0, 199);
    if (error) return void res.status(503).json({ error: 'تعذر تحميل سجل التدقيق.' });
    res.json({ logs: (data ?? []).map((x) => ({ id: x.id, actorId: x.actor_id ?? '', actorName: '', actorRole: '', action: x.action, entityType: x.entity_type, entityId: x.entity_id ?? '', metadata: x.details, createdAt: x.created_at })) });
  });

  router.get('/admin/users', admin('manage_users'), async (_req, res) => {
    const client = context(res).client;
    const { data, error } = await client.from('user_roles').select('user_id,role,permissions,created_at').order('created_at', { ascending: false });
    if (error) return void res.status(503).json({ error: 'تعذر تحميل المدراء.' });
    const ids = [...new Set((data ?? []).map((x) => x.user_id))];
    const { data: profiles, error: profileError } = ids.length ? await client.from('profiles').select('id,full_name').in('id', ids) : { data: [], error: null };
    if (profileError) return void res.status(503).json({ error: 'تعذر تحميل بيانات المدراء.' });
    const names = new Map((profiles ?? []).map((x) => [x.id, x.full_name]));
    res.json({ users: (data ?? []).map((x) => ({ id: x.user_id, email: '', name: names.get(x.user_id) ?? '', role: x.role, customPermissions: x.permissions, isActive: true, createdAt: x.created_at, lastLoginAt: null })) });
  });
  router.post('/admin/users', admin('manage_users'), (_req, res) => res.status(501).json({ error: 'إنشاء حساب Auth إداري يحتاج مفتاح Supabase service role. أنشئي المستخدم عبر Supabase Auth ثم أضيفي دوره بصلاحيات مقيّدة.' }));
  router.patch('/admin/users/:id', admin('manage_users'), async (req, res) => {
    if (req.body?.isActive !== false) return void res.status(400).json({ error: 'تفعيل حساب يتطلب إعادة دعوة المستخدم من Supabase Auth.' });
    const { error } = await context(res).client.from('user_roles').delete().eq('user_id', req.params.id);
    if (error) return void res.status(400).json({ error: 'تعذر سحب صلاحيات هذا الحساب.' });
    res.json({ ok: true });
  });

  router.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    res.status(503).json({ error: 'تعذر إتمام العملية حاليًا.' });
  });
  return router;
}
