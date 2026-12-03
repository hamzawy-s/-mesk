import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Eye } from 'lucide-react';
import { useMesk } from '../../context/MeskContext';
import type { Order, OrderStatus, PaymentRecord } from '../../shared/types';
import { formatEgp, hasAdminPermission, ORDER_STATUS_META, PAYMENT_STATUS_LABELS } from '../../shared/rules';

export const AdminOrdersPage: React.FC = () => {
  const { adminToken, navigate, liveTick } = useMesk();
  const [orders, setOrders] = useState<Order[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (paymentFilter) params.set('paymentStatus', paymentFilter);
    if (q.trim()) params.set('q', q.trim());

    try {
      const res = await fetch(`/api/admin/orders?${params.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const d = await res.json();
      setOrders(d.orders || []);
    } finally {
      setLoading(false);
    }
  }, [adminToken, statusFilter, paymentFilter, q]);

  useEffect(() => { load(); }, [load, liveTick]);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold text-[#581526]">إدارة الطلبات ({orders.length})</h1>

      <div className="bg-white border border-[#D9AD7C]/40 p-4 flex flex-wrap gap-3">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="بحث برقم الطلب أو اسم العميلة أو الهاتف..."
          className="flex-1 min-w-[220px] border border-[#D9AD7C]/60 px-3 py-2 text-sm"
        />
        <select
          aria-label="تصفية بحالة الطلب"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="border border-[#D9AD7C]/60 px-3 py-2 text-sm"
        >
          <option value="">كل الحالات</option>
          {Object.values(ORDER_STATUS_META).map((s) => (
            <option key={s.code} value={s.code}>{s.labelAr}</option>
          ))}
        </select>
        <select
          aria-label="تصفية بحالة الدفع"
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value)}
          className="border border-[#D9AD7C]/60 px-3 py-2 text-sm"
        >
          <option value="">كل حالات الدفع</option>
          <option value="UNPAID">بانتظار الدفع</option>
          <option value="UNDER_REVIEW">جاري مراجعة الدفع</option>
          <option value="PAID">تم تأكيد الدفع</option>
          <option value="REFUNDED">تم رد المبلغ</option>
        </select>
      </div>

      <div className="bg-white border border-[#D9AD7C]/40 overflow-x-auto">
        <table className="w-full text-right text-sm">
          <thead className="bg-[#F6EBDD] text-[#581526] text-xs">
            <tr>
              <th className="p-3">رقم الطلب</th>
              <th className="p-3">العميلة</th>
              <th className="p-3">الهاتف</th>
              <th className="p-3">المحافظة</th>
              <th className="p-3">القطع</th>
              <th className="p-3">الإجمالي</th>
              <th className="p-3">حالة الدفع</th>
              <th className="p-3">حالة الطلب</th>
              <th className="p-3">عرض</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D9AD7C]/25">
            {loading ? (
              <tr><td colSpan={9} className="p-6 text-center text-[#6C4B55]">جاري التحميل...</td></tr>
            ) : orders.length === 0 ? (
              <tr><td colSpan={9} className="p-6 text-center text-[#6C4B55]">لا توجد طلبات مطابقة.</td></tr>
            ) : orders.map((o) => (
              <tr key={o.id} className="hover:bg-[#FFF9F1]">
                <td className="p-3 font-semibold text-[#581526] tabular-nums">{o.orderNumber}</td>
                <td className="p-3">{o.customerName}</td>
                <td className="p-3 text-xs tabular-nums">{o.phone}</td>
                <td className="p-3 text-xs">{o.governorate}</td>
                <td className="p-3 tabular-nums">{o.items.reduce((s, i) => s + i.quantity, 0)}</td>
                <td className="p-3 font-semibold tabular-nums">{formatEgp(o.totalAmount)}</td>
                <td className="p-3 text-xs font-medium">
                  <span className={o.paymentStatus === 'PAID' ? 'text-[#244D52]' : 'text-[#B85C55]'}>
                    {PAYMENT_STATUS_LABELS[o.paymentStatus]}
                  </span>
                </td>
                <td className="p-3 text-xs">{ORDER_STATUS_META[o.status]?.labelAr}</td>
                <td className="p-3">
                  <button
                    type="button"
                    onClick={() => navigate(`/admin/orders/${o.id}`)}
                    className="inline-flex items-center gap-1 text-xs text-[#234A78] hover:underline font-medium"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>التفاصيل</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const AdminOrderDetailPage: React.FC<{ orderId: string }> = ({ orderId }) => {
  const { adminToken, adminUser, navigate, showToast, liveTick } = useMesk();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [internalNote, setInternalNote] = useState('');
  const [statusNote, setStatusNote] = useState('');

  // Strong Payment Confirmation Modal
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [payMethod, setPayMethod] = useState('InstaPay / Vodafone Cash عبر Messenger');
  const [payNote, setPayNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const d = await res.json();
      if (d.order) {
        setOrder(d.order);
        setInternalNote(d.order.internalAdminNotes || '');
      }
    } finally {
      setLoading(false);
    }
  }, [adminToken, orderId]);

  useEffect(() => { load(); }, [load, liveTick]);

  const canConfirmPayment =
    adminUser && hasAdminPermission(adminUser.role, adminUser.customPermissions, 'confirm_payment');

  const handleStatusChange = async (nextStatus: OrderStatus, allowUnpaid?: boolean) => {
    if (!adminToken || !order) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/orders/${order.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status: nextStatus, note: statusNote, allowUnpaidShipment: allowUnpaid }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'تعذر تغيير الحالة');
      setOrder(d.order);
      setStatusNote('');
      showToast(`تم تحديث حالة الطلب إلى: ${ORDER_STATUS_META[nextStatus].labelAr}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر التحديث', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPayment = async () => {
    if (!adminToken || !order) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/payments/${order.id}/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ method: payMethod, verificationNote: payNote }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'تعذر تأكيد الدفع');
      setOrder(d.order);
      setConfirmModalOpen(false);
      showToast('تم تأكيد استلام الدفع بنجاح وتحديث تتبع العميلة.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تأكيد الدفع', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveInternalNote = async () => {
    if (!adminToken || !order) return;
    const res = await fetch(`/api/admin/orders/${order.id}/notes`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ internalAdminNotes: internalNote }),
    });
    if (res.ok) showToast('تم حفظ الملاحظة الداخلية.');
  };

  if (loading && !order) return <div className="p-8 text-sm text-[#6C4B55]">جاري التحميل...</div>;
  if (!order) return <div className="p-8 text-sm text-[#B85C55]">الطلب غير موجود.</div>;

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#581526] tabular-nums">
            تفاصيل الطلب {order.orderNumber}
          </h1>
          <p className="text-xs text-[#6C4B55]">
            {ORDER_STATUS_META[order.status].labelAr} · {PAYMENT_STATUS_LABELS[order.paymentStatus]}
          </p>
        </div>
        <button type="button" onClick={() => navigate('/admin/orders')} className="text-sm text-[#6C4B55] hover:text-[#581526]">
          العودة للطلبات
        </button>
      </div>

      {/* Payment Confirmation Banner */}
      <div className="bg-white border border-[#D9AD7C]/50 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-display text-base font-semibold text-[#581526]">
            حالة الدفع: {PAYMENT_STATUS_LABELS[order.paymentStatus]}
          </p>
          {order.payment?.confirmedAt ? (
            <p className="text-xs text-[#244D52]">
              تأكد الدفع بواسطة {order.payment.confirmedByAdminName} في{' '}
              {new Date(order.payment.confirmedAt).toLocaleString('ar-EG')} ({order.payment.method})
            </p>
          ) : (
            <p className="text-xs text-[#6C4B55]">
              بانتظار مراجعة تحويل العميلة عبر ماسنجر ثم التأكيد اليدوي من الإدارة.
            </p>
          )}
        </div>

        {order.paymentStatus !== 'PAID' && order.status !== 'CANCELLED' && canConfirmPayment && (
          <button
            type="button"
            onClick={() => setConfirmModalOpen(true)}
            className="inline-flex items-center gap-2 bg-[#244D52] text-[#FFF9F1] px-5 py-2.5 text-sm font-semibold hover:bg-[#397F83]"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>تأكيد استلام الدفع</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          {/* Items Snapshot */}
          <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-[#581526]">المنتجات (لقطة محفوظة وقت الطلب)</h2>
            {order.items.map((it) => (
              <div key={it.id} className="flex items-center justify-between gap-3 py-2 border-b border-[#D9AD7C]/20 text-sm">
                <div className="flex items-center gap-3">
                  <img src={it.productImage} alt={it.productName} referrerPolicy="no-referrer" className="h-12 w-10 object-cover" />
                  <div>
                    <p className="font-medium">{it.productName}</p>
                    <p className="text-xs text-[#6C4B55]">
                      {it.productSku} · الكمية: {it.quantity}
                      {it.selectedColor ? ` · ${it.selectedColor}` : ''}
                      {it.selectedSize ? ` · ${it.selectedSize}` : ''}
                    </p>
                  </div>
                </div>
                <span className="font-semibold tabular-nums">{formatEgp(it.lineTotal)}</span>
              </div>
            ))}
            <div className="pt-2 space-y-1 text-sm">
              <div className="flex justify-between text-[#6C4B55]">
                <span>المجموع الفرعي</span>
                <span className="tabular-nums">{formatEgp(order.subtotal)}</span>
              </div>
              {order.discountAmount > 0 && (
                <div className="flex justify-between text-[#244D52]">
                  <span>خصم ({order.couponCode})</span>
                  <span className="tabular-nums">-{formatEgp(order.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#6C4B55]">
                <span>الشحن ({order.governorate})</span>
                <span className="tabular-nums">{formatEgp(order.shippingFee)}</span>
              </div>
              <div className="flex justify-between font-display text-base font-semibold text-[#581526] pt-1 border-t border-[#D9AD7C]/30">
                <span>الإجمالي</span>
                <span className="tabular-nums">{formatEgp(order.totalAmount)}</span>
              </div>
            </div>
          </div>

          {/* Order Actions */}
          <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-[#581526]">تحديث حالة الطلب</h2>
            <input
              type="text"
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="ملاحظة اختيارية للعميلة (مثال: رقم بوليصة الشحن)"
              className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm"
            />
            <div className="flex flex-wrap gap-2">
              {(
                [
                  'AWAITING_PAYMENT',
                  'PAYMENT_UNDER_REVIEW',
                  'PROCESSING',
                  'SHIPPED',
                  'OUT_FOR_DELIVERY',
                  'DELIVERED',
                  'CANCELLED',
                  'REFUNDED',
                ] as OrderStatus[]
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={busy || order.status === st}
                  onClick={() => handleStatusChange(st)}
                  className={`px-3 py-1.5 text-xs font-medium border ${
                    order.status === st
                      ? 'bg-[#581526] text-white border-[#581526]'
                      : st === 'CANCELLED'
                        ? 'border-[#B85C55] text-[#B85C55] hover:bg-[#B85C55] hover:text-white'
                        : 'border-[#D9AD7C]/60 hover:bg-[#F6EBDD]'
                  }`}
                >
                  {ORDER_STATUS_META[st].labelAr}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          {/* Customer Info */}
          <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-2 text-sm">
            <h2 className="font-display text-base font-semibold text-[#581526]">بيانات العميلة والتوصيل</h2>
            <p><span className="text-[#6C4B55]">الاسم:</span> {order.customerName}</p>
            <p className="tabular-nums"><span className="text-[#6C4B55]">الهاتف:</span> {order.phone} {order.altPhone ? `/ ${order.altPhone}` : ''}</p>
            <p><span className="text-[#6C4B55]">العنوان:</span> {order.governorate} - {order.city} - {order.address}</p>
            <p><span className="text-[#6C4B55]">العقار / الشقة:</span> {order.buildingNumber} {order.floorApartment}</p>
            {order.deliveryInstructions && <p><span className="text-[#6C4B55]">تعليمات التوصيل:</span> {order.deliveryInstructions}</p>}
            {order.customerNotes && <p className="bg-[#F6EBDD] p-2 text-xs"><span className="font-semibold">ملاحظات العميلة:</span> {order.customerNotes}</p>}
          </div>

          {/* Private Internal Admin Notes */}
          <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold text-[#581526]">ملاحظات داخلية للإدارة (سرية لا تظهر للعميلة)</h2>
            <textarea
              rows={3}
              value={internalNote}
              onChange={(e) => setInternalNote(e.target.value)}
              className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-xs"
            />
            <button type="button" onClick={saveInternalNote} className="bg-[#581526] text-white px-4 py-1.5 text-xs font-medium">
              حفظ الملاحظة الداخلية
            </button>
          </div>

          {/* History */}
          <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold text-[#581526]">السجل الزمني للطلب</h2>
            <div className="space-y-2 text-xs">
              {order.statusHistory.map((h) => (
                <div key={h.id} className="border-r-2 border-[#D9AD7C] pr-3 py-1">
                  <p className="font-semibold text-[#581526]">{h.statusLabelAr}</p>
                  <p className="text-[#6C4B55]">{h.note} — {h.actorName}</p>
                  <p className="text-[11px] text-[#6C4B55]/80 tabular-nums">{new Date(h.createdAt).toLocaleString('ar-EG')}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Strong Confirmation Dialog */}
      {confirmModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A0D16]/60 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-md bg-[#FFF9F1] border border-[#D9AD7C] p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-lg font-semibold text-[#581526]">
              هل أنت متأكد من تأكيد استلام مبلغ الطلب {order.orderNumber}؟
            </h2>
            <p className="text-sm text-[#6C4B55]">
              المبلغ المطلوب: <strong className="text-[#581526] tabular-nums">{formatEgp(order.totalAmount)}</strong>. سيتم تحويل الطلب تلقائيًا إلى «قيد التجهيز» وإشعار العميلة.
            </p>
            <div>
              <label htmlFor="pay-method" className="block text-xs font-medium text-[#581526] mb-1">وسيلة الدفع المستلمة</label>
              <input id="pay-method" type="text" value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full border border-[#D9AD7C]/60 bg-white px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="pay-note" className="block text-xs font-medium text-[#581526] mb-1">ملاحظة تحقق داخلية (اختياري)</label>
              <input id="pay-note" type="text" value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="مرجع التحويل أو اسم المحفظة..." className="w-full border border-[#D9AD7C]/60 bg-white px-3 py-2 text-sm" />
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmPayment}
                className="flex-1 bg-[#244D52] text-[#FFF9F1] py-2.5 text-sm font-semibold hover:bg-[#397F83]"
              >
                {busy ? 'جاري التأكيد...' : 'تأكيد الدفع'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="flex-1 border border-[#D9AD7C] py-2.5 text-sm font-medium"
              >
                رجوع
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminPaymentsPage: React.FC = () => {
  const { adminToken, navigate, liveTick } = useMesk();
  const [payments, setPayments] = useState<PaymentRecord[]>([]);

  useEffect(() => {
    if (!adminToken) return;
    fetch('/api/admin/payments', { headers: { Authorization: `Bearer ${adminToken}` } })
      .then((r) => r.json())
      .then((d) => setPayments(d.payments || []));
  }, [adminToken, liveTick]);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold text-[#581526]">سجل المدفوعات والمراجعة</h1>
      <div className="bg-white border border-[#D9AD7C]/40 overflow-x-auto">
        <table className="w-full text-right text-sm">
          <thead className="bg-[#F6EBDD] text-[#581526] text-xs">
            <tr>
              <th className="p-3">رقم الطلب</th>
              <th className="p-3">العميلة</th>
              <th className="p-3">المبلغ</th>
              <th className="p-3">الحالة</th>
              <th className="p-3">الوسيلة</th>
              <th className="p-3">المؤكِّد</th>
              <th className="p-3">تاريخ التأكيد</th>
              <th className="p-3">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D9AD7C]/25">
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="p-3 font-semibold text-[#581526] tabular-nums">{p.orderNumber}</td>
                <td className="p-3">{p.customerName}</td>
                <td className="p-3 font-semibold tabular-nums">{formatEgp(p.amount)}</td>
                <td className="p-3 text-xs">{PAYMENT_STATUS_LABELS[p.status]}</td>
                <td className="p-3 text-xs">{p.method}</td>
                <td className="p-3 text-xs">{p.confirmedByAdminName || '—'}</td>
                <td className="p-3 text-xs tabular-nums">
                  {p.confirmedAt ? new Date(p.confirmedAt).toLocaleString('ar-EG') : '—'}
                </td>
                <td className="p-3">
                  <button
                    type="button"
                    onClick={() => navigate(`/admin/orders/${p.orderId}`)}
                    className="text-xs text-[#234A78] hover:underline"
                  >
                    مراجعة / تأكيد
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
