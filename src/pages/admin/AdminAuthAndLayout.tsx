import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Boxes,
  CreditCard,
  FileText,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Percent,
  Settings,
  ShieldAlert,
  ShoppingCart,
  Truck,
  Users,
  UserCog,
  X,
} from 'lucide-react';
import { useMesk } from '../../context/MeskContext';
import { hasAdminPermission } from '../../shared/rules';
import type { Permission } from '../../shared/types';
import { MeskLogo } from '../../components/MeskLogo';

export const AdminLoginPage: React.FC = () => {
  const { setAdminSession, navigate, showToast } = useMesk();
  const [checking, setChecking] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [hasEnvPasscode, setHasEnvPasscode] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/admin/auth/bootstrap-status')
      .then((r) => r.json())
      .then((d) => {
        setNeedsSetup(Boolean(d.needsSetup));
        setHasEnvPasscode(Boolean(d.hasEnvPasscode));
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (needsSetup) throw new Error('تهيئة المدير الأول تتم من خلال إجراء إداري موثوق.');
      const { data, error } = await (await import('../../lib/supabase')).getBrowserSupabaseClient().auth.signInWithPassword({ email, password });
      if (error || !data.session) throw new Error('بيانات الدخول غير صحيحة.');
      const res = await fetch('/api/admin/auth/me', { headers: { Authorization: `Bearer ${data.session.access_token}` } });
      const d = await res.json();
      if (!res.ok) {
        await (await import('../../lib/supabase')).getBrowserSupabaseClient().auth.signOut();
        throw new Error(d.error || 'هذا الحساب غير مخول بدخول لوحة الإدارة.');
      }
      setAdminSession(d.token, d.admin);
      showToast(`مرحبًا بكِ في لوحة إدارة مِسك، ${d.admin.name}`);
      navigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول');
    } finally {
      setBusy(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-[#F6EBDD] flex items-center justify-center p-4">
        <p className="font-display text-[#581526]">جاري التحقق من إعدادات الإدارة...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6EBDD] mesk-plaster-bg flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#FFF9F1] border border-[#D9AD7C]/60 p-8 shadow-xl space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <MeskLogo variant="compact" tone="dark" size="md" />
          </div>
          <h1 className="font-display text-2xl font-semibold text-[#581526]">
            {needsSetup ? 'إعداد حساب المدير الرئيسي الأول' : 'بوابة إدارة مِسك'}
          </h1>
          <p className="text-xs text-[#6C4B55]">
            {needsSetup
              ? 'لم يتم إنشاء حساب إداري بعد. قومي بتعيين بيانات المدير الرئيسي الآن (يُغلق هذا النموذج تلقائيًا بعد الإنشاء).'
              : hasEnvPasscode
                ? 'أدخلي البريد الإلكتروني ورمز الدخول الإداري المعتمد.'
                : 'سجّلي الدخول بحسابكِ الإداري المعتمد.'}
          </p>
        </div>

        {error && (
          <div role="alert" className="bg-[#B85C55]/15 border border-[#B85C55] p-3 text-xs text-[#3E1020]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {needsSetup && (
            <div>
              <label htmlFor="adm-name" className="block text-xs font-medium text-[#581526] mb-1">
                اسم المدير الرئيسي
              </label>
              <input
                id="adm-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: إدارة مِسك"
                className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm"
              />
            </div>
          )}

          <div>
            <label htmlFor="adm-email" className="block text-xs font-medium text-[#581526] mb-1">
              البريد الإلكتروني
            </label>
            <input
              id="adm-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@mesk.eg"
              className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="adm-password" className="block text-xs font-medium text-[#581526] mb-1">
              {needsSetup ? 'كلمة المرور (8 أحرف وأرقام على الأقل)' : 'كلمة المرور'}
            </label>
            <input
              id="adm-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full border border-[#D9AD7C]/60 bg-[#F6EBDD]/30 px-3 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full bg-[#581526] text-[#FFF9F1] py-3 text-sm font-semibold hover:bg-[#3E1020] transition-colors"
          >
            {busy ? 'يرجى الانتظار...' : needsSetup ? 'إنشاء حساب المدير والدخول' : 'تسجيل الدخول'}
          </button>
        </form>

        <div className="pt-2 border-t border-[#D9AD7C]/30 text-center">
          <a
            href="/"
            onClick={(e) => { e.preventDefault(); navigate('/'); }}
            className="text-xs text-[#6C4B55] hover:text-[#581526]"
          >
            العودة إلى متجر مِسك
          </a>
        </div>
      </div>
    </div>
  );
};

interface NavItem {
  path: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  permission?: Permission;
}

const ADMIN_NAV: NavItem[] = [
  { path: '/admin', label: 'نظرة عامة', icon: LayoutDashboard },
  { path: '/admin/orders', label: 'الطلبات', icon: ShoppingCart, permission: 'view_orders' },
  { path: '/admin/payments', label: 'المدفوعات', icon: CreditCard, permission: 'view_orders' },
  { path: '/admin/products', label: 'المنتجات', icon: Package, permission: 'manage_products' },
  { path: '/admin/categories', label: 'الأقسام', icon: FolderTree, permission: 'manage_categories' },
  { path: '/admin/inventory', label: 'المخزون', icon: Boxes, permission: 'manage_inventory' },
  { path: '/admin/customers', label: 'العميلات', icon: Users, permission: 'manage_customers' },
  { path: '/admin/shipping', label: 'الشحن والمحافظات', icon: Truck, permission: 'manage_shipping' },
  { path: '/admin/content', label: 'المحتوى والبنرات', icon: FileText, permission: 'manage_content' },
  { path: '/admin/reviews', label: 'التقييمات', icon: MessageSquare, permission: 'manage_reviews' },
  { path: '/admin/discounts', label: 'أكواد الخصم', icon: Percent, permission: 'manage_discounts' },
  { path: '/admin/reports', label: 'التقارير والتصدير', icon: BarChart3, permission: 'view_reports' },
  { path: '/admin/users', label: 'المدراء والصلاحيات', icon: UserCog, permission: 'manage_users' },
  { path: '/admin/settings', label: 'الإعدادات', icon: Settings, permission: 'manage_settings' },
  { path: '/admin/audit-logs', label: 'سجل التدقيق', icon: ShieldAlert, permission: 'view_audit_logs' },
];

export const AdminLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { adminToken, adminUser, adminAuthChecked, setAdminSession, navigate, currentPath, toast } = useMesk();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (adminAuthChecked && (!adminToken || !adminUser)) {
      navigate('/admin/login');
    }
  }, [adminAuthChecked, adminToken, adminUser, navigate]);

  if (!adminAuthChecked) {
    return (
      <div className="min-h-screen bg-[#F6EBDD] flex items-center justify-center p-4">
        <p className="font-display text-[#581526]">جاري التحقق من جلسة الإدارة...</p>
      </div>
    );
  }

  if (!adminToken || !adminUser) {
    return <AdminLoginPage />;
  }

  const handleLogout = async () => {
    await fetch('/api/admin/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: `Bearer ${adminToken}` },
    }).catch(() => {});
    await (await import('../../lib/supabase')).getBrowserSupabaseClient().auth.signOut().catch(() => {});
    setAdminSession(null, null);
    navigate('/admin/login');
  };

  const visibleNav = ADMIN_NAV.filter(
    (item) => !item.permission || hasAdminPermission(adminUser.role, adminUser.customPermissions, item.permission)
  );

  return (
    <div className="min-h-screen flex bg-[#F6EBDD] text-[#2A0D16]">
      {/* Burgundy Sidebar (Desktop) */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#3E1020] text-[#FFF9F1] border-l border-[#B68B56]/30">
        <div className="p-5 border-b border-[#D9AD7C]/20 flex items-center justify-between gap-2">
          <MeskLogo variant="compact" tone="light" size="sm" />
          <span className="text-[11px] text-[#D9AD7C] font-medium shrink-0">لوحة الإدارة</span>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active =
              item.path === '/admin'
                ? currentPath === '/admin'
                : currentPath.startsWith(item.path);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm transition-colors text-right ${
                  active
                    ? 'bg-[#581526] text-[#D9AD7C] font-semibold border-r-2 border-[#D9AD7C]'
                    : 'text-[#F6EBDD]/85 hover:bg-[#581526]/50'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#D9AD7C]/20 space-y-3 text-xs">
          <div>
            <p className="font-semibold text-[#FFF9F1]">{adminUser.name}</p>
            <p className="text-[#D9AD7C]">{adminUser.role}</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex-1 border border-[#D9AD7C]/40 py-1.5 text-center hover:bg-[#581526]"
            >
              المتجر
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 inline-flex items-center justify-center gap-1 border border-[#B85C55]/60 text-[#E9C9BD] py-1.5 hover:bg-[#B85C55]/25"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#2A0D16]/50" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-10 w-64 bg-[#3E1020] text-[#FFF9F1] h-full flex flex-col p-4 overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#D9AD7C]/25">
              <span className="font-display font-semibold text-[#D9AD7C]">إدارة مِسك</span>
              <button type="button" aria-label="إغلاق القائمة" onClick={() => setSidebarOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-4 space-y-1 flex-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => { setSidebarOpen(false); navigate(item.path); }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 text-sm text-right hover:bg-[#581526]"
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-4 w-full border border-[#B85C55] py-2 text-xs text-[#E9C9BD]"
            >
              تسجيل الخروج
            </button>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-[#FFF9F1] border-b border-[#D9AD7C]/40 px-4 md:px-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="فتح قائمة الإدارة"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 text-[#581526]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="font-display text-sm md:text-base font-semibold text-[#581526]">
              لوحة تحكم مِسك
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <a
              href="/"
              onClick={(e) => { e.preventDefault(); navigate('/'); }}
              className="text-[#234A78] hover:underline whitespace-nowrap shrink-0"
            >
              معاينة المتجر
            </a>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 overflow-x-hidden">{children}</main>
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed top-16 left-5 z-50 px-5 py-3 text-sm font-medium shadow-xl border ${
            toast.type === 'error'
              ? 'bg-[#B85C55] text-[#FFF9F1] border-[#3E1020]'
              : 'bg-[#3E1020] text-[#FFF9F1] border-[#D9AD7C]/60'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};
