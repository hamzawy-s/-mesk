import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Copy, ExternalLink, Search } from 'lucide-react';
import { useMesk } from '../../context/MeskContext';
import type { Order } from '../../shared/types';
import { formatEgp, ORDER_STATUS_META, PAYMENT_STATUS_LABELS } from '../../shared/rules';
import { MeskArch } from '../../components/MeskArch';
import { MeskLogo } from '../../components/MeskLogo';
import { ProductCard } from '../../components/ProductCard';
import { IznikDivider } from '../../components/IznikOrnament';

export const TrackOrderPage: React.FC<{ initialOrder?: string }> = ({ initialOrder = '' }) => {
  const { liveTick, showToast } = useMesk();
  const [orderNumber, setOrderNumber] = useState(initialOrder);
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracked, setTracked] = useState<{
    order: Order;
    messenger: { configured: boolean; url: string | null; message: string };
  } | null>(null);

  const performTrack = useCallback(async (ord: string, ph: string) => {
    if (!ord.trim() || !ph.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: ord.trim(), phone: ph.trim() }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'تعذر العثور على الطلب');
      setTracked(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر البحث');
      setTracked(null);
    } finally {
      setLoading(false);
    }
  }, []);

  // Real-time refresh when SSE signals an order update or payment confirmation
  useEffect(() => {
    if (tracked && orderNumber && phone) {
      performTrack(orderNumber, phone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveTick]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performTrack(orderNumber, phone);
  };

  const order = tracked?.order;
  const statusMeta = order ? ORDER_STATUS_META[order.status] : null;
  const isPaid = order?.paymentStatus === 'PAID';

  return (
    <div className="mx-auto max-w-4xl px-4 md:px-8 py-10 md:py-14 space-y-8">
      <div className="text-center space-y-2">
        <h1 className="font-display text-2xl md:text-3xl font-semibold text-[#581526]">متابعة طلبك</h1>
        <p className="text-sm text-[#6C4B55]">
          أدخلي رقم الطلب ورقم الهاتف المسجل عند الشراء للتحقق وعرض تفاصيل الطلب لحظة بلحظة
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-[#FFF9F1] border border-[#D9AD7C]/45 p-5 md:p-6 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-5">
          <label htmlFor="track-order-no" className="block text-xs font-medium text-[#581526] mb-1">
            رقم الطلب
          </label>
          <input
            id="track-order-no"
            type="text"
            required
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder="MESK-2026-000001"
            className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm tabular-nums"
          />
        </div>
        <div className="md:col-span-5">
          <label htmlFor="track-phone" className="block text-xs font-medium text-[#581526] mb-1">
            رقم الهاتف المستخدم في الطلب
          </label>
          <input
            id="track-phone"
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="01012345678"
            className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm tabular-nums"
          />
        </div>
        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-1.5 bg-[#581526] text-[#FFF9F1] py-2.5 px-4 text-sm font-medium hover:bg-[#3E1020]"
          >
            <Search className="h-4 w-4" />
            <span>متابعة</span>
          </button>
        </div>
      </form>

      {error && (
        <div role="alert" className="bg-[#B85C55]/15 border border-[#B85C55] text-[#3E1020] p-4 text-sm text-center">
          {error}
        </div>
      )}

      {order && statusMeta && (
        <div className="bg-[#FFF9F1] border border-[#D9AD7C]/50 p-6 md:p-8 space-y-6">
          {/* Payment & Confirmation Status Banner */}
          <div
            className={`p-4 border flex items-start gap-3 ${
              isPaid
                ? 'bg-[#244D52]/10 border-[#397F83] text-[#244D52]'
                : 'bg-[#D9AD7C]/15 border-[#B68B56] text-[#581526]'
            }`}
          >
            {isPaid ? <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" /> : <Clock className="h-5 w-5 shrink-0 mt-0.5" />}
            <div className="space-y-1 text-sm">
              {isPaid ? (
                <>
                  <p className="font-display font-semibold text-base">تم تأكيد الدفع بنجاح</p>
                  <p>طلبك الآن قيد التجهيز.</p>
                  {order.payment?.confirmedAt && (
                    <p className="text-xs opacity-85">
                      تاريخ تأكيد الدفع: {new Date(order.payment.confirmedAt).toLocaleString('ar-EG')}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p className="font-display font-semibold text-base">تم تأكيد طلبك</p>
                  <p>طلبك في انتظار إتمام الدفع.</p>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 border-b border-[#D9AD7C]/30 pb-5 text-sm">
            <div>
              <p className="text-xs text-[#6C4B55]">رقم الطلب</p>
              <p className="font-semibold text-[#581526] tabular-nums">{order.orderNumber}</p>
            </div>
            <div>
              <p className="text-xs text-[#6C4B55]">تاريخ الطلب</p>
              <p className="font-medium tabular-nums">{new Date(order.createdAt).toLocaleDateString('ar-EG')}</p>
            </div>
            <div>
              <p className="text-xs text-[#6C4B55]">حالة الدفع</p>
              <p className="font-semibold text-[#234A78]">{PAYMENT_STATUS_LABELS[order.paymentStatus]}</p>
            </div>
            <div>
              <p className="text-xs text-[#6C4B55]">حالة الطلب الحالية</p>
              <p className="font-semibold text-[#581526]">{statusMeta.labelAr}</p>
            </div>
          </div>

          {/* Items Snapshot */}
          <div className="space-y-3">
            <h2 className="font-display text-base font-semibold text-[#581526]">المنتجات المطلوبة</h2>
            {order.items.map((it) => (
              <div key={it.id} className="flex items-center justify-between gap-3 bg-[#F6EBDD]/40 p-3 border border-[#D9AD7C]/30 text-sm">
                <div className="flex items-center gap-3">
                  <img src={it.productImage} alt={it.productName} referrerPolicy="no-referrer" className="h-14 w-12 object-cover" />
                  <div>
                    <p className="font-medium text-[#2A0D16]">{it.productName}</p>
                    <p className="text-xs text-[#6C4B55]">
                      الكمية: {it.quantity}
                      {it.selectedColor ? ` · ${it.selectedColor}` : ''}
                      {it.selectedSize ? ` · ${it.selectedSize}` : ''}
                    </p>
                  </div>
                </div>
                <span className="font-semibold text-[#581526] tabular-nums">{formatEgp(it.lineTotal)}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#D9AD7C]/30 text-sm">
            <div className="space-y-1">
              <p className="text-xs text-[#6C4B55]">التوصيل المتوقع</p>
              <p className="font-medium text-[#2A0D16]">{order.expectedDeliveryText}</p>
            </div>
            <div className="space-y-1 text-left">
              <p className="text-xs text-[#6C4B55]">
                الشحن: <span className="tabular-nums">{formatEgp(order.shippingFee)}</span>
              </p>
              <p className="font-display text-lg font-semibold text-[#581526] tabular-nums">
                الإجمالي: {formatEgp(order.totalAmount)}
              </p>
            </div>
          </div>

          {/* Status History Timeline */}
          <div className="pt-4 border-t border-[#D9AD7C]/30 space-y-3">
            <h2 className="font-display text-base font-semibold text-[#581526]">سجل تحديثات الطلب</h2>
            <div className="space-y-2.5">
              {order.statusHistory.map((h) => (
                <div key={h.id} className="flex items-start justify-between gap-4 text-xs md:text-sm bg-[#F6EBDD]/35 p-3 border border-[#D9AD7C]/25">
                  <div>
                    <p className="font-semibold text-[#581526]">{h.statusLabelAr}</p>
                    {h.note && <p className="text-[#6C4B55] mt-0.5">{h.note}</p>}
                  </div>
                  <span className="text-xs text-[#6C4B55] whitespace-nowrap tabular-nums">
                    {new Date(h.createdAt).toLocaleString('ar-EG')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Messenger Follow-up */}
          {!isPaid && tracked.messenger && (
            <div className="pt-2 flex flex-wrap gap-3">
              {tracked.messenger.configured && tracked.messenger.url ? (
                <a
                  href={tracked.messenger.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 bg-[#234A78] text-[#FFF9F1] px-5 py-2.5 text-sm font-medium"
                >
                  <span>التواصل عبر Messenger</span>
                  <ExternalLink className="h-4 w-4" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(tracked.messenger.message);
                    showToast('تم نسخ تفاصيل الطلب للتواصل عبر ماسنجر.');
                  }}
                  className="inline-flex items-center gap-2 bg-[#234A78] text-[#FFF9F1] px-5 py-2.5 text-sm font-medium"
                >
                  <Copy className="h-4 w-4" />
                  <span>نسخ رسالة المتابعة عبر ماسنجر</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const CustomerAccountPage: React.FC<{ initialTab?: 'profile' | 'orders' | 'wishlist' }> = ({
  initialTab = 'profile',
}) => {
  const { customerToken, customerUser, setCustomerSession, bootstrap, wishlistIds, showToast, navigate } = useMesk();
  const [mode, setMode] = useState<'login' | 'register' | 'reset' | 'recovery'>(() => new URLSearchParams(window.location.search).get('recovery') === '1' ? 'recovery' : 'login');
  const [tab, setTab] = useState<'profile' | 'orders' | 'wishlist'>(initialTab);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [accountData, setAccountData] = useState<{
    orders: Order[];
    notifications: { id: string; order_number: string; title: string; message: string; created_at: string }[];
  } | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!customerToken) return;
    fetch('/api/customer/me', {
      headers: { Authorization: `Bearer ${customerToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setAccountData({ orders: d.orders || [], notifications: d.notifications || [] });
      })
      .catch(() => {});
  }, [customerToken]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setBusy(true);
    try {
      const endpoint =
        mode === 'register'
          ? '/api/customer/auth/register'
          : mode === 'reset'
            ? '/api/customer/auth/reset-password'
            : '/api/customer/auth/login';

      const payload =
        mode === 'register'
          ? { name, phone, email, password }
          : mode === 'reset'
            ? { email }
            : { email, password };

      let d: any;
      if (mode === 'recovery') {
        const { error } = await (await import('../../lib/supabase')).getBrowserSupabaseClient().auth.updateUser({ password });
        if (error) throw new Error('تعذر تحديث كلمة المرور. افتحي رابط الاستعادة مرة أخرى.');
        d = { message: 'تم تحديث كلمة المرور.' };
      } else if (mode === 'login') {
        const { data, error } = await (await import('../../lib/supabase')).getBrowserSupabaseClient().auth.signInWithPassword({ email, password });
        if (error || !data.session || !data.user) throw new Error('بيانات الدخول غير صحيحة.');
        const profileRes = await fetch('/api/customer/me', { headers: { Authorization: `Bearer ${data.session.access_token}` } });
        const profileData = await profileRes.json();
        if (!profileRes.ok) throw new Error(profileData.error || 'تعذر تحميل الحساب.');
        d = { token: data.session.access_token, customer: profileData.customer };
      } else if (mode === 'register') {
        const { data, error } = await (await import('../../lib/supabase')).getBrowserSupabaseClient().auth.signUp({ email, password, options: { data: { full_name: name, phone } } });
        if (error) throw new Error('تعذر إنشاء الحساب. تحققي من البيانات أو استخدمي تسجيل الدخول.');
        d = { token: data.session?.access_token ?? null, customer: data.user ? { id: data.user.id, name, phone, email } : null, requiresEmailConfirmation: !data.session, message: 'أرسلنا رابط التحقق إلى بريدك الإلكتروني.' };
      } else {
        const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        d = await res.json();
        if (!res.ok) throw new Error(d.error || 'تعذر إتمام العملية');
      }

      if (mode === 'reset' || mode === 'recovery') {
        showToast(d.message || 'إذا كان البريد مسجلًا، سيصلك رابط استعادة كلمة المرور.');
        if (mode === 'recovery') {
          const url = new URL(window.location.href);
          url.searchParams.delete('recovery');
          window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        }
        setMode('login');
      } else if (mode === 'register' && d.requiresEmailConfirmation) {
        setAuthError(d.message || 'تحققي من بريدك الإلكتروني لتفعيل الحساب.');
      } else {
        setCustomerSession(d.token, d.customer);
        showToast(`مرحبًا بكِ في مِسك، ${d.customer.name}`);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'حدث خطأ');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    if (customerToken) {
      await fetch('/api/customer/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${customerToken}` },
      }).catch(() => {});
    }
    setCustomerSession(null, null);
    setAccountData(null);
  };

  if (!customerUser || !customerToken) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 md:py-16">
        <div className="bg-[#FFF9F1] border border-[#D9AD7C]/45 p-6 md:p-8 space-y-5">
          <h1 className="font-display text-2xl font-semibold text-[#581526] text-center">
            {mode === 'register' ? 'إنشاء حساب عميلة' : mode === 'recovery' || mode === 'reset' ? 'استعادة كلمة المرور' : 'تسجيل الدخول'}
          </h1>

          <div className="flex border-b border-[#D9AD7C]/35 text-xs md:text-sm">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`flex-1 pb-2 font-medium ${mode === 'login' ? 'border-b-2 border-[#581526] text-[#581526]' : 'text-[#6C4B55]'}`}
            >
              دخول
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`flex-1 pb-2 font-medium ${mode === 'register' ? 'border-b-2 border-[#581526] text-[#581526]' : 'text-[#6C4B55]'}`}
            >
              حساب جديد
            </button>
          </div>

          {authError && (
            <div role="alert" className="bg-[#B85C55]/15 border border-[#B85C55] p-3 text-xs text-[#3E1020]">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuth} className="space-y-3">
            {mode === 'register' && (
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="الاسم الكامل"
                className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm"
              />
            )}
            {(mode === 'register' || mode === 'reset' || mode === 'login') && (
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="البريد الإلكتروني"
                className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm"
              />
            )}
            {mode === 'register' && <input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="رقم الموبايل المصري (01...)" className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm tabular-nums" />}
            <input
              type="password"
              required={mode === 'login' || mode === 'register' || mode === 'recovery'}
              hidden={mode === 'reset'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="كلمة المرور"
              className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full bg-[#581526] text-[#FFF9F1] py-2.5 text-sm font-medium hover:bg-[#3E1020]"
            >
              {busy ? 'يرجى الانتظار...' : mode === 'register' ? 'إنشاء الحساب' : mode === 'reset' ? 'إرسال رابط الاستعادة' : mode === 'recovery' ? 'تحديث كلمة المرور' : 'دخول'}
            </button>
          </form>

          <div className="text-center text-xs text-[#6C4B55]">
            <button type="button" onClick={() => setMode(mode === 'reset' ? 'login' : 'reset')} className="hover:text-[#581526] underline">
              {mode === 'reset' ? 'العودة لتسجيل الدخول' : mode === 'recovery' ? 'يمكنكِ تسجيل الدخول بعد تحديث كلمة المرور' : 'نسيتِ كلمة المرور؟'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const allProds = [
    ...(bootstrap?.featuredProducts || []),
    ...(bootstrap?.newArrivals || []),
    ...(bootstrap?.specialOffers || []),
  ];
  const wishlistProds = wishlistIds
    .map((id) => allProds.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  return (
    <div className="mx-auto max-w-6xl px-4 md:px-8 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FFF9F1] border border-[#D9AD7C]/45 p-5">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#581526]">مرحبًا {customerUser.name}</h1>
          <p className="text-xs text-[#6C4B55] tabular-nums">{customerUser.phone}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="border border-[#B85C55] text-[#B85C55] px-4 py-2 text-xs font-medium hover:bg-[#B85C55] hover:text-[#FFF9F1]"
        >
          تسجيل الخروج
        </button>
      </div>

      <div className="flex gap-2 border-b border-[#D9AD7C]/35">
        {[
          { id: 'profile', label: 'الإشعارات والبيانات' },
          { id: 'orders', label: 'طلباتي' },
          { id: 'wishlist', label: `المفضلة (${wishlistProds.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as 'profile' | 'orders' | 'wishlist')}
            className={`px-4 py-2.5 text-sm font-medium ${
              tab === t.id ? 'border-b-2 border-[#581526] text-[#581526]' : 'text-[#6C4B55]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <div className="space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#581526]">تحديثات الطلبات</h2>
          {accountData?.notifications && accountData.notifications.length > 0 ? (
            <div className="space-y-2">
              {accountData.notifications.map((n) => (
                <div key={n.id} className="bg-[#FFF9F1] border border-[#D9AD7C]/40 p-4 flex justify-between gap-4 text-sm">
                  <div>
                    <p className="font-semibold text-[#581526]">{n.title}</p>
                    <p className="text-[#6C4B55]">{n.message}</p>
                  </div>
                  <span className="text-xs text-[#6C4B55] tabular-nums">{new Date(n.created_at).toLocaleDateString('ar-EG')}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#6C4B55] bg-[#FFF9F1] border border-[#D9AD7C]/40 p-6">لا توجد إشعارات جديدة حاليًا.</p>
          )}
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-3">
          {accountData?.orders && accountData.orders.length > 0 ? (
            accountData.orders.map((o) => (
              <div key={o.id} className="bg-[#FFF9F1] border border-[#D9AD7C]/40 p-5 flex flex-wrap items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-display font-semibold text-[#581526] tabular-nums">{o.orderNumber}</p>
                  <p className="text-xs text-[#6C4B55]">
                    {ORDER_STATUS_META[o.status].labelAr} · {PAYMENT_STATUS_LABELS[o.paymentStatus]}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="font-semibold tabular-nums">{formatEgp(o.totalAmount)}</span>
                  <button
                    type="button"
                    onClick={() => navigate(`/track-order?order=${encodeURIComponent(o.orderNumber)}`)}
                    className="border border-[#581526] text-[#581526] px-3 py-1.5 text-xs font-medium"
                  >
                    التفاصيل
                  </button>
                </div>
              </div>
            ))
          ) : (
            <p className="text-sm text-[#6C4B55] bg-[#FFF9F1] border border-[#D9AD7C]/40 p-6">لم تقومي بأي طلبات بعد.</p>
          )}
        </div>
      )}

      {tab === 'wishlist' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {wishlistProds.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
};

export const EditorialInfoPage: React.FC<{
  kind: 'story' | 'contact' | 'shipping' | 'privacy' | 'terms';
}> = ({ kind }) => {
  const { bootstrap, navigate } = useMesk();
  const s = bootstrap?.settings;

  if (!s) return null;

  if (kind === 'story') {
    return (
      <div className="mx-auto max-w-5xl px-4 md:px-8 py-12 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center bg-[#FFF9F1] border border-[#D9AD7C]/45 p-6 md:p-10">
          <div className="md:col-span-5">
            <MeskArch variant="ogee" src={s.storyImage} alt={s.storyTitle} aspectRatio="3/4" />
          </div>
          <div className="md:col-span-7 space-y-5">
            <MeskLogo
              src={s.logoUrl}
              variant="full"
              tone="dark"
              size="md"
              className="border border-[#D9AD7C]/50 shadow-sm"
            />
            <h1 className="font-display text-3xl font-semibold text-[#581526]">{s.storyTitle}</h1>
            <IznikDivider tone="blue" />
            <p className="text-base leading-relaxed text-[#2A0D16] whitespace-pre-line">{s.storyBody}</p>
            <button
              type="button"
              onClick={() => navigate('/shop')}
              className="bg-[#581526] text-[#FFF9F1] px-6 py-2.5 text-sm font-medium"
            >
              تصفحي مجموعات مِسك
            </button>
          </div>
        </div>
      </div>
    );
  }

  const map = {
    contact: { title: 'تواصل معنا والأسئلة الشائعة', body: 'يسعدنا تواصلكِ معنا لاستفسارات الطلبات والمقاسات والتطريز اليدوي.' },
    shipping: { title: 'سياسة الشحن والتوصيل', body: s.shippingPolicyText },
    privacy: { title: 'سياسة الخصوصية', body: s.privacyPolicyText },
    terms: { title: 'الشروط والأحكام', body: s.termsText },
  }[kind];

  return (
    <div className="mx-auto max-w-4xl px-4 md:px-8 py-12 space-y-8">
      <div className="bg-[#FFF9F1] border border-[#D9AD7C]/45 p-6 md:p-10 space-y-4">
        <h1 className="font-display text-2xl md:text-3xl font-semibold text-[#581526]">{map.title}</h1>
        <IznikDivider tone="blue" />
        <p className="text-sm md:text-base leading-relaxed text-[#2A0D16] whitespace-pre-line">{map.body}</p>

        {kind === 'contact' && (
          <div className="pt-6 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              {[
                { label: 'Messenger الرسمي', url: s.messengerUrl },
                { label: 'Instagram', url: s.instagramUrl },
                { label: 'Facebook', url: s.facebookUrl },
                { label: 'TikTok', url: s.tiktokUrl },
              ].map((ch) => (
                <div key={ch.label} className="bg-[#F6EBDD]/60 border border-[#D9AD7C]/40 p-4 flex items-center justify-between">
                  <span className="font-medium text-[#581526]">{ch.label}</span>
                  {ch.url ? (
                    <a href={ch.url} target="_blank" rel="noopener noreferrer" className="text-[#234A78] hover:underline">
                      فتح الرابط
                    </a>
                  ) : (
                    <span className="text-xs text-[#6C4B55]">يُضبط من إعدادات المتجر</span>
                  )}
                </div>
              ))}
            </div>

            {s.faqItems?.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-[#D9AD7C]/30">
                <h2 className="font-display text-lg font-semibold text-[#581526]">الأسئلة الشائعة</h2>
                {s.faqItems.map((faq, idx) => (
                  <div key={idx} className="bg-[#F6EBDD]/40 border border-[#D9AD7C]/30 p-4 space-y-1">
                    <h3 className="font-display text-sm font-semibold text-[#581526]">{faq.q}</h3>
                    <p className="text-sm text-[#2A0D16]">{faq.a}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
