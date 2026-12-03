import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  Heart,
  Menu,
  Search,
  ShoppingBag,
  Trash2,
  User,
  X,
  Plus,
  Minus,
} from 'lucide-react';
import { getCartItemKey, useMesk } from '../context/MeskContext';
import { formatEgp } from '../shared/rules';
import { MeskLogo } from './MeskLogo';
import { IznikDivider } from './IznikOrnament';
import { MeskCrystalGlassLine } from './MeskCrystalGlassLine';

export const StorefrontLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    bootstrap,
    navigate,
    currentPath,
    cart,
    cartCount,
    cartSubtotal,
    cartOpen,
    setCartOpen,
    updateCartQty,
    removeFromCart,
    wishlistIds,
    wishlistOpen,
    setWishlistOpen,
    toggleWishlist,
    searchOpen,
    setSearchOpen,
    customerUser,
    toast,
    showToast,
  } = useMesk();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const [annIndex, setAnnIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterBusy, setNewsletterBusy] = useState(false);

  const settings = bootstrap?.settings;
  const announcements = bootstrap?.announcements || [];
  const categories = bootstrap?.categories || [];

  useEffect(() => {
    if (announcements.length <= 1) return;
    const iv = setInterval(() => {
      setAnnIndex((i) => (i + 1) % announcements.length);
    }, 4500);
    return () => clearInterval(iv);
  }, [announcements.length]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setMegaMenuOpen(false);
  }, [currentPath]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setSearchOpen(false);
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/shop');
  };

  const handleNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    setNewsletterBusy(true);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newsletterEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر الاشتراك');
      showToast(data.message || 'تم اشتراككِ بنجاح.');
      setNewsletterEmail('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الاشتراك', 'error');
    } finally {
      setNewsletterBusy(false);
    }
  };

  const allProducts = [
    ...(bootstrap?.featuredProducts || []),
    ...(bootstrap?.newArrivals || []),
    ...(bootstrap?.specialOffers || []),
  ];
  const uniqueProductsMap = new Map(allProducts.map((p) => [p.id, p]));
  const wishlistProducts = wishlistIds
    .map((id) => uniqueProductsMap.get(id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  return (
    <div className="min-h-screen flex flex-col bg-[#F6EBDD] text-[#2A0D16] mesk-plaster-bg">
      {/* Announcement Bar */}
      {settings?.announcementEnabled !== false && announcements.length > 0 && (
        <div className="bg-[#3E1020] text-[#FFF9F1] min-h-8 md:min-h-9 px-3 py-1.5 flex items-center justify-center text-[11px] md:text-[13px] leading-snug tracking-wide">
          <p className="text-center">
            {announcements[annIndex % announcements.length]?.text}
          </p>
        </div>
      )}

      {/* Main Sticky Header */}
      <header className="sticky top-0 z-40 mesk-glass border-b border-[#D9AD7C]/45">
        <div className="mx-auto max-w-7xl px-2.5 sm:px-4 md:px-8">
          <div className="flex items-center justify-between md:grid md:grid-cols-[1fr_auto_1fr] h-[68px] md:h-[84px] gap-1.5 md:gap-3">
            {/* Right Zone (RTL start): Mobile Menu + Primary Quick Links */}
            <div className="flex items-center gap-2 md:gap-4 shrink-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="فتح قائمة الأقسام"
                className="lg:hidden flex h-9 w-9 md:h-10 md:w-10 items-center justify-center text-[#581526] hover:bg-[#581526]/10"
              >
                <Menu className="h-5 w-5" />
              </button>

              <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#2A0D16]" aria-label="التنقل الرئيسي">
                <a
                  href="/"
                  onClick={(e) => { e.preventDefault(); navigate('/'); }}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#581526] ${
                    currentPath === '/' ? 'text-[#581526] border-b border-[#581526] pb-0.5' : ''
                  }`}
                >
                  الرئيسية
                </a>
                <a
                  href="/shop"
                  onClick={(e) => { e.preventDefault(); navigate('/shop'); }}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#581526] ${
                    currentPath.startsWith('/shop') ? 'text-[#581526] border-b border-[#581526] pb-0.5' : ''
                  }`}
                >
                  كل المنتجات
                </a>
                <div
                  className="relative"
                  onMouseEnter={() => setMegaMenuOpen(true)}
                  onMouseLeave={() => setMegaMenuOpen(false)}
                >
                  <button
                    type="button"
                    aria-expanded={megaMenuOpen}
                    onClick={() => setMegaMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 hover:text-[#581526] py-2"
                  >
                    <span>الأقسام</span>
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </div>
                <a
                  href="/category/special-offers"
                  onClick={(e) => { e.preventDefault(); navigate('/category/special-offers'); }}
                  className="whitespace-nowrap shrink-0 transition-colors hover:text-[#581526]"
                >
                  عروض خاصة
                </a>
                <a
                  href="/our-story"
                  onClick={(e) => { e.preventDefault(); navigate('/our-story'); }}
                  className="whitespace-nowrap shrink-0 transition-colors hover:text-[#581526]"
                >
                  قصتنا
                </a>
              </nav>
            </div>

            {/* Center Zone: Compact Redesigned Mesk Logo */}
            <div className="flex justify-center">
              <a
                href="/"
                onClick={(e) => { e.preventDefault(); navigate('/'); }}
                aria-label="العودة إلى الرئيسية — مِسك"
                className="inline-flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#581526]/40"
              >
                <MeskLogo src={settings?.logoUrl} variant="compact" tone="dark" size="md" />
              </a>
            </div>

            {/* Left Zone (RTL end): Utility Icons & Track Order */}
            <div className="flex items-center justify-end gap-0.5 sm:gap-1.5 md:gap-2 shrink-0">
              <a
                href="/track-order"
                onClick={(e) => { e.preventDefault(); navigate('/track-order'); }}
                className="hidden md:inline-block px-3 py-1.5 text-xs font-medium text-[#581526] border border-[#D9AD7C]/60 hover:bg-[#581526] hover:text-[#FFF9F1] transition-colors whitespace-nowrap shrink-0"
              >
                متابعة طلبك
              </a>

              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="بحث في المنتجات"
                className="flex h-9 w-9 md:h-10 md:w-10 items-center justify-center text-[#581526] hover:bg-[#581526]/10 transition-colors"
              >
                <Search className="h-4 w-4 md:h-4.5 md:w-4.5" />
              </button>

              <a
                href="/account"
                onClick={(e) => { e.preventDefault(); navigate('/account'); }}
                aria-label={customerUser ? `حسابي (${customerUser.name})` : 'حساب العميلة'}
                className="flex h-9 w-9 md:h-10 md:w-10 items-center justify-center text-[#581526] hover:bg-[#581526]/10 transition-colors"
              >
                <User className="h-4 w-4 md:h-4.5 md:w-4.5" />
              </a>

              <button
                type="button"
                onClick={() => setWishlistOpen(true)}
                aria-label={`المفضلة (${wishlistIds.length})`}
                className="relative flex h-9 w-9 md:h-10 md:w-10 items-center justify-center text-[#581526] hover:bg-[#581526]/10 transition-colors"
              >
                <Heart className="h-4 w-4 md:h-4.5 md:w-4.5" />
                {wishlistIds.length > 0 && (
                  <span className="absolute top-1 right-1 flex h-4 min-w-[16px] items-center justify-center bg-[#234A78] px-1 text-[10px] font-semibold text-[#FFF9F1] tabular-nums">
                    {wishlistIds.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setCartOpen(true)}
                aria-label={`حقيبة التسوق (${cartCount})`}
                className="relative flex h-9 w-9 md:h-10 md:w-10 items-center justify-center text-[#581526] hover:bg-[#581526]/10 transition-colors"
              >
                <ShoppingBag className="h-4 w-4 md:h-4.5 md:w-4.5" />
                {cartCount > 0 && (
                  <span
                    data-testid="cart-badge"
                    className="absolute top-1 right-1 flex h-4 min-w-[16px] items-center justify-center bg-[#581526] px-1 text-[10px] font-semibold text-[#FFF9F1] tabular-nums"
                  >
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Desktop Frosted Glass Mega Menu for all 16 Categories */}
        {megaMenuOpen && (
          <div
            onMouseEnter={() => setMegaMenuOpen(true)}
            onMouseLeave={() => setMegaMenuOpen(false)}
            className="hidden lg:block absolute inset-x-0 top-full mesk-glass border-b border-[#D9AD7C]/50 shadow-lg"
          >
            <div className="mx-auto max-w-7xl px-8 py-6">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-display text-sm font-semibold text-[#581526]">
                  أقسام مِسك المختارة
                </span>
                <a
                  href="/shop"
                  onClick={(e) => { e.preventDefault(); navigate('/shop'); }}
                  className="text-xs text-[#234A78] hover:underline"
                >
                  عرض جميع المنتجات
                </a>
              </div>
              <div className="grid grid-cols-4 gap-3">
                {categories.map((cat) => (
                  <a
                    key={cat.id}
                    href={`/category/${encodeURIComponent(cat.slug)}`}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(`/category/${encodeURIComponent(cat.slug)}`);
                    }}
                    className="flex items-center gap-3 p-2 hover:bg-[#F6EBDD] border border-transparent hover:border-[#D9AD7C]/40 transition-colors"
                  >
                    <img
                      src={cat.coverImage}
                      alt={cat.name}
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 object-cover border border-[#D9AD7C]/40 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="font-display text-sm font-medium text-[#2A0D16] truncate">{cat.name}</p>
                      <p className="text-[11px] text-[#6C4B55] tabular-nums">
                        {cat.productCount ?? 0} قطعة
                      </p>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Translucent Crystal Glass Divider Before Footer */}
      <MeskCrystalGlassLine />

      {/* Footer */}
      <footer className="relative overflow-hidden bg-[#3E1020] text-[#FFF9F1] pt-12 pb-8">
        <img
          src="/brand/floral/floral-corner-br.png"
          alt=""
          aria-hidden="true"
          className="hidden md:block pointer-events-none select-none absolute bottom-0 right-0 w-52 opacity-20"
        />
        <img
          src="/brand/floral/floral-corner-bl.png"
          alt=""
          aria-hidden="true"
          className="hidden md:block pointer-events-none select-none absolute bottom-0 left-0 w-52 opacity-20"
        />
        <div className="relative z-10 mx-auto max-w-7xl px-4 md:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8 pb-10 border-b border-[#D9AD7C]/25">
            {/* Brand + Newsletter */}
            <div className="lg:col-span-2 space-y-4">
              <div className="inline-block">
                <MeskLogo src={settings?.logoUrl} variant="compact" tone="light" size="md" />
              </div>
              <p className="text-sm text-[#F6EBDD]/85 leading-relaxed max-w-md">
                تفاصيل مختارة بعناية مستوحاة من التراث المصري والعمارة الأندلسية لترافق يومكِ بكل سكينة وأناقة.
              </p>
              <form onSubmit={handleNewsletter} className="flex w-full gap-2 max-w-md">
                <label htmlFor="newsletter-email" className="sr-only">البريد الإلكتروني للنشرة</label>
                <input
                  id="newsletter-email"
                  type="email"
                  required
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="أدخلي بريدكِ الإلكتروني لجديد مِسك"
                  className="flex-1 min-w-0 bg-[#FFF9F1]/10 border border-[#D9AD7C]/40 px-3 py-2 text-sm text-[#FFF9F1] placeholder:text-[#F6EBDD]/55 focus:outline-none focus:border-[#D9AD7C]"
                />
                <button
                  type="submit"
                  disabled={newsletterBusy}
                  className="bg-[#D9AD7C] text-[#2A0D16] px-4 py-2 text-sm font-medium hover:bg-[#B68B56] hover:text-[#FFF9F1] transition-colors whitespace-nowrap shrink-0"
                >
                  اشتراك
                </button>
              </form>
            </div>

            {/* Column 1: About Mesk */}
            <div>
              <h4 className="font-display text-sm font-semibold text-[#D9AD7C] mb-3">عن مِسك</h4>
              <ul className="space-y-2 text-sm text-[#F6EBDD]/85">
                <li>
                  <a href="/our-story" onClick={(e) => { e.preventDefault(); navigate('/our-story'); }} className="hover:text-[#D9AD7C]">
                    قصتنا
                  </a>
                </li>
                <li>
                  <a href="/shop" onClick={(e) => { e.preventDefault(); navigate('/shop'); }} className="hover:text-[#D9AD7C]">
                    جميع المنتجات
                  </a>
                </li>
                <li>
                  <a href="/category/special-offers" onClick={(e) => { e.preventDefault(); navigate('/category/special-offers'); }} className="hover:text-[#D9AD7C]">
                    عروض مِسك الخاصة
                  </a>
                </li>
                <li>
                  <a href="/track-order" onClick={(e) => { e.preventDefault(); navigate('/track-order'); }} className="hover:text-[#D9AD7C]">
                    متابعة طلبك
                  </a>
                </li>
              </ul>
            </div>

            {/* Column 2: Customer Service */}
            <div>
              <h4 className="font-display text-sm font-semibold text-[#D9AD7C] mb-3">خدمة العملاء</h4>
              <ul className="space-y-2 text-sm text-[#F6EBDD]/85">
                <li>
                  <a href="/contact" onClick={(e) => { e.preventDefault(); navigate('/contact'); }} className="hover:text-[#D9AD7C]">
                    تواصل معنا والأسئلة الشائعة
                  </a>
                </li>
                <li>
                  <a href="/shipping-policy" onClick={(e) => { e.preventDefault(); navigate('/shipping-policy'); }} className="hover:text-[#D9AD7C]">
                    سياسة الشحن والتوصيل
                  </a>
                </li>
                <li>
                  <a href="/privacy-policy" onClick={(e) => { e.preventDefault(); navigate('/privacy-policy'); }} className="hover:text-[#D9AD7C]">
                    سياسة الخصوصية
                  </a>
                </li>
                <li>
                  <a href="/terms" onClick={(e) => { e.preventDefault(); navigate('/terms'); }} className="hover:text-[#D9AD7C]">
                    الشروط والأحكام
                  </a>
                </li>
              </ul>
            </div>

            {/* Column 3: Follow & Contact */}
            <div>
              <h4 className="font-display text-sm font-semibold text-[#D9AD7C] mb-3">تابعينا وتواصلي</h4>
              <ul className="space-y-2 text-sm text-[#F6EBDD]/85">
                {[
                  { label: 'Facebook', url: settings?.facebookUrl },
                  { label: 'Instagram', url: settings?.instagramUrl },
                  { label: 'TikTok', url: settings?.tiktokUrl },
                  { label: 'Pinterest', url: settings?.pinterestUrl },
                  { label: 'Messenger', url: settings?.messengerUrl },
                ].map((s) => (
                  <li key={s.label}>
                    {s.url ? (
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-[#D9AD7C]"
                      >
                        {s.label}
                      </a>
                    ) : (
                      <a
                        href="/contact"
                        onClick={(e) => { e.preventDefault(); navigate('/contact'); }}
                        className="text-[#F6EBDD]/60 hover:text-[#D9AD7C]"
                      >
                        {s.label} (متاح عبر صفحة التواصل)
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#F6EBDD]/70">
            <p>© {new Date().getFullYear()} MESK | مِسك — جميع الحقوق محفوظة.</p>
            <div className="flex items-center gap-4">
              <a
                href="/admin"
                onClick={(e) => { e.preventDefault(); navigate('/admin'); }}
                className="hover:text-[#D9AD7C] transition-colors"
              >
                لوحة الإدارة
              </a>
            </div>
          </div>
        </div>
      </footer>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-[#2A0D16]/50" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 w-80 max-w-[85vw] bg-[#FFF9F1] h-full overflow-y-auto p-5 shadow-2xl border-l border-[#D9AD7C]/40">
            <div className="flex items-center justify-between pb-4 border-b border-[#D9AD7C]/30">
              <MeskLogo src={settings?.logoUrl} variant="compact" tone="dark" size="sm" />
              <button
                type="button"
                aria-label="إغلاق القائمة"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-10 w-10 items-center justify-center text-[#581526]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-4 space-y-1 text-sm">
              <button type="button" onClick={() => navigate('/')} className="block w-full text-right px-3 py-2.5 font-medium hover:bg-[#F6EBDD]">الرئيسية</button>
              <button type="button" onClick={() => navigate('/shop')} className="block w-full text-right px-3 py-2.5 font-medium hover:bg-[#F6EBDD]">كل المنتجات</button>
              <button type="button" onClick={() => navigate('/track-order')} className="block w-full text-right px-3 py-2.5 font-medium text-[#581526] hover:bg-[#F6EBDD]">متابعة طلبك</button>
              <button type="button" onClick={() => navigate('/our-story')} className="block w-full text-right px-3 py-2.5 font-medium hover:bg-[#F6EBDD]">قصتنا</button>
              <div className="pt-3 mt-3 border-t border-[#D9AD7C]/30">
                <p className="px-3 pb-2 text-xs font-semibold text-[#6C4B55]">أقسام المنتجات</p>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => navigate(`/category/${encodeURIComponent(c.slug)}`)}
                    className="block w-full text-right px-3 py-2 text-[#2A0D16] hover:bg-[#F6EBDD]"
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </nav>
          </aside>
        </div>
      )}

      {/* Frosted Glass Search Overlay */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4 bg-[#2A0D16]/45 backdrop-blur-xs">
          <div className="w-full max-w-xl mesk-glass p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-[#581526]">ابحثي في عالم مِسك</h2>
              <button
                type="button"
                aria-label="إغلاق البحث"
                onClick={() => setSearchOpen(false)}
                className="p-2 text-[#581526] hover:bg-[#581526]/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSearchSubmit} className="flex gap-2">
              <label htmlFor="global-search-input" className="sr-only">كلمة البحث</label>
              <input
                id="global-search-input"
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحثي باسم المنتج، الفئة، أو رمز SKU..."
                className="flex-1 bg-[#FFF9F1] border border-[#D9AD7C]/60 px-4 py-3 text-sm focus:outline-none focus:border-[#581526]"
              />
              <button
                type="submit"
                className="bg-[#581526] text-[#FFF9F1] px-6 py-3 text-sm font-medium hover:bg-[#3E1020] whitespace-nowrap shrink-0"
              >
                بحث
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Frosted Glass Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-[#2A0D16]/45" onClick={() => setCartOpen(false)} />
          <aside className="relative z-10 w-full max-w-md mesk-glass h-full flex flex-col shadow-2xl border-r border-[#D9AD7C]/50">
            <div className="flex items-center justify-between p-5 border-b border-[#D9AD7C]/35">
              <h2 className="font-display text-lg font-semibold text-[#581526]">
                حقيبة التسوق ({cartCount})
              </h2>
              <button
                type="button"
                aria-label="إغلاق حقيبة التسوق"
                onClick={() => setCartOpen(false)}
                className="flex h-10 w-10 items-center justify-center text-[#581526] hover:bg-[#581526]/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {cart.length === 0 ? (
                <div className="py-16 text-center space-y-4">
                  <IznikDivider tone="blue" />
                  <p className="font-display text-base text-[#581526]">حقيبتكِ فارغة حاليًا</p>
                  <p className="text-sm text-[#6C4B55]">اختاري ما يشبهكِ من شالات وإسدالات وعطور مِسك.</p>
                  <button
                    type="button"
                    onClick={() => { setCartOpen(false); navigate('/shop'); }}
                    className="bg-[#581526] text-[#FFF9F1] px-6 py-2.5 text-sm font-medium hover:bg-[#3E1020]"
                  >
                    تصفحي المنتجات
                  </button>
                </div>
              ) : (
                cart.map((item) => {
                  const key = getCartItemKey(item);
                  return (
                    <div key={key} className="flex gap-3 bg-[#FFF9F1] p-3 border border-[#D9AD7C]/35">
                      <img
                        src={item.image}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="h-20 w-16 object-cover border border-[#D9AD7C]/35 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <h3 className="font-display text-sm font-medium text-[#2A0D16] line-clamp-1">
                          {item.name}
                        </h3>
                        {(item.selectedColor || item.selectedSize) && (
                          <p className="text-xs text-[#6C4B55] mt-0.5">
                            {[item.selectedColor, item.selectedSize].filter(Boolean).join(' · ')}
                          </p>
                        )}
                        <p className="text-sm font-semibold text-[#581526] mt-1 tabular-nums">
                          {formatEgp(item.unitPrice)}
                        </p>
                        <div className="mt-2 flex items-center justify-between">
                          <div className="inline-flex items-center border border-[#D9AD7C]/50">
                            <button
                              type="button"
                              aria-label={`تقليل كمية ${item.name}`}
                              onClick={() => updateCartQty(key, item.quantity - 1)}
                              className="p-1.5 hover:bg-[#F6EBDD]"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="px-3 text-xs font-medium tabular-nums">{item.quantity}</span>
                            <button
                              type="button"
                              aria-label={`زيادة كمية ${item.name}`}
                              onClick={() => updateCartQty(key, item.quantity + 1)}
                              className="p-1.5 hover:bg-[#F6EBDD]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            aria-label={`حذف ${item.name}`}
                            onClick={() => removeFromCart(key)}
                            className="p-1.5 text-[#B85C55] hover:bg-[#B85C55]/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-5 border-t border-[#D9AD7C]/40 bg-[#FFF9F1] space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-[#6C4B55]">المجموع الفرعي</span>
                  <span className="font-display text-base font-semibold text-[#581526] tabular-nums">
                    {formatEgp(cartSubtotal)}
                  </span>
                </div>
                <p className="text-xs text-[#6C4B55]">تُحسب تكلفة الشحن عند اختيار المحافظة في صفحة إتمام الطلب.</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => { setCartOpen(false); navigate('/cart'); }}
                    className="border border-[#581526] text-[#581526] py-2.5 text-sm font-medium hover:bg-[#581526]/5"
                  >
                    عرض الحقيبة
                  </button>
                  <button
                    type="button"
                    onClick={() => { setCartOpen(false); navigate('/checkout'); }}
                    className="bg-[#581526] text-[#FFF9F1] py-2.5 text-sm font-medium hover:bg-[#3E1020]"
                  >
                    إتمام الطلب
                  </button>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Frosted Glass Wishlist Drawer */}
      {wishlistOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-[#2A0D16]/45" onClick={() => setWishlistOpen(false)} />
          <aside className="relative z-10 w-full max-w-md mesk-glass h-full flex flex-col shadow-2xl border-r border-[#D9AD7C]/50">
            <div className="flex items-center justify-between p-5 border-b border-[#D9AD7C]/35">
              <h2 className="font-display text-lg font-semibold text-[#581526]">
                المفضلة ({wishlistIds.length})
              </h2>
              <button
                type="button"
                aria-label="إغلاق المفضلة"
                onClick={() => setWishlistOpen(false)}
                className="flex h-10 w-10 items-center justify-center text-[#581526] hover:bg-[#581526]/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {wishlistProducts.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <p className="font-display text-base text-[#581526]">قائمة المفضلة فارغة</p>
                  <p className="text-sm text-[#6C4B55]">احفظي القطع التي تلهمكِ للعودة إليها بسهولة.</p>
                </div>
              ) : (
                wishlistProducts.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 bg-[#FFF9F1] p-3 border border-[#D9AD7C]/35">
                    <img
                      src={p.primaryImage}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="h-16 w-14 object-cover border border-[#D9AD7C]/35"
                    />
                    <div className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => { setWishlistOpen(false); navigate(`/product/${encodeURIComponent(p.slug)}`); }}
                        className="text-right font-display text-sm font-medium text-[#2A0D16] hover:text-[#581526] line-clamp-1"
                      >
                        {p.name}
                      </button>
                      <p className="text-xs font-semibold text-[#581526] mt-1 tabular-nums">
                        {formatEgp(p.discountPrice ?? p.price)}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`إزالة ${p.name} من المفضلة`}
                      onClick={() => toggleWishlist(p.id)}
                      className="p-2 text-[#B85C55] hover:bg-[#B85C55]/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 left-5 z-50 px-5 py-3 text-sm font-medium shadow-xl border ${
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
