import React, { useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { useMesk } from '../../context/MeskContext';
import { MeskArch } from '../../components/MeskArch';
import { ProductCard } from '../../components/ProductCard';
import { IznikDivider } from '../../components/IznikOrnament';
import { MeskCrystalGlassLine } from '../../components/MeskCrystalGlassLine';
import { MeskLogo } from '../../components/MeskLogo';

export const HomePage: React.FC = () => {
  const { bootstrap, loadingBootstrap, bootstrapError, reloadBootstrap, navigate } = useMesk();
  const [slideIdx, setSlideIdx] = useState(0);
  const [showAllCats, setShowAllCats] = useState(false);
  const [featuredLimit, setFeaturedLimit] = useState(8);

  if (loadingBootstrap) {
    return (
      <div className="mx-auto max-w-7xl px-4 md:px-8 py-12 space-y-10">
        <div className="h-[460px] bg-[#E9C9BD]/30 animate-pulse border border-[#D9AD7C]/30" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-80 bg-[#FFF9F1] animate-pulse border border-[#D9AD7C]/30" />
          ))}
        </div>
      </div>
    );
  }

  if (bootstrapError || !bootstrap) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center space-y-4">
        <p className="font-display text-xl text-[#581526]">تعذر تحميل واجهة المتجر</p>
        <p className="text-sm text-[#6C4B55]">{bootstrapError}</p>
        <button
          type="button"
          onClick={reloadBootstrap}
          className="bg-[#581526] text-[#FFF9F1] px-6 py-2.5 text-sm font-medium"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  const {
    settings,
    banners,
    categories,
    featuredProducts,
    newArrivals,
    bestSellers,
    specialOffers,
    approvedReviews,
  } = bootstrap;

  const activeBanner = banners[slideIdx % Math.max(1, banners.length)];
  const visibleCategories = showAllCats ? categories : categories.slice(0, 8);
  const visibleFeatured = featuredProducts.slice(0, featuredLimit);

  return (
    <div>
      {/* 1. Warm Ivory Andalusian Hero Banner with Watercolor Floral Corners & Architectural Arch */}
      {activeBanner && (
        <section className="relative overflow-hidden bg-[#FFF9F1] mesk-plaster-bg">

          {/* Transparent Watercolor Floral Frame Corners (Never overlapping headlines or arch) */}
          <img
            src="/brand/floral/floral-corner-tr.png"
            alt=""
            aria-hidden="true"
            className="hidden md:block pointer-events-none select-none absolute top-1 right-0 w-40 lg:w-60 opacity-80"
          />
          <img
            src="/brand/floral/floral-corner-bl.png"
            alt=""
            aria-hidden="true"
            className="hidden md:block pointer-events-none select-none absolute bottom-1 left-0 w-40 lg:w-56 opacity-80"
          />

          <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 md:px-10 py-10 md:py-14 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              {/* Right Column (RTL Start): Bold Burgundy Headlines & Crisp CTAs */}
              <div className="lg:col-span-6 space-y-5 text-right md:pr-4">
                <div className="inline-flex items-center gap-2 border border-[#234A78]/30 bg-[#F6EBDD]/80 px-3 py-1 text-xs md:text-sm font-medium text-[#234A78]">
                  <span className="h-1.5 w-1.5 rotate-45 bg-[#234A78]" aria-hidden="true" />
                  <span>مِسك · عمارة أندلسية وتراث مصري</span>
                </div>

                <h1 className="font-display text-3xl sm:text-4xl lg:text-[46px] font-semibold leading-tight text-[#581526]">
                  {activeBanner.title}
                </h1>

                <p className="text-sm md:text-base leading-relaxed text-[#4D2934] max-w-xl">
                  {activeBanner.subtitle}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <a
                    href={activeBanner.ctaPrimaryLink || '/shop'}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(activeBanner.ctaPrimaryLink || '/shop');
                    }}
                    className="inline-flex items-center gap-2 bg-[#581526] text-[#FFF9F1] px-6 py-3 text-sm md:text-base font-semibold hover:bg-[#3E1020] transition-colors whitespace-nowrap shrink-0 shadow-xs"
                  >
                    <span>{activeBanner.ctaPrimaryText || 'اكتشفي المجموعة'}</span>
                    <ArrowLeft className="h-4 w-4" />
                  </a>
                  {activeBanner.ctaSecondaryText && (
                    <a
                      href={activeBanner.ctaSecondaryLink || '/shop'}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(activeBanner.ctaSecondaryLink || '/shop');
                      }}
                      className="inline-flex items-center gap-2 border border-[#581526] text-[#581526] bg-[#FFF9F1]/80 px-6 py-3 text-sm md:text-base font-medium hover:bg-[#581526]/8 transition-colors whitespace-nowrap shrink-0"
                    >
                      {activeBanner.ctaSecondaryText}
                    </a>
                  )}
                </div>

                {banners.length > 1 && (
                  <div className="pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="الشريحة السابقة"
                      onClick={() => setSlideIdx((i) => (i - 1 + banners.length) % banners.length)}
                      className="flex h-9 w-9 items-center justify-center bg-[#F6EBDD] text-[#581526] border border-[#D9AD7C]/70 hover:bg-[#581526] hover:text-[#FFF9F1] transition-colors"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="الشريحة التالية"
                      onClick={() => setSlideIdx((i) => (i + 1) % banners.length)}
                      className="flex h-9 w-9 items-center justify-center bg-[#F6EBDD] text-[#581526] border border-[#D9AD7C]/70 hover:bg-[#581526] hover:text-[#FFF9F1] transition-colors"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Left Column (RTL End): Large Andalusian Architectural Arch Showcase */}
              <div className="lg:col-span-6">
                <div className="max-w-[380px] sm:max-w-[420px] mx-auto bg-[#F6EBDD] p-3 border border-[#D9AD7C]/65 shadow-md">
                  <MeskArch
                    variant="horseshoe"
                    src={activeBanner.desktopImage || activeBanner.mobileImage}
                    alt={activeBanner.title}
                    aspectRatio="4/5"
                    frameColor="#B68B56"
                    accentColor="#234A78"
                    showOrnament
                  />
                </div>
              </div>
            </div>
          </div>

          <MeskCrystalGlassLine />
        </section>
      )}

      {/* 2. Shop by Category in Signature MESK ARCH Frames */}
      <section className="mx-auto max-w-7xl px-4 md:px-8 py-14 md:py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <img
              src="/brand/floral/floral-cluster-burgundy.png"
              alt=""
              aria-hidden="true"
              className="h-11 w-11 md:h-14 md:w-14 object-contain pointer-events-none select-none shrink-0"
            />
            <div>
              <h2 className="font-display text-2xl md:text-[32px] font-semibold text-[#581526]">
                تسوقي عبر نوافذ مِسك
              </h2>
              <p className="mt-1 text-sm text-[#6C4B55]">
                أقسام مختارة من الشالات والإسدالات والعطور والهدايا اليدوية
              </p>
            </div>
          </div>
          {categories.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllCats((v) => !v)}
              className="self-start md:self-auto text-sm font-medium text-[#234A78] hover:text-[#581526] border-b border-[#234A78]/40 pb-0.5 whitespace-nowrap shrink-0"
            >
              {showAllCats ? 'عرض الأقسام الرئيسية' : `عرض جميع الأقسام (${categories.length})`}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5 md:gap-6">
          {visibleCategories.map((cat) => (
            <a
              key={cat.id}
              href={`/category/${encodeURIComponent(cat.slug)}`}
              onClick={(e) => {
                e.preventDefault();
                navigate(`/category/${encodeURIComponent(cat.slug)}`);
              }}
              className="group block bg-[#FFF9F1] border border-[#D9AD7C]/30 p-3 transition-transform duration-200 hover:-translate-y-0.5"
            >
              <MeskArch
                variant={cat.archStyle || 'horseshoe'}
                src={cat.coverImage}
                alt={cat.name}
                aspectRatio="3/4"
              />
              <div className="mt-3 text-center">
                <h3 className="font-display text-sm md:text-base font-medium text-[#2A0D16] group-hover:text-[#581526]">
                  {cat.name}
                </h3>
                {cat.description && (
                  <p className="mt-1 text-xs text-[#6C4B55] line-clamp-1">{cat.description}</p>
                )}
              </div>
            </a>
          ))}
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 md:px-8">
        <MeskCrystalGlassLine />
      </div>

      {/* 3. Featured Products ("اختيارات مِسك") */}
      <section className="mx-auto max-w-7xl px-4 md:px-8 py-12 md:py-16">
        <div className="flex items-end justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <img
              src="/brand/floral/floral-cluster-peony.png"
              alt=""
              aria-hidden="true"
              className="h-11 w-11 md:h-14 md:w-14 object-contain pointer-events-none select-none shrink-0"
            />
            <div>
              <h2 className="font-display text-2xl md:text-[32px] font-semibold text-[#581526]">
                اختيارات مِسك
              </h2>
              <p className="mt-1 text-sm text-[#6C4B55]">قطع مختارة بعناية لتناسب ذوقكِ اليومي والمناسبات</p>
            </div>
          </div>
          <a
            href="/shop"
            onClick={(e) => { e.preventDefault(); navigate('/shop'); }}
            className="text-sm font-medium text-[#581526] hover:underline whitespace-nowrap shrink-0"
          >
            كل المنتجات
          </a>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
          {visibleFeatured.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>

        {featuredProducts.length > featuredLimit && (
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => setFeaturedLimit((n) => n + 4)}
              className="border border-[#581526] text-[#581526] px-7 py-2.5 text-sm font-medium hover:bg-[#581526] hover:text-[#FFF9F1] transition-colors"
            >
              عرض المزيد من الاختيارات
            </button>
          </div>
        )}
      </section>

      {/* 4. New Arrivals ("وصل حديثًا") */}
      {newArrivals.length > 0 && (
        <section className="bg-[#FFF9F1]/75 border-y border-[#D9AD7C]/30 py-12 md:py-16">
          <div className="mx-auto max-w-7xl px-4 md:px-8">
            <div className="flex items-end justify-between gap-4 mb-8">
              <div>
                <h2 className="font-display text-2xl md:text-[32px] font-semibold text-[#581526]">
                  وصل حديثًا
                </h2>
                <p className="mt-1 text-sm text-[#6C4B55]">أحدث ما أُضيف إلى مجموعات مِسك</p>
              </div>
              <a
                href="/shop?sort=newest"
                onClick={(e) => { e.preventDefault(); navigate('/shop?sort=newest'); }}
                className="text-sm font-medium text-[#234A78] hover:underline whitespace-nowrap shrink-0"
              >
                استكشفي الجديد
              </a>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
              {newArrivals.slice(0, 4).map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 5. Best Sellers ("الأكثر طلبًا") — strictly driven by real database order counts */}
      {bestSellers.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 md:px-8 py-12 md:py-16">
          <div className="mb-8">
            <h2 className="font-display text-2xl md:text-[32px] font-semibold text-[#581526]">
              الأكثر طلبًا
            </h2>
            <p className="mt-1 text-sm text-[#6C4B55]">القطع الأكثر اختيارًا بناءً على طلبات عميلاتنا الفعلية</p>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
            {bestSellers.slice(0, 4).map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* 6. Special Offers ("عروض مِسك") */}
      {specialOffers.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 md:px-8 py-12 md:py-16">
          <div className="flex items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-display text-2xl md:text-[32px] font-semibold text-[#581526]">
                عروض مِسك
              </h2>
              <p className="mt-1 text-sm text-[#6C4B55]">باقات هدايا وعروض حصرية بأسعار مميزة</p>
            </div>
            <a
              href="/category/special-offers"
              onClick={(e) => { e.preventDefault(); navigate('/category/special-offers'); }}
              className="text-sm font-medium text-[#581526] hover:underline whitespace-nowrap shrink-0"
            >
              جميع العروض
            </a>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
            {specialOffers.slice(0, 4).map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* 7. Mandatory Mesk Story Section ("حكاية مِسك") */}
      <MeskCrystalGlassLine />
      <section className="bg-[#3E1020] text-[#FFF9F1] py-14 md:py-20">
        <div className="mx-auto max-w-7xl px-4 md:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5">
              <div className="max-w-sm mx-auto bg-[#FFF9F1] p-3 border border-[#D9AD7C]/60">
                <MeskArch
                  variant="ogee"
                  src={settings.storyImage}
                  alt={settings.storyTitle}
                  aspectRatio="3/4"
                  frameColor="#D9AD7C"
                  accentColor="#234A78"
                />
              </div>
            </div>
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-block border border-[#D9AD7C]/70 p-2 bg-[#FFFFFF] shadow-lg">
                <MeskLogo src={settings.logoUrl} variant="full" tone="dark" size="sm" />
              </div>
              <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#D9AD7C]">
                {settings.storyTitle}
              </h2>
              <div className="space-y-3 text-sm md:text-base leading-relaxed text-[#F6EBDD]/90 whitespace-pre-line">
                {settings.storyBody}
              </div>
              <div className="pt-2">
                <a
                  href="/our-story"
                  onClick={(e) => { e.preventDefault(); navigate('/our-story'); }}
                  className="inline-flex items-center gap-2 bg-[#D9AD7C] text-[#2A0D16] px-6 py-3 text-sm font-semibold hover:bg-[#FFF9F1] transition-colors"
                >
                  <span>اكتشفي حكايتنا</span>
                  <ArrowLeft className="h-4 w-4" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Customer Reviews (Approved real reviews only) */}
      <section className="mx-auto max-w-7xl px-4 md:px-8 py-14">
        <div className="text-center max-w-xl mx-auto mb-8 space-y-2">
          <div className="inline-flex items-center justify-center gap-2.5">
            <img
              src="/brand/floral/floral-cluster-peony.png"
              alt=""
              aria-hidden="true"
              className="h-9 w-9 object-contain pointer-events-none select-none"
            />
            <h2 className="font-display text-2xl md:text-[30px] font-semibold text-[#581526]">
              تجارب عميلات مِسك
            </h2>
          </div>
          <IznikDivider tone="blue" />
        </div>

        {approvedReviews.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {approvedReviews.slice(0, 6).map((r) => (
              <div key={r.id} className="bg-[#FFF9F1] border border-[#D9AD7C]/40 p-5 space-y-3">
                <div className="flex items-center gap-1 text-[#B68B56]" aria-label={`تقييم ${r.rating} من 5`}>
                  {Array.from({ length: r.rating }).map((_, idx) => (
                    <Star key={idx} className="h-4 w-4 fill-current" />
                  ))}
                </div>
                <p className="text-sm text-[#2A0D16] leading-relaxed">{r.comment}</p>
                <div className="pt-2 border-t border-[#D9AD7C]/25 text-xs text-[#6C4B55] flex items-center justify-between">
                  <span className="font-medium text-[#581526]">{r.customerDisplayName}</span>
                  {r.productName && <span className="truncate max-w-[160px]">{r.productName}</span>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-[#FFF9F1] border border-[#D9AD7C]/35 p-8 text-center max-w-2xl mx-auto space-y-2">
            <p className="font-display text-base text-[#581526]">تقييمات موثقة من العميلات فقط</p>
            <p className="text-sm text-[#6C4B55]">
              تظهر هنا آراء عميلات مِسك بعد إتمام الطلب وتجربة المنتجات ومراجعة التقييم قبل النشر.
            </p>
          </div>
        )}
      </section>

      {/* 9. Social Media Section ("تابعينا") */}
      <section className="mx-auto max-w-7xl px-4 md:px-8 pb-14">
        <div className="bg-[#FFF9F1] border border-[#D9AD7C]/45 p-8 text-center space-y-4">
          <h2 className="font-display text-2xl font-semibold text-[#581526]">تابعينا</h2>
          <p className="text-sm text-[#6C4B55]">
            كوني قريبة من أحدث إطلالات مِسك وتفاصيلها اليومية عبر منصاتنا
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {[
              { name: 'Facebook', url: settings.facebookUrl },
              { name: 'Instagram', url: settings.instagramUrl },
              { name: 'TikTok', url: settings.tiktokUrl },
              { name: 'Pinterest', url: settings.pinterestUrl },
            ].map((s) =>
              s.url ? (
                <a
                  key={s.name}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-2.5 border border-[#581526]/30 text-sm font-medium text-[#581526] hover:bg-[#581526] hover:text-[#FFF9F1] transition-colors"
                >
                  {s.name}
                </a>
              ) : (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => navigate('/contact')}
                  className="px-5 py-2.5 border border-[#D9AD7C]/50 text-sm font-medium text-[#6C4B55] hover:border-[#581526] hover:text-[#581526] transition-colors"
                >
                  {s.name}
                </button>
              )
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
