import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Minus, Plus, Trash2 } from 'lucide-react';
import { getCartItemKey, useMesk } from '../../context/MeskContext';
import { formatEgp, validateEgyptianPhone } from '../../shared/rules';
import { IznikDivider } from '../../components/IznikOrnament';

export const CartPage: React.FC = () => {
  const { cart, cartSubtotal, updateCartQty, removeFromCart, navigate } = useMesk();

  return (
    <div className="mx-auto max-w-6xl px-4 md:px-8 py-10 md:py-14">
      <h1 className="font-display text-2xl md:text-3xl font-semibold text-[#581526] mb-6">
        حقيبة التسوق
      </h1>

      {cart.length === 0 ? (
        <div className="bg-[#FFF9F1] border border-[#D9AD7C]/40 p-12 text-center space-y-4">
          <IznikDivider tone="gold" />
          <p className="font-display text-lg text-[#581526]">حقيبتكِ فارغة حاليًا</p>
          <p className="text-sm text-[#6C4B55]">اختاري ما يناسب ذوقكِ من تشكيلة مِسك.</p>
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="bg-[#581526] text-[#FFF9F1] px-6 py-2.5 text-sm font-medium"
          >
            استكشفي المتجر
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 space-y-3">
            {cart.map((item) => {
              const key = getCartItemKey(item);
              return (
                <div key={key} className="flex gap-4 bg-[#FFF9F1] border border-[#D9AD7C]/40 p-4">
                  <img
                    src={item.image}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className="h-24 w-20 object-cover border border-[#D9AD7C]/35 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <h2 className="font-display text-base font-medium text-[#2A0D16]">{item.name}</h2>
                    {(item.selectedColor || item.selectedSize) && (
                      <p className="text-xs text-[#6C4B55] mt-1">
                        {[item.selectedColor, item.selectedSize].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    <p className="text-sm font-semibold text-[#581526] mt-2 tabular-nums">
                      {formatEgp(item.unitPrice)} × {item.quantity} = {formatEgp(item.unitPrice * item.quantity)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end justify-between">
                    <button
                      type="button"
                      aria-label={`حذف ${item.name}`}
                      onClick={() => removeFromCart(key)}
                      className="p-1.5 text-[#B85C55] hover:bg-[#B85C55]/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <div className="inline-flex items-center border border-[#D9AD7C]/50">
                      <button
                        type="button"
                        aria-label={`تقليل كمية ${item.name}`}
                        onClick={() => updateCartQty(key, item.quantity - 1)}
                        className="p-2 hover:bg-[#F6EBDD]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="px-3 text-sm tabular-nums">{item.quantity}</span>
                      <button
                        type="button"
                        aria-label={`زيادة كمية ${item.name}`}
                        onClick={() => updateCartQty(key, item.quantity + 1)}
                        className="p-2 hover:bg-[#F6EBDD]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-4 bg-[#FFF9F1] border border-[#D9AD7C]/45 p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#581526]">ملخص الحقيبة</h2>
            <div className="flex justify-between text-sm">
              <span className="text-[#6C4B55]">المجموع الفرعي</span>
              <span className="font-semibold text-[#581526] tabular-nums">{formatEgp(cartSubtotal)}</span>
            </div>
            <p className="text-xs text-[#6C4B55]">يُحسب الشحن وتُطبَّق أكواد الخصم في الخطوة التالية.</p>
            <button
              type="button"
              onClick={() => navigate('/checkout')}
              className="w-full bg-[#581526] text-[#FFF9F1] py-3 text-sm font-medium hover:bg-[#3E1020] transition-colors"
            >
              الانتقال لإتمام الطلب
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const CheckoutPage: React.FC = () => {
  const { bootstrap, cart, cartSubtotal, clearCart, navigate, customerToken, customerUser, showToast } = useMesk();
  const zones = bootstrap?.shippingZones || [];

  const [customerName, setCustomerName] = useState(customerUser?.name || '');
  const [phone, setPhone] = useState(customerUser?.phone || '');
  const [altPhone, setAltPhone] = useState('');
  const [governorate, setGovernorate] = useState(zones[0]?.governorate || 'القاهرة');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [buildingNumber, setBuildingNumber] = useState('');
  const [floorApartment, setFloorApartment] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountAmount: number } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (zones.length > 0 && !zones.some((z) => z.governorate === governorate)) {
      setGovernorate(zones[0].governorate);
    }
  }, [zones, governorate]);

  const activeZone = zones.find((z) => z.governorate === governorate);
  const shippingFee = activeZone?.fee ?? 0;
  const discountAmount = appliedCoupon?.discountAmount ?? 0;
  const totalAmount = Math.max(0, cartSubtotal - discountAmount + shippingFee);

  const handleApplyCoupon = async () => {
    setCouponError(null);
    if (!couponInput.trim()) return;
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: couponInput.trim(),
          shippingFee,
          items: cart.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'كود الخصم غير صالح');
      setAppliedCoupon({ code: d.coupon.code, discountAmount: d.discountAmount });
      showToast(`تم تطبيق كود الخصم ${d.coupon.code}`);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(err instanceof Error ? err.message : 'كود غير صالح');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (cart.length === 0) {
      setFormError('حقيبة التسوق فارغة.');
      return;
    }
    if (!activeZone) {
      setFormError('التوصيل غير متاح حاليًا. يرجى المحاولة لاحقًا.');
      return;
    }
    const phoneCheck = validateEgyptianPhone(phone);
    if (!phoneCheck.valid) {
      setFormError(phoneCheck.error || 'رقم الهاتف غير صحيح.');
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (customerToken) headers.Authorization = `Bearer ${customerToken}`;

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          idempotencyKey,
          shippingZoneId: activeZone.id,
          email: customerUser?.email ?? '',
          customerName,
          phone,
          altPhone,
          governorate,
          city,
          address,
          buildingNumber,
          floorApartment,
          deliveryInstructions,
          customerNotes,
          couponCode: appliedCoupon?.code || null,
          items: cart.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            selectedColor: i.selectedColor,
            selectedSize: i.selectedSize,
          })),
        }),
      });

      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'تعذر تسجيل الطلب');

      sessionStorage.setItem(`mesk_order_key_${d.order.orderNumber}`, idempotencyKey);
      clearCart();
      setIdempotencyKey(crypto.randomUUID());
      navigate(`/order-success/${encodeURIComponent(d.order.orderNumber)}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر تسجيل الطلب');
    } finally {
      setSubmitting(false);
    }
  };

  if (cart.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl text-[#581526]">حقيبة التسوق فارغة</h1>
        <p className="text-sm text-[#6C4B55]">أضيفي قطعكِ المختارة أولًا ثم تابعي لإتمام الطلب.</p>
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="bg-[#581526] text-[#FFF9F1] px-6 py-2.5 text-sm font-medium"
        >
          تصفحي المنتجات
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 md:px-8 py-10 md:py-14">
      <h1 className="font-display text-2xl md:text-3xl font-semibold text-[#581526] mb-6">
        إتمام الطلب
      </h1>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Customer Shipping Form */}
        <div className="lg:col-span-7 bg-[#FFF9F1] border border-[#D9AD7C]/45 p-6 md:p-8 space-y-5">
          <h2 className="font-display text-lg font-semibold text-[#581526] border-b border-[#D9AD7C]/30 pb-3">
            بيانات التوصيل
          </h2>

          {formError && (
            <div role="alert" className="bg-[#B85C55]/15 border border-[#B85C55] text-[#3E1020] p-3 text-sm">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="chk-name" className="block text-xs font-medium text-[#581526] mb-1">
                الاسم الكامل *
              </label>
              <input
                id="chk-name"
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="مثال: مريم أحمد محمود"
                className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm focus:outline-none focus:border-[#581526]"
              />
            </div>

            <div>
              <label htmlFor="chk-phone" className="block text-xs font-medium text-[#581526] mb-1">
                رقم الموبايل (مصري 11 رقم) *
              </label>
              <input
                id="chk-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01012345678"
                className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm tabular-nums focus:outline-none focus:border-[#581526]"
              />
            </div>

            <div>
              <label htmlFor="chk-alt-phone" className="block text-xs font-medium text-[#581526] mb-1">
                رقم هاتف بديل (اختياري)
              </label>
              <input
                id="chk-alt-phone"
                type="tel"
                value={altPhone}
                onChange={(e) => setAltPhone(e.target.value)}
                placeholder="011..."
                className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm tabular-nums focus:outline-none focus:border-[#581526]"
              />
            </div>

            <div>
              <label htmlFor="chk-gov" className="block text-xs font-medium text-[#581526] mb-1">
                المحافظة *
              </label>
              <select
                id="chk-gov"
                required
                value={governorate}
                onChange={(e) => setGovernorate(e.target.value)}
                className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm focus:outline-none focus:border-[#581526]"
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.governorate}>
                    {z.governorate} ({formatEgp(z.fee)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="chk-city" className="block text-xs font-medium text-[#581526] mb-1">
                المدينة / الحي *
              </label>
              <input
                id="chk-city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="مثال: مدينة نصر / الدقي"
                className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm focus:outline-none focus:border-[#581526]"
              />
            </div>

            <div>
              <label htmlFor="chk-bld" className="block text-xs font-medium text-[#581526] mb-1">
                رقم العقار *
              </label>
              <input
                id="chk-bld"
                type="text"
                required
                value={buildingNumber}
                onChange={(e) => setBuildingNumber(e.target.value)}
                placeholder="مثال: عمارة 14"
                className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm focus:outline-none focus:border-[#581526]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="chk-addr" className="block text-xs font-medium text-[#581526] mb-1">
              العنوان التفصيلي *
            </label>
            <input
              id="chk-addr"
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="اسم الشارع وأقرب علامة مميزة"
              className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm focus:outline-none focus:border-[#581526]"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="chk-floor" className="block text-xs font-medium text-[#581526] mb-1">
                الدور / الشقة (اختياري)
              </label>
              <input
                id="chk-floor"
                type="text"
                value={floorApartment}
                onChange={(e) => setFloorApartment(e.target.value)}
                placeholder="الدور الثالث - شقة 6"
                className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm focus:outline-none focus:border-[#581526]"
              />
            </div>
            <div>
              <label htmlFor="chk-deliv-notes" className="block text-xs font-medium text-[#581526] mb-1">
                تعليمات التوصيل (اختياري)
              </label>
              <input
                id="chk-deliv-notes"
                type="text"
                value={deliveryInstructions}
                onChange={(e) => setDeliveryInstructions(e.target.value)}
                placeholder="الاتصال قبل الوصول بنصف ساعة"
                className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm focus:outline-none focus:border-[#581526]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="chk-notes" className="block text-xs font-medium text-[#581526] mb-1">
              ملاحظات على الطلب أو التطريز (اختياري)
            </label>
            <textarea
              id="chk-notes"
              rows={2}
              value={customerNotes}
              onChange={(e) => setCustomerNotes(e.target.value)}
              placeholder="مثال: كتابة الأسماء والتاريخ على منديل كتب الكتاب..."
              className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm focus:outline-none focus:border-[#581526]"
            />
          </div>
        </div>

        {/* Order Summary & Messenger Checkout Confirmation */}
        <div className="lg:col-span-5 bg-[#FFF9F1] border border-[#D9AD7C]/45 p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-[#581526] border-b border-[#D9AD7C]/30 pb-3">
            ملخص الطلب
          </h2>

          <div className="space-y-3 max-h-60 overflow-y-auto">
            {cart.map((it) => (
              <div key={getCartItemKey(it)} className="flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-[#2A0D16] truncate">{it.name}</p>
                  <p className="text-xs text-[#6C4B55]">
                    الكمية: {it.quantity}
                    {it.selectedColor ? ` · ${it.selectedColor}` : ''}
                    {it.selectedSize ? ` · ${it.selectedSize}` : ''}
                  </p>
                </div>
                <span className="font-semibold text-[#581526] tabular-nums shrink-0">
                  {formatEgp(it.unitPrice * it.quantity)}
                </span>
              </div>
            ))}
          </div>

          {/* Coupon Code */}
          <div className="pt-3 border-t border-[#D9AD7C]/30 space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                aria-label="كود الخصم"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder="هل لديكِ كود خصم؟"
                className="flex-1 border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="border border-[#581526] text-[#581526] px-4 py-2 text-xs font-medium hover:bg-[#581526] hover:text-[#FFF9F1] whitespace-nowrap shrink-0"
              >
                تطبيق
              </button>
            </div>
            {couponError && <p className="text-xs text-[#B85C55]">{couponError}</p>}
            {appliedCoupon && (
              <p className="text-xs text-[#244D52]">
                تم تطبيق الكود {appliedCoupon.code} (خصم {formatEgp(appliedCoupon.discountAmount)})
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-[#D9AD7C]/30 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-[#6C4B55]">المجموع الفرعي</span>
              <span className="tabular-nums">{formatEgp(cartSubtotal)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-[#244D52]">
                <span>الخصم</span>
                <span className="tabular-nums">-{formatEgp(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#6C4B55]">تكلفة الشحن ({governorate})</span>
              <span className="tabular-nums">{formatEgp(shippingFee)}</span>
            </div>
            <div className="pt-2 border-t border-[#D9AD7C]/40 flex justify-between font-display text-lg font-semibold text-[#581526]">
              <span>الإجمالي النهائي</span>
              <span className="tabular-nums">{formatEgp(totalAmount)}</span>
            </div>
          </div>

          <div className="bg-[#F6EBDD]/75 border border-[#D9AD7C]/40 p-3 text-xs text-[#2A0D16] space-y-1">
            <p className="font-semibold text-[#581526]">التقدير الزمني للتوصيل</p>
            <p>{activeZone?.estimateText || 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.'}</p>
            <p className="text-[#6C4B55] pt-1">
              بعد الضغط على «تأكيد الطلب» سيتم تسجيل طلبكِ وتوجيهكِ لاستكمال ترتيب الدفع عبر ماسنجر الرسمي لمِسك.
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-[#581526] text-[#FFF9F1] py-3.5 text-base font-semibold hover:bg-[#3E1020] transition-colors disabled:opacity-60"
          >
            {submitting ? 'جاري تسجيل الطلب...' : 'تأكيد الطلب'}
          </button>
        </div>
      </form>
    </div>
  );
};

export const OrderSuccessPage: React.FC<{ orderNumber: string }> = ({ orderNumber }) => {
  const { navigate, showToast } = useMesk();
  const [data, setData] = useState<{
    orderSummary: {
      orderNumber: string;
      customerFirstName: string;
      totalAmount: number;
      shippingFee: number;
      expectedDeliveryText: string;
      items: { productName: string; quantity: number; lineTotal: number }[];
    };
    messenger: { configured: boolean; url: string | null; message: string };
  } | null>(null);
  const [copiedOrder, setCopiedOrder] = useState(false);

  useEffect(() => {
    const orderKey = sessionStorage.getItem(`mesk_order_key_${orderNumber}`);
    fetch(`/api/orders/success/${encodeURIComponent(orderNumber)}`, { headers: orderKey ? { 'X-Mesk-Order-Key': orderKey } : {} })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .catch(() => {});
  }, [orderNumber]);

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedOrder(true);
      showToast(`تم نسخ ${label}.`);
      setTimeout(() => setCopiedOrder(false), 2000);
    });
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 md:py-16">
      <div className="bg-[#FFF9F1] border border-[#D9AD7C]/50 p-6 md:p-10 text-center space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center bg-[#244D52] text-[#FFF9F1]">
          <Check className="h-7 w-7" />
        </div>

        <h1 className="font-display text-2xl md:text-3xl font-semibold text-[#581526]">
          تم تأكيد طلبك بنجاح، برجاء إتمام الدفع عبر ماسنجر.
        </h1>

        <div className="inline-flex items-center gap-3 bg-[#F6EBDD] border border-[#D9AD7C]/60 px-4 py-2.5">
          <span className="text-sm text-[#6C4B55]">رقم طلبك:</span>
          <span data-testid="created-order-number" className="font-display text-lg font-semibold text-[#581526] tabular-nums">
            {orderNumber}
          </span>
          <button
            type="button"
            aria-label="نسخ رقم الطلب"
            onClick={() => copyText(orderNumber, 'رقم الطلب')}
            className="p-1 text-[#581526] hover:bg-[#D9AD7C]/30"
          >
            <Copy className="h-4 w-4" />
          </button>
        </div>

        <p className="text-base text-[#2A0D16] font-medium">
          برجاء إتمام الدفع عبر ماسنجر.
        </p>

        {data && (
          <div className="text-right bg-[#F6EBDD]/50 border border-[#D9AD7C]/40 p-4 space-y-2 text-sm">
            {data.orderSummary.items.map((it, i) => (
              <div key={i} className="flex justify-between">
                <span>{it.productName} × {it.quantity}</span>
                <span className="tabular-nums">{formatEgp(it.lineTotal)}</span>
              </div>
            ))}
            <div className="flex justify-between text-[#6C4B55] pt-1 border-t border-[#D9AD7C]/25">
              <span>الشحن</span>
              <span className="tabular-nums">{formatEgp(data.orderSummary.shippingFee)}</span>
            </div>
            <div className="flex justify-between font-semibold text-[#581526] text-base">
              <span>الإجمالي</span>
              <span className="tabular-nums">{formatEgp(data.orderSummary.totalAmount)}</span>
            </div>
            <p className="text-xs text-[#6C4B55] pt-1">{data.orderSummary.expectedDeliveryText}</p>
          </div>
        )}

        {/* Messenger Action */}
        <div className="space-y-3 pt-2">
          {data?.messenger.configured && data.messenger.url ? (
            <a
              href={data.messenger.url}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 bg-[#234A78] text-[#FFF9F1] py-3.5 px-6 text-base font-semibold hover:bg-[#244D52] transition-colors"
            >
              <span>استكمال الطلب عبر Messenger</span>
              <ExternalLink className="h-4 w-4" />
            </a>
          ) : (
            <div className="bg-[#F6EBDD] border border-[#D9AD7C]/60 p-4 text-right space-y-2 text-xs md:text-sm">
              <p className="font-semibold text-[#581526]">
                استكمال الطلب عبر Messenger
              </p>
              <p className="text-[#6C4B55]">
                انسخي رسالة الطلب الجاهزة أدناه وأرسليها إلى صفحة مِسك الرسمية على ماسنجر لإتمام إجراءات الدفع (رقم طلبكِ محفوظ ولن يتكرر):
              </p>
              <pre className="whitespace-pre-wrap font-sans bg-[#FFF9F1] border border-[#D9AD7C]/40 p-3 text-xs text-[#2A0D16]">
                {data?.messenger.message || `مرحبًا مِسك، أود استكمال طلب رقم ${orderNumber}.`}
              </pre>
              <button
                type="button"
                onClick={() => copyText(data?.messenger.message || orderNumber, 'رسالة الطلب')}
                className="inline-flex items-center gap-1.5 bg-[#234A78] text-[#FFF9F1] px-4 py-2 text-xs font-medium"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copiedOrder ? 'تم النسخ' : 'نسخ رسالة الطلب'}</span>
              </button>
            </div>
          )}

          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate(`/track-order?order=${encodeURIComponent(orderNumber)}`)}
              className="border border-[#581526] text-[#581526] px-5 py-2.5 text-sm font-medium hover:bg-[#581526] hover:text-[#FFF9F1] transition-colors"
            >
              متابعة حالة طلبكِ
            </button>
            <button
              type="button"
              onClick={() => navigate('/shop')}
              className="text-sm text-[#6C4B55] hover:text-[#581526] px-4 py-2.5"
            >
              العودة للتسوق
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
