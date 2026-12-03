import React, { useCallback, useEffect, useState } from 'react';
import { useMesk } from '../../context/MeskContext';
import type {
  AdminRole,
  AdminUser,
  Announcement,
  AuditLog,
  Banner,
  Category,
  DiscountCoupon,
  InventoryMovement,
  Permission,
  Product,
  Review,
  ShippingZone,
  SiteSettings,
} from '../../shared/types';
import { formatEgp } from '../../shared/rules';

export const AdminInventoryPage: React.FC = () => {
  const { adminToken, showToast, liveTick } = useMesk();
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [delta, setDelta] = useState('5');
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    if (!adminToken) return;
    const res = await fetch('/api/admin/inventory', { headers: { Authorization: `Bearer ${adminToken}` } });
    const d = await res.json();
    setProducts(d.products || []);
    setMovements(d.movements || []);
    if (!selectedId && d.products?.[0]) setSelectedId(d.products[0].id);
  }, [adminToken, selectedId]);

  useEffect(() => { load(); }, [load, liveTick]);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const res = await fetch('/api/admin/inventory/adjust', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ productId: selectedId, delta: Number(delta), reason }),
    });
    const d = await res.json();
    if (!res.ok) {
      showToast(d.error || 'تعذر تعديل المخزون', 'error');
      return;
    }
    showToast('تم تسجيل حركة المخزون بنجاح.');
    setReason('');
    load();
  };

  const releaseExpired = async () => {
    if (!adminToken) return;
    const res = await fetch('/api/admin/inventory/release-expired', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const d = await res.json();
    showToast(`تم تحرير ${d.releasedCount || 0} حجزًا منتهي الصلاحية.`);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-semibold text-[#581526]">إدارة المخزون والحركات</h1>
        <button type="button" onClick={releaseExpired} className="border border-[#581526] text-[#581526] px-4 py-2 text-xs font-medium bg-white hover:bg-[#581526] hover:text-white">
          تحرير الحجوزات المنتهية الصلاحية
        </button>
      </div>

      <form onSubmit={handleAdjust} className="bg-white border border-[#D9AD7C]/40 p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-[#581526] mb-1">المنتج</label>
          <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm">
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name} (متاح: {p.availableQty - p.reservedQty})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-[#581526] mb-1">التغيير (+/-)</label>
          <input type="number" required value={delta} onChange={(e) => setDelta(e.target.value)} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm tabular-nums" />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#581526] mb-1">سبب التعديل *</label>
          <input type="text" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="جرد / توريد شحنة جديدة" className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
        </div>
        <button type="submit" className="bg-[#581526] text-white py-2.5 px-4 text-sm font-medium">تطبيق التعديل</button>
      </form>

      <div className="bg-white border border-[#D9AD7C]/40 overflow-x-auto">
        <table className="w-full text-right text-sm">
          <thead className="bg-[#F6EBDD] text-xs text-[#581526]">
            <tr>
              <th className="p-3">المنتج</th>
              <th className="p-3">المتوفر</th>
              <th className="p-3">المحجوز</th>
              <th className="p-3">الصافي للبيع</th>
              <th className="p-3">المباع</th>
              <th className="p-3">الحالة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D9AD7C]/20">
            {products.map((p) => (
              <tr key={p.id}>
                <td className="p-3 font-medium">{p.name}</td>
                <td className="p-3 tabular-nums">{p.availableQty}</td>
                <td className="p-3 tabular-nums text-[#B68B56]">{p.reservedQty}</td>
                <td className="p-3 tabular-nums font-semibold">{Math.max(0, p.availableQty - p.reservedQty)}</td>
                <td className="p-3 tabular-nums">{p.soldQty}</td>
                <td className="p-3 text-xs">
                  {p.stockStatus === 'OUT_OF_STOCK' ? 'نفد' : p.stockStatus === 'LOW_STOCK' ? 'منخفض' : 'متوفر'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-3">
        <h2 className="font-display text-base font-semibold text-[#581526]">سجل حركات المخزون</h2>
        <div className="space-y-2 text-xs max-h-72 overflow-y-auto">
          {movements.map((m) => (
            <div key={m.id} className="flex items-center justify-between py-1.5 border-b border-[#D9AD7C]/20">
              <span>{m.productName} · <strong>{m.delta > 0 ? `+${m.delta}` : m.delta}</strong> ({m.reason}) — {m.actorName}</span>
              <span className="text-[#6C4B55] tabular-nums">{new Date(m.createdAt).toLocaleString('ar-EG')}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const AdminCategoriesPage: React.FC = () => {
  const { adminToken, showToast, reloadBootstrap } = useMesk();
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  const load = useCallback(async () => {
    if (!adminToken) return;
    const res = await fetch('/api/admin/categories', { headers: { Authorization: `Bearer ${adminToken}` } });
    const d = await res.json();
    setCategories(d.categories || []);
  }, [adminToken]);

  useEffect(() => { load(); }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const res = await fetch('/api/admin/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name, description: desc }),
    });
    if (res.ok) {
      setName('');
      setDesc('');
      showToast('تمت إضافة الفئة.');
      load();
      reloadBootstrap();
    }
  };

  const toggleActive = async (c: Category) => {
    if (!adminToken) return;
    await fetch(`/api/admin/categories/${c.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ isActive: !c.isActive }),
    });
    load();
    reloadBootstrap();
  };

  const handleDelete = async (c: Category) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/categories/${c.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const d = await res.json();
    if (!res.ok) {
      showToast(d.error || 'تعذر حذف الفئة', 'error');
      return;
    }
    showToast('تم حذف الفئة.');
    load();
    reloadBootstrap();
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold text-[#581526]">إدارة الأقسام ({categories.length})</h1>
      <form onSubmit={handleAdd} className="bg-white border border-[#D9AD7C]/40 p-4 flex flex-wrap gap-3">
        <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم القسم الجديد" className="border border-[#D9AD7C]/60 px-3 py-2 text-sm flex-1" />
        <input type="text" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="وصف مختصر" className="border border-[#D9AD7C]/60 px-3 py-2 text-sm flex-1" />
        <button type="submit" className="bg-[#581526] text-white px-5 py-2 text-sm font-medium">إضافة قسم</button>
      </form>
      <div className="bg-white border border-[#D9AD7C]/40 divide-y divide-[#D9AD7C]/20">
        {categories.map((c) => (
          <div key={c.id} className="p-4 flex flex-wrap items-center justify-between gap-4 text-sm">
            <div>
              <p className="font-semibold text-[#581526]">{c.name}</p>
              <p className="text-xs text-[#6C4B55]">{c.productCount ?? 0} منتج · {c.description}</p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <button type="button" onClick={() => toggleActive(c)} className="border border-[#D9AD7C] px-3 py-1">
                {c.isActive ? 'مفعل (إخفاء)' : 'مخفي (تفعيل)'}
              </button>
              <button type="button" onClick={() => handleDelete(c)} className="border border-[#B85C55] text-[#B85C55] px-3 py-1">
                حذف
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const AdminShippingPage: React.FC = () => {
  const { adminToken, showToast, reloadBootstrap } = useMesk();
  const [zones, setZones] = useState<ShippingZone[]>([]);

  const load = useCallback(async () => {
    if (!adminToken) return;
    const res = await fetch('/api/admin/shipping', { headers: { Authorization: `Bearer ${adminToken}` } });
    const d = await res.json();
    setZones(d.zones || []);
  }, [adminToken]);

  useEffect(() => { load(); }, [load]);

  const updateZone = async (z: ShippingZone, fee: number, estimateText: string, isActive: boolean) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/shipping/${z.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ fee, estimateText, isActive }),
    });
    if (res.ok) {
      showToast(`تم تحديث شحن ${z.governorate}`);
      load();
      reloadBootstrap();
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold text-[#581526]">إدارة الشحن والمحافظات</h1>
      <div className="bg-white border border-[#D9AD7C]/40 overflow-x-auto">
        <table className="w-full text-right text-sm">
          <thead className="bg-[#F6EBDD] text-xs text-[#581526]">
            <tr>
              <th className="p-3">المحافظة</th>
              <th className="p-3">سعر الشحن (ج.م)</th>
              <th className="p-3">رسالة مدة التوصيل</th>
              <th className="p-3">الحالة</th>
              <th className="p-3">حفظ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D9AD7C]/20">
            {zones.map((z) => (
              <tr key={z.id}>
                <td className="p-3 font-medium">{z.governorate} {z.isRemote ? '(نائية)' : ''}</td>
                <td className="p-3">
                  <input
                    type="number"
                    defaultValue={z.fee}
                    id={`fee-${z.id}`}
                    className="w-24 border border-[#D9AD7C]/60 px-2 py-1 text-sm tabular-nums"
                  />
                </td>
                <td className="p-3">
                  <input
                    type="text"
                    defaultValue={z.estimateText}
                    id={`est-${z.id}`}
                    className="w-full min-w-[260px] border border-[#D9AD7C]/60 px-2 py-1 text-xs"
                  />
                </td>
                <td className="p-3 text-xs">{z.isActive ? 'مفعل' : 'متوقف'}</td>
                <td className="p-3">
                  <button
                    type="button"
                    onClick={() => {
                      const feeEl = document.getElementById(`fee-${z.id}`) as HTMLInputElement;
                      const estEl = document.getElementById(`est-${z.id}`) as HTMLInputElement;
                      updateZone(z, Number(feeEl.value), estEl.value, z.isActive);
                    }}
                    className="bg-[#581526] text-white px-3 py-1 text-xs"
                  >
                    حفظ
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

export const AdminCustomersPage: React.FC<{ customerId?: string }> = ({ customerId }) => {
  const { adminToken, navigate } = useMesk();
  const [customers, setCustomers] = useState<{ id: string; name: string; phone: string; orderCount: number; totalSpent: number; lastOrderAt: string | null }[]>([]);
  const [detail, setDetail] = useState<{ customer: { name: string; phone: string; email: string; notes: string }; orders: { id: string; orderNumber: string; totalAmount: number; createdAt: string }[] } | null>(null);

  useEffect(() => {
    if (!adminToken) return;
    if (customerId) {
      fetch(`/api/admin/customers/${customerId}`, { headers: { Authorization: `Bearer ${adminToken}` } })
        .then((r) => r.json())
        .then((d) => setDetail(d));
    } else {
      fetch('/api/admin/customers', { headers: { Authorization: `Bearer ${adminToken}` } })
        .then((r) => r.json())
        .then((d) => setCustomers(d.customers || []));
    }
  }, [adminToken, customerId]);

  if (customerId && detail) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="font-display text-2xl font-semibold text-[#581526]">{detail.customer.name}</h1>
          <button type="button" onClick={() => navigate('/admin/customers')} className="text-sm text-[#6C4B55]">رجوع للعميلات</button>
        </div>
        <div className="bg-white border border-[#D9AD7C]/40 p-5 text-sm space-y-1">
          <p className="tabular-nums">الهاتف: {detail.customer.phone}</p>
          <p>البريد: {detail.customer.email || '—'}</p>
        </div>
        <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-2">
          <h2 className="font-display text-base font-semibold text-[#581526]">سجل الطلبات ({detail.orders.length})</h2>
          {detail.orders.map((o) => (
            <div key={o.id} className="flex justify-between py-2 border-b border-[#D9AD7C]/20 text-sm">
              <button type="button" onClick={() => navigate(`/admin/orders/${o.id}`)} className="text-[#234A78] hover:underline tabular-nums">{o.orderNumber}</button>
              <span className="tabular-nums font-semibold">{formatEgp(o.totalAmount)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold text-[#581526]">إدارة العميلات ({customers.length})</h1>
      <div className="bg-white border border-[#D9AD7C]/40 overflow-x-auto">
        <table className="w-full text-right text-sm">
          <thead className="bg-[#F6EBDD] text-xs text-[#581526]">
            <tr>
              <th className="p-3">الاسم</th>
              <th className="p-3">الهاتف</th>
              <th className="p-3">عدد الطلبات</th>
              <th className="p-3">إجمالي المشتريات</th>
              <th className="p-3">آخر طلب</th>
              <th className="p-3">التفاصيل</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D9AD7C]/20">
            {customers.map((c) => (
              <tr key={c.id}>
                <td className="p-3 font-medium">{c.name}</td>
                <td className="p-3 text-xs tabular-nums">{c.phone}</td>
                <td className="p-3 tabular-nums">{c.orderCount}</td>
                <td className="p-3 tabular-nums font-semibold">{formatEgp(c.totalSpent)}</td>
                <td className="p-3 text-xs tabular-nums">{c.lastOrderAt ? new Date(c.lastOrderAt).toLocaleDateString('ar-EG') : '—'}</td>
                <td className="p-3">
                  <button type="button" onClick={() => navigate(`/admin/customers/${c.id}`)} className="text-xs text-[#234A78] hover:underline">عرض</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const AdminContentPage: React.FC = () => {
  const { adminToken, showToast, reloadBootstrap } = useMesk();
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);

  useEffect(() => {
    if (!adminToken) return;
    fetch('/api/admin/content', { headers: { Authorization: `Bearer ${adminToken}` } })
      .then((r) => r.json())
      .then((d) => {
        setSettings(d.settings);
        setAnnouncements(d.announcements || []);
        setBanners(d.banners || []);
      });
  }, [adminToken]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !settings) return;
    const res = await fetch('/api/admin/content', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ settings, announcements, banners }),
    });
    if (res.ok) {
      showToast('تم حفظ محتوى المتجر والبنرات.');
      reloadBootstrap();
    }
  };

  if (!settings) return null;

  return (
    <form onSubmit={handleSave} className="max-w-4xl space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="font-display text-2xl font-semibold text-[#581526]">إدارة المحتوى والبنرات وحكاية مِسك</h1>
        <button type="submit" className="bg-[#581526] text-white px-6 py-2.5 text-sm font-medium">حفظ جميع التغييرات</button>
      </div>

      <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-3">
        <h2 className="font-display text-base font-semibold text-[#581526]">شريط الإعلانات العلوي</h2>
        <label className="inline-flex items-center gap-2 text-xs">
          <input type="checkbox" checked={settings.announcementEnabled} onChange={(e) => setSettings({ ...settings, announcementEnabled: e.target.checked })} className="accent-[#581526]" />
          <span>تفعيل شريط الإعلانات</span>
        </label>
        {announcements.map((a, i) => (
          <input
            key={a.id}
            type="text"
            value={a.text}
            onChange={(e) => setAnnouncements((prev) => prev.map((it, idx) => (idx === i ? { ...it, text: e.target.value } : it)))}
            className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm"
          />
        ))}
      </div>

      {banners.map((b, i) => (
        <div key={b.id} className="bg-white border border-[#D9AD7C]/40 p-5 space-y-3">
          <h2 className="font-display text-base font-semibold text-[#581526]">البانر الرئيسي #{i + 1}</h2>
          <input type="text" value={b.title} onChange={(e) => setBanners((prev) => prev.map((it, idx) => (idx === i ? { ...it, title: e.target.value } : it)))} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm" placeholder="العنوان الرئيسي" />
          <textarea rows={2} value={b.subtitle} onChange={(e) => setBanners((prev) => prev.map((it, idx) => (idx === i ? { ...it, subtitle: e.target.value } : it)))} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm" placeholder="النص الفرعي" />
          <div className="grid grid-cols-2 gap-3">
            <input type="text" value={b.ctaPrimaryText} onChange={(e) => setBanners((prev) => prev.map((it, idx) => (idx === i ? { ...it, ctaPrimaryText: e.target.value } : it)))} className="border border-[#D9AD7C]/60 px-3 py-2 text-sm" placeholder="نص الزر الرئيسي" />
            <input type="text" value={b.ctaSecondaryText} onChange={(e) => setBanners((prev) => prev.map((it, idx) => (idx === i ? { ...it, ctaSecondaryText: e.target.value } : it)))} className="border border-[#D9AD7C]/60 px-3 py-2 text-sm" placeholder="نص الزر الثانوي" />
          </div>
        </div>
      ))}

      <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-3">
        <h2 className="font-display text-base font-semibold text-[#581526]">حكاية مِسك</h2>
        <input type="text" value={settings.storyTitle} onChange={(e) => setSettings({ ...settings, storyTitle: e.target.value })} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
        <textarea rows={5} value={settings.storyBody} onChange={(e) => setSettings({ ...settings, storyBody: e.target.value })} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
      </div>
    </form>
  );
};

export const AdminReviewsDiscountsUsersSettingsLogs: React.FC<{
  view: 'reviews' | 'discounts' | 'users' | 'settings' | 'audit-logs';
}> = ({ view }) => {
  const { adminToken, showToast, reloadBootstrap } = useMesk();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [discounts, setDiscounts] = useState<DiscountCoupon[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [settings, setSettings] = useState<SiteSettings | null>(null);

  // Coupon create state
  const [code, setCode] = useState('');
  const [cType, setCType] = useState<'PERCENTAGE' | 'FIXED'>('PERCENTAGE');
  const [cVal, setCVal] = useState('10');
  const [cMin, setCMin] = useState('300');

  // Admin user create state
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPass, setUPass] = useState('');
  const [uRole, setURole] = useState<AdminRole>('ORDER_MANAGER');
  const [uConfirmPay, setUConfirmPay] = useState(false);

  const load = useCallback(async () => {
    if (!adminToken) return;
    const h = { Authorization: `Bearer ${adminToken}` };
    if (view === 'reviews') {
      const d = await (await fetch('/api/admin/reviews', { headers: h })).json();
      setReviews(d.reviews || []);
    } else if (view === 'discounts') {
      const d = await (await fetch('/api/admin/discounts', { headers: h })).json();
      setDiscounts(d.discounts || []);
    } else if (view === 'users') {
      const d = await (await fetch('/api/admin/users', { headers: h })).json();
      setUsers(d.users || []);
    } else if (view === 'settings') {
      const d = await (await fetch('/api/admin/settings', { headers: h })).json();
      setSettings(d.settings);
    } else if (view === 'audit-logs') {
      const d = await (await fetch('/api/admin/audit-logs', { headers: h })).json();
      setLogs(d.logs || []);
    }
  }, [adminToken, view]);

  useEffect(() => { load(); }, [load]);

  if (view === 'reviews') {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[#581526]">مراجعة تقييمات العميلات</h1>
        {reviews.length === 0 ? (
          <p className="bg-white border border-[#D9AD7C]/40 p-6 text-sm text-[#6C4B55]">لا توجد تقييمات بانتظار المراجعة.</p>
        ) : (
          <div className="space-y-3">
            {reviews.map((r) => (
              <div key={r.id} className="bg-white border border-[#D9AD7C]/40 p-4 flex flex-wrap items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-semibold text-[#581526]">{r.customerDisplayName} — {r.productName}</p>
                  <p className="text-[#2A0D16] mt-1">{r.comment}</p>
                </div>
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/admin/reviews/${r.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                        body: JSON.stringify({ status: 'APPROVED' }),
                      });
                      showToast('تم اعتماد التقييم ونشره.');
                      load();
                    }}
                    className="bg-[#244D52] text-white px-3 py-1.5"
                  >
                    نشر ({r.status === 'APPROVED' ? 'منشور' : 'اعتماد'})
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/admin/reviews/${r.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                        body: JSON.stringify({ status: 'REJECTED' }),
                      });
                      showToast('تم رفض التقييم.');
                      load();
                    }}
                    className="border border-[#B85C55] text-[#B85C55] px-3 py-1.5"
                  >
                    رفض
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (view === 'discounts') {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[#581526]">أكواد الخصم والعروض</h1>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const res = await fetch('/api/admin/discounts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
              body: JSON.stringify({ code, type: cType, value: Number(cVal), minOrderAmount: Number(cMin) }),
            });
            const d = await res.json();
            if (!res.ok) { showToast(d.error || 'خطأ', 'error'); return; }
            setCode('');
            showToast('تم إنشاء كود الخصم.');
            load();
          }}
          className="bg-white border border-[#D9AD7C]/40 p-4 flex flex-wrap gap-3 items-end"
        >
          <input type="text" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="كود (مثال: EID20)" className="border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
          <select value={cType} onChange={(e) => setCType(e.target.value as 'PERCENTAGE' | 'FIXED')} className="border border-[#D9AD7C]/60 px-3 py-2 text-sm">
            <option value="PERCENTAGE">نسبة %</option>
            <option value="FIXED">مبلغ ثابت ج.م</option>
          </select>
          <input type="number" required value={cVal} onChange={(e) => setCVal(e.target.value)} placeholder="القيمة" className="w-24 border border-[#D9AD7C]/60 px-3 py-2 text-sm tabular-nums" />
          <input type="number" value={cMin} onChange={(e) => setCMin(e.target.value)} placeholder="الحد الأدنى" className="w-28 border border-[#D9AD7C]/60 px-3 py-2 text-sm tabular-nums" />
          <button type="submit" className="bg-[#581526] text-white px-5 py-2 text-sm">إنشاء كود</button>
        </form>

        <div className="bg-white border border-[#D9AD7C]/40 divide-y divide-[#D9AD7C]/20">
          {discounts.map((d) => (
            <div key={d.id} className="p-4 flex items-center justify-between text-sm">
              <div>
                <span className="font-semibold text-[#581526]">{d.code}</span>
                <span className="mx-2 text-[#6C4B55]">·</span>
                <span>{d.type === 'PERCENTAGE' ? `${d.value}%` : formatEgp(d.value)} (حد أدنى {formatEgp(d.minOrderAmount)})</span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await fetch(`/api/admin/discounts/${d.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                    body: JSON.stringify({ isActive: !d.isActive }),
                  });
                  load();
                }}
                className="border border-[#D9AD7C] px-3 py-1 text-xs"
              >
                {d.isActive ? 'مفعل (إيقاف)' : 'متوقف (تفعيل)'}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (view === 'users') {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[#581526]">إدارة المدراء والصلاحيات (RBAC)</h1>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const customPermissions: Permission[] = uConfirmPay ? ['confirm_payment'] : [];
            const res = await fetch('/api/admin/users', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
              body: JSON.stringify({ name: uName, email: uEmail, password: uPass, role: uRole, customPermissions }),
            });
            const d = await res.json();
            if (!res.ok) { showToast(d.error || 'تعذر الإنشاء', 'error'); return; }
            setUName(''); setUEmail(''); setUPass('');
            showToast('تم إنشاء الحساب الإداري.');
            load();
          }}
          className="bg-white border border-[#D9AD7C]/40 p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
        >
          <input type="text" required value={uName} onChange={(e) => setUName(e.target.value)} placeholder="الاسم" className="border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
          <input type="email" required value={uEmail} onChange={(e) => setUEmail(e.target.value)} placeholder="البريد الإلكتروني" className="border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
          <input type="password" required value={uPass} onChange={(e) => setUPass(e.target.value)} placeholder="كلمة مرور قوية" className="border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
          <select value={uRole} onChange={(e) => setURole(e.target.value as AdminRole)} className="border border-[#D9AD7C]/60 px-3 py-2 text-sm">
            <option value="ORDER_MANAGER">مدير طلبات</option>
            <option value="PRODUCT_MANAGER">مدير منتجات</option>
            <option value="CONTENT_MANAGER">مدير محتوى</option>
            <option value="SUPER_ADMIN">مدير عام (Super Admin)</option>
          </select>
          <button type="submit" className="bg-[#581526] text-white py-2 px-4 text-sm font-medium">إضافة مشرف</button>
          {uRole === 'ORDER_MANAGER' && (
            <label className="md:col-span-5 inline-flex items-center gap-2 text-xs">
              <input type="checkbox" checked={uConfirmPay} onChange={(e) => setUConfirmPay(e.target.checked)} className="accent-[#581526]" />
              <span>منح صلاحية تأكيد استلام الدفع لمدير الطلبات</span>
            </label>
          )}
        </form>

        <div className="bg-white border border-[#D9AD7C]/40 divide-y divide-[#D9AD7C]/20">
          {users.map((u) => (
            <div key={u.id} className="p-4 flex flex-wrap items-center justify-between gap-4 text-sm">
              <div>
                <p className="font-semibold text-[#581526]">{u.name} ({u.role})</p>
                <p className="text-xs text-[#6C4B55]">{u.email}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch(`/api/admin/users/${u.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                    body: JSON.stringify({ isActive: !u.isActive }),
                  });
                  const d = await res.json();
                  if (!res.ok) { showToast(d.error || 'تعذر التعديل', 'error'); return; }
                  load();
                }}
                className="border border-[#D9AD7C] px-3 py-1 text-xs"
              >
                {u.isActive ? 'نشط (تعطيل)' : 'معطل (تفعيل)'}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (view === 'settings' && settings) {
    return (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await fetch('/api/admin/settings', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
            body: JSON.stringify(settings),
          });
          if (res.ok) {
            showToast('تم حفظ إعدادات المتجر.');
            reloadBootstrap();
          }
        }}
        className="max-w-4xl space-y-6"
      >
        <div className="flex justify-between items-center">
          <h1 className="font-display text-2xl font-semibold text-[#581526]">إعدادات المتجر والتواصل</h1>
          <button type="submit" className="bg-[#581526] text-white px-6 py-2.5 text-sm font-medium">حفظ الإعدادات</button>
        </div>

        <div className="bg-white border border-[#D9AD7C]/40 p-6 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <label className="block text-xs font-medium text-[#581526] mb-1">رابط Messenger الرسمي (مثال: https://m.me/...)</label>
            <input type="url" value={settings.messengerUrl} onChange={(e) => setSettings({ ...settings, messengerUrl: e.target.value })} placeholder="https://m.me/yourpage" className="w-full border border-[#D9AD7C]/60 px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#581526] mb-1">رابط Facebook الرسمي</label>
            <input type="url" value={settings.facebookUrl} onChange={(e) => setSettings({ ...settings, facebookUrl: e.target.value })} className="w-full border border-[#D9AD7C]/60 px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#581526] mb-1">رابط Instagram</label>
            <input type="url" value={settings.instagramUrl} onChange={(e) => setSettings({ ...settings, instagramUrl: e.target.value })} className="w-full border border-[#D9AD7C]/60 px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#581526] mb-1">رابط TikTok</label>
            <input type="url" value={settings.tiktokUrl} onChange={(e) => setSettings({ ...settings, tiktokUrl: e.target.value })} className="w-full border border-[#D9AD7C]/60 px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#581526] mb-1">رابط Pinterest</label>
            <input type="url" value={settings.pinterestUrl} onChange={(e) => setSettings({ ...settings, pinterestUrl: e.target.value })} className="w-full border border-[#D9AD7C]/60 px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#581526] mb-1">بادئة رقم الطلب</label>
            <input type="text" value={settings.orderPrefix} onChange={(e) => setSettings({ ...settings, orderPrefix: e.target.value })} className="w-full border border-[#D9AD7C]/60 px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#581526] mb-1">مدة انتهاء حجز المخزون (ساعات)</label>
            <input type="number" min="1" value={settings.reservationExpiryHours} onChange={(e) => setSettings({ ...settings, reservationExpiryHours: Number(e.target.value) })} className="w-full border border-[#D9AD7C]/60 px-3 py-2 tabular-nums" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#581526] mb-1">حد التنبيه للمخزون المنخفض</label>
            <input type="number" min="1" value={settings.defaultLowStockThreshold} onChange={(e) => setSettings({ ...settings, defaultLowStockThreshold: Number(e.target.value) })} className="w-full border border-[#D9AD7C]/60 px-3 py-2 tabular-nums" />
          </div>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold text-[#581526]">سجل التدقيق الأمني والإداري</h1>
      <div className="bg-white border border-[#D9AD7C]/40 overflow-x-auto">
        <table className="w-full text-right text-xs">
          <thead className="bg-[#F6EBDD] text-[#581526]">
            <tr>
              <th className="p-3">التاريخ</th>
              <th className="p-3">المسؤول</th>
              <th className="p-3">الدور</th>
              <th className="p-3">الإجراء</th>
              <th className="p-3">الكيان</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D9AD7C]/20">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="p-3 tabular-nums">{new Date(l.createdAt).toLocaleString('ar-EG')}</td>
                <td className="p-3 font-medium">{l.actorName}</td>
                <td className="p-3">{l.actorRole}</td>
                <td className="p-3 font-semibold text-[#581526]">{l.action}</td>
                <td className="p-3">{l.entityType} ({l.entityId.slice(0, 8)})</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
