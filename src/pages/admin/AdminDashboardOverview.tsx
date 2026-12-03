import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useMesk } from '../../context/MeskContext';
import { formatEgp, ORDER_STATUS_META } from '../../shared/rules';
import type { OrderStatus } from '../../shared/types';

interface AnalyticsData {
  kpis: {
    totalOrders: number;
    pendingOrders: number;
    awaitingPayment: number;
    paidOrders: number;
    processingOrders: number;
    shippedOrders: number;
    deliveredOrders: number;
    cancelledOrders: number;
    totalSales: number;
    revenueToday: number;
    revenueMonth: number;
    avgOrderValue: number;
    lowStockProducts: number;
    outOfStockProducts: number;
  };
  charts: {
    salesOverTime: { date: string; sales: number; orders: number }[];
    ordersByStatus: { status: string; count: number }[];
    revenueByCategory: { category: string; revenue: number }[];
    bestSellingProducts: { productId: string; name: string; qty: number; revenue: number }[];
  };
}

export const AdminDashboardOverview: React.FC<{ isReportsView?: boolean }> = ({ isReportsView = false }) => {
  const { adminToken, liveTick, showToast } = useMesk();
  const [range, setRange] = useState<'today' | '7d' | '30d' | 'month' | 'custom'>('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!adminToken) return;
    setLoading(true);
    const params = new URLSearchParams({ range });
    if (range === 'custom' && customFrom) params.set('from', customFrom);
    if (range === 'custom' && customTo) params.set('to', customTo);

    fetch(`/api/admin/analytics?${params.toString()}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [adminToken, range, customFrom, customTo, liveTick]);

  const handleExportCsv = async (type: 'orders' | 'products' | 'customers') => {
    if (!adminToken) return;
    try {
      const res = await fetch(`/api/admin/export/${type}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'تعذر التصدير');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mesk-${type}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('تم تحميل ملف CSV بنجاح.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر التصدير', 'error');
    }
  };

  if (loading && !data) {
    return <div className="p-8 text-center text-sm text-[#6C4B55]">جاري تحميل الإحصائيات الفعلية...</div>;
  }

  const k = data?.kpis;
  const maxSaleDay = Math.max(1, ...(data?.charts.salesOverTime.map((d) => d.sales) || [1]));
  const maxCatRev = Math.max(1, ...(data?.charts.revenueByCategory.map((c) => c.revenue) || [1]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#581526]">
            {isReportsView ? 'التقارير والتحليلات وتصدير البيانات' : 'ملخص أداء متجر مِسك'}
          </h1>
          <p className="text-xs text-[#6C4B55]">جميع الأرقام مبنية على سجلات قاعدة البيانات الفعلية</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="نطاق التاريخ"
            value={range}
            onChange={(e) => setRange(e.target.value as typeof range)}
            className="bg-white border border-[#D9AD7C]/60 px-3 py-2 text-xs font-medium"
          >
            <option value="today">اليوم</option>
            <option value="7d">آخر 7 أيام</option>
            <option value="30d">آخر 30 يومًا</option>
            <option value="month">هذا الشهر</option>
            <option value="custom">فترة مخصصة</option>
          </select>

          {range === 'custom' && (
            <div className="flex items-center gap-1 text-xs">
              <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="bg-white border border-[#D9AD7C]/60 px-2 py-1.5" />
              <span>إلى</span>
              <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="bg-white border border-[#D9AD7C]/60 px-2 py-1.5" />
            </div>
          )}

          <button
            type="button"
            onClick={() => handleExportCsv('orders')}
            className="inline-flex items-center gap-1.5 bg-[#581526] text-[#FFF9F1] px-3 py-2 text-xs font-medium hover:bg-[#3E1020]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>تصدير الطلبات CSV</span>
          </button>
          {isReportsView && (
            <>
              <button
                type="button"
                onClick={() => handleExportCsv('products')}
                className="inline-flex items-center gap-1.5 border border-[#581526] text-[#581526] px-3 py-2 text-xs font-medium bg-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>تصدير المنتجات</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportCsv('customers')}
                className="inline-flex items-center gap-1.5 border border-[#581526] text-[#581526] px-3 py-2 text-xs font-medium bg-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>تصدير العميلات</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Grid */}
      {k && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 md:gap-4">
          {[
            { label: 'إجمالي المبيعات المؤكدة', value: formatEgp(k.totalSales), tone: 'text-[#581526]' },
            { label: 'مبيعات اليوم', value: formatEgp(k.revenueToday), tone: 'text-[#244D52]' },
            { label: 'مبيعات هذا الشهر', value: formatEgp(k.revenueMonth), tone: 'text-[#234A78]' },
            { label: 'متوسط قيمة الطلب', value: formatEgp(k.avgOrderValue), tone: 'text-[#581526]' },
            { label: 'إجمالي الطلبات', value: String(k.totalOrders), tone: 'text-[#2A0D16]' },
            { label: 'بانتظار التأكيد', value: String(k.pendingOrders), tone: 'text-[#B68B56]' },
            { label: 'بانتظار الدفع', value: String(k.awaitingPayment), tone: 'text-[#B85C55]' },
            { label: 'طلبات مدفوعة', value: String(k.paidOrders), tone: 'text-[#244D52]' },
            { label: 'قيد التجهيز', value: String(k.processingOrders), tone: 'text-[#234A78]' },
            { label: 'تم الشحن / التوصيل', value: String(k.shippedOrders + k.deliveredOrders), tone: 'text-[#244D52]' },
            { label: 'ملغاة', value: String(k.cancelledOrders), tone: 'text-[#B85C55]' },
            { label: 'مخزون منخفض', value: String(k.lowStockProducts), tone: 'text-[#B68B56]' },
            { label: 'نفد من المخزون', value: String(k.outOfStockProducts), tone: 'text-[#B85C55]' },
          ].map((stat) => (
            <div key={stat.label} className="bg-white border border-[#D9AD7C]/40 p-4">
              <p className="text-xs text-[#6C4B55]">{stat.label}</p>
              <p className={`mt-2 font-display text-xl font-semibold tabular-nums ${stat.tone}`}>{stat.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Charts Row */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Sales Over Time */}
          <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-[#581526]">المبيعات عبر الأيام</h2>
            {data.charts.salesOverTime.length === 0 ? (
              <p className="text-sm text-[#6C4B55] py-8 text-center">لا توجد مبيعات مسجلة في هذه الفترة بعد.</p>
            ) : (
              <div className="space-y-2.5">
                {data.charts.salesOverTime.slice(-10).map((d) => (
                  <div key={d.date} className="flex items-center gap-3 text-xs">
                    <span className="w-24 text-[#6C4B55] tabular-nums shrink-0">{d.date}</span>
                    <div className="flex-1 bg-[#F6EBDD] h-5 overflow-hidden">
                      <div
                        className="h-full bg-[#581526]"
                        style={{ width: `${Math.max(4, (d.sales / maxSaleDay) * 100)}%` }}
                      />
                    </div>
                    <span className="w-24 text-left font-medium text-[#581526] tabular-nums shrink-0">
                      {formatEgp(d.sales)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Orders by Status */}
          <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-[#581526]">الطلبات حسب الحالة</h2>
            {data.charts.ordersByStatus.length === 0 ? (
              <p className="text-sm text-[#6C4B55] py-8 text-center">لا توجد طلبات مسجلة في هذه الفترة.</p>
            ) : (
              <div className="space-y-2">
                {data.charts.ordersByStatus.map((s) => (
                  <div key={s.status} className="flex items-center justify-between text-sm py-1.5 border-b border-[#D9AD7C]/20">
                    <span>{ORDER_STATUS_META[s.status as OrderStatus]?.labelAr || s.status}</span>
                    <span className="font-semibold text-[#581526] tabular-nums">{s.count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Revenue by Category */}
          <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-[#581526]">الإيرادات حسب القسم</h2>
            {data.charts.revenueByCategory.length === 0 ? (
              <p className="text-sm text-[#6C4B55] py-8 text-center">ستظهر إيرادات الأقسام بمجرد تسجيل طلبات.</p>
            ) : (
              <div className="space-y-2.5">
                {data.charts.revenueByCategory.map((c) => (
                  <div key={c.category} className="flex items-center gap-3 text-xs">
                    <span className="w-36 truncate text-[#2A0D16]">{c.category}</span>
                    <div className="flex-1 bg-[#F6EBDD] h-4">
                      <div
                        className="h-full bg-[#234A78]"
                        style={{ width: `${Math.max(4, (c.revenue / maxCatRev) * 100)}%` }}
                      />
                    </div>
                    <span className="w-24 text-left font-medium tabular-nums">{formatEgp(c.revenue)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Best Selling Products */}
          <div className="bg-white border border-[#D9AD7C]/40 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-[#581526]">المنتجات الأكثر طلبًا</h2>
            {data.charts.bestSellingProducts.length === 0 ? (
              <p className="text-sm text-[#6C4B55] py-8 text-center">لم تُسجل مبيعات منتجات بعد.</p>
            ) : (
              <div className="space-y-2 text-sm">
                {data.charts.bestSellingProducts.map((p) => (
                  <div key={p.productId} className="flex items-center justify-between py-1.5 border-b border-[#D9AD7C]/20">
                    <span className="truncate max-w-[220px]">{p.name}</span>
                    <div className="flex items-center gap-4 tabular-nums">
                      <span className="text-xs text-[#6C4B55]">{p.qty} قطعة</span>
                      <span className="font-semibold text-[#581526]">{formatEgp(p.revenue)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
