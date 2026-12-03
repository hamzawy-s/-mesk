import React, { useEffect, useState } from 'react';
import { Heart, Minus, Plus, ShoppingBag, Star, ZoomIn, X } from 'lucide-react';
import type { Product, Review } from '../../shared/types';
import { formatEgp } from '../../shared/rules';
import { useMesk } from '../../context/MeskContext';
import { MeskArch } from '../../components/MeskArch';
import { ProductCard } from '../../components/ProductCard';

export const ProductDetailPage: React.FC<{ slug: string }> = ({ slug }) => {
  const { navigate, addToCart, wishlistIds, toggleWishlist, showToast, customerToken } = useMesk();
  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeImage, setActiveImage] = useState('');
  const [zoomOpen, setZoomOpen] = useState(false);
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [qty, setQty] = useState(1);

  // Verified review form
  const [revOrderNo, setRevOrderNo] = useState('');
  const [revPhone, setRevPhone] = useState('');
  const [revName, setRevName] = useState('');
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState('');
  const [revBusy, setRevBusy] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/products/${encodeURIComponent(slug)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'المنتج غير موجود');
        setProduct(d.product);
        setRelated(d.related || []);
        setReviews(d.reviews || []);
        setActiveImage(d.product.primaryImage);
        setSelectedColor(d.product.colors?.[0] || '');
        setSelectedSize(d.product.sizes?.[0] || '');
        setQty(1);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'تعذر تحميل المنتج'))
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 md:px-8 py-12 grid grid-cols-1 lg:grid-cols-2 gap-10">
        <div className="h-[520px] bg-[#FFF9F1] animate-pulse border border-[#D9AD7C]/30" />
        <div className="h-[420px] bg-[#FFF9F1] animate-pulse border border-[#D9AD7C]/30" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl text-[#581526]">تعذر العثور على المنتج</h1>
        <p className="text-sm text-[#6C4B55]">{error}</p>
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="bg-[#581526] text-[#FFF9F1] px-6 py-2.5 text-sm font-medium"
        >
          العودة للمتجر
        </button>
      </div>
    );
  }

  const netAvailable = Math.max(0, product.availableQty - product.reservedQty);
  const isOut = netAvailable <= 0;
  const isWishlisted = wishlistIds.includes(product.id);
  const effectivePrice = product.discountPrice ?? product.price;
  const discountPct =
    product.discountPrice !== null && product.price > 0
      ? Math.round(((product.price - product.discountPrice) / product.price) * 100)
      : 0;

  const gallery =
    product.images.length > 0
      ? product.images
      : [{ id: 'main', productId: product.id, url: product.primaryImage, altText: product.name, sortOrder: 0, isPrimary: true }];

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRevBusy(true);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(customerToken ? { Authorization: `Bearer ${customerToken}` } : {}) },
        body: JSON.stringify({
          productId: product.id,
          orderNumber: revOrderNo,
          phone: revPhone,
          customerDisplayName: revName,
          rating: revRating,
          comment: revComment,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'تعذر إرسال التقييم');
      showToast(d.message);
      setRevOrderNo('');
      setRevPhone('');
      setRevName('');
      setRevComment('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطأ في إرسال التقييم', 'error');
    } finally {
      setRevBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 md:px-8 py-8 md:py-12">
      {/* Breadcrumbs */}
      <nav aria-label="مسار التنقل" className="mb-6 flex flex-wrap items-center gap-2 text-xs text-[#6C4B55]">
        <a href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }} className="hover:text-[#581526]">الرئيسية</a>
        <span>/</span>
        {product.categorySlug && (
          <>
            <a
              href={`/category/${encodeURIComponent(product.categorySlug)}`}
              onClick={(e) => { e.preventDefault(); navigate(`/category/${encodeURIComponent(product.categorySlug!)}`); }}
              className="hover:text-[#581526]"
            >
              {product.categoryName}
            </a>
            <span>/</span>
          </>
        )}
        <span className="text-[#581526] font-medium">{product.name}</span>
      </nav>

      {/* Main Split: Sticky Gallery & Contiguous Purchase Module */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left/Start Gallery */}
        <div className="lg:col-span-6 space-y-4">
          <div className="relative bg-[#FFF9F1] p-4 border border-[#D9AD7C]/40">
            <MeskArch
              variant={product.archStyle || 'horseshoe'}
              src={activeImage || product.primaryImage}
              alt={product.name}
              aspectRatio="3/4"
            />
            <button
              type="button"
              aria-label="تكبير صورة المنتج"
              onClick={() => setZoomOpen(true)}
              className="absolute bottom-6 left-6 z-30 flex h-10 w-10 items-center justify-center bg-[#FFF9F1]/90 border border-[#D9AD7C]/50 text-[#581526] hover:bg-[#581526] hover:text-[#FFF9F1]"
            >
              <ZoomIn className="h-4.5 w-4.5" />
            </button>
          </div>

          {gallery.length > 1 && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {gallery.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImage(img.url)}
                  className={`h-20 w-16 shrink-0 border-2 overflow-hidden ${
                    activeImage === img.url ? 'border-[#581526]' : 'border-[#D9AD7C]/40'
                  }`}
                >
                  <img src={img.url} alt={img.altText || product.name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right/End Purchase Module */}
        <div className="lg:col-span-6 bg-[#FFF9F1] border border-[#D9AD7C]/40 p-6 md:p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-[#6C4B55]">
              <span>{product.categoryName}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">SKU: {product.sku}</span>
            </div>
            <h1 className="font-display text-2xl md:text-3xl font-semibold text-[#2A0D16]">{product.name}</h1>

            <div className="flex items-baseline gap-3 pt-1">
              <span className="font-display text-2xl md:text-3xl font-semibold text-[#581526] tabular-nums">
                {formatEgp(effectivePrice)}
              </span>
              {product.discountPrice !== null && (
                <>
                  <span className="text-base text-[#6C4B55] line-through tabular-nums">
                    {formatEgp(product.price)}
                  </span>
                  <span className="text-xs font-medium text-[#B85C55]">وفر {discountPct}%</span>
                </>
              )}
            </div>

            <p className={`text-sm font-medium ${isOut ? 'text-[#B85C55]' : 'text-[#244D52]'}`}>
              {isOut
                ? 'نفد من المخزون حاليًا'
                : netAvailable <= product.lowStockThreshold
                  ? `متوفر بكمية محدودة (${netAvailable} قطعة متبقية)`
                  : `متوفر وجاهز للشحن (${netAvailable} قطعة)`}
            </p>
          </div>

          <p className="text-sm md:text-base leading-relaxed text-[#2A0D16]/90">{product.description}</p>

          {/* Options: Color */}
          {product.colors.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#581526]">اللون / الإصدار المختار: {selectedColor}</p>
              <div className="flex flex-wrap gap-2">
                {product.colors.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSelectedColor(c)}
                    className={`px-3.5 py-2 text-xs font-medium border transition-colors ${
                      selectedColor === c
                        ? 'bg-[#581526] text-[#FFF9F1] border-[#581526]'
                        : 'bg-[#F6EBDD]/50 text-[#2A0D16] border-[#D9AD7C]/50 hover:border-[#581526]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Options: Size */}
          {product.sizes.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#581526]">المقاس / الحجم: {selectedSize}</p>
              <div className="flex flex-wrap gap-2">
                {product.sizes.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSelectedSize(s)}
                    className={`px-3.5 py-2 text-xs font-medium border transition-colors ${
                      selectedSize === s
                        ? 'bg-[#581526] text-[#FFF9F1] border-[#581526]'
                        : 'bg-[#F6EBDD]/50 text-[#2A0D16] border-[#D9AD7C]/50 hover:border-[#581526]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quantity & Actions */}
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center border border-[#D9AD7C]/60 bg-[#F6EBDD]/40">
              <button
                type="button"
                aria-label="تقليل الكمية"
                disabled={isOut || qty <= 1}
                onClick={() => setQty((n) => Math.max(1, n - 1))}
                className="p-3 hover:bg-[#E9C9BD]/40 disabled:opacity-40"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="px-4 text-sm font-semibold tabular-nums">{qty}</span>
              <button
                type="button"
                aria-label="زيادة الكمية"
                disabled={isOut || qty >= netAvailable}
                onClick={() => setQty((n) => Math.min(netAvailable, n + 1))}
                className="p-3 hover:bg-[#E9C9BD]/40 disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={isOut}
              onClick={() => addToCart(product, qty, selectedColor, selectedSize)}
              className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 bg-[#581526] text-[#FFF9F1] py-3.5 px-6 text-sm md:text-base font-medium hover:bg-[#3E1020] disabled:bg-[#E9C9BD]/50 disabled:text-[#6C4B55] transition-colors"
            >
              <ShoppingBag className="h-4.5 w-4.5" />
              <span>{isOut ? 'نفد من المخزون' : 'أضيفي إلى الحقيبة'}</span>
            </button>

            <button
              type="button"
              aria-label={isWishlisted ? 'إزالة من المفضلة' : 'حفظ في المفضلة'}
              onClick={() => toggleWishlist(product.id)}
              className="flex h-12 w-12 items-center justify-center border border-[#D9AD7C]/60 text-[#581526] hover:bg-[#581526] hover:text-[#FFF9F1] transition-colors"
            >
              <Heart className="h-5 w-5" fill={isWishlisted ? 'currentColor' : 'none'} />
            </button>
          </div>

          {/* Bundle Items */}
          {product.isBundle && product.bundleItems && product.bundleItems.length > 0 && (
            <div className="pt-4 border-t border-[#D9AD7C]/30 space-y-2">
              <h2 className="font-display text-sm font-semibold text-[#581526]">محتويات الباقة</h2>
              <ul className="space-y-1 text-sm text-[#2A0D16]">
                {product.bundleItems.map((bi, idx) => (
                  <li key={idx}>• {bi.productName} (الكمية: {bi.qty})</li>
                ))}
              </ul>
            </div>
          )}

          {/* Product Specifications */}
          {Object.keys(product.specifications).length > 0 && (
            <div className="pt-4 border-t border-[#D9AD7C]/30 space-y-2">
              <h2 className="font-display text-sm font-semibold text-[#581526]">تفاصيل ومواصفات القطعة</h2>
              <dl className="divide-y divide-[#D9AD7C]/20 text-sm">
                {Object.entries(product.specifications).map(([k, v]) => (
                  <div key={k} className="py-2 flex justify-between gap-4">
                    <dt className="text-[#6C4B55]">{k}</dt>
                    <dd className="font-medium text-[#2A0D16] text-left">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {/* Shipping Note */}
          <div className="bg-[#F6EBDD]/70 border border-[#D9AD7C]/40 p-4 text-xs md:text-sm text-[#2A0D16] space-y-1">
            <p className="font-semibold text-[#581526]">الشحن وطريقة الدفع</p>
            <p>{product.shippingNotes || 'الشحن متاح لجميع محافظات مصر خلال 2 إلى 7 أيام عمل.'}</p>
            <p className="text-[#6C4B55]">يتم استكمال ترتيب الدفع عبر ماسنجر الرسمي لمِسك بعد تسجيل الطلب.</p>
          </div>
        </div>
      </div>

      {/* Product Reviews + Verified Purchase Review Form */}
      <section className="mt-14 pt-10 border-t border-[#D9AD7C]/35 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#581526]">آراء العميلات ({reviews.length})</h2>
          {reviews.length === 0 ? (
            <p className="text-sm text-[#6C4B55] bg-[#FFF9F1] border border-[#D9AD7C]/35 p-5">
              لا توجد مراجعات منشورة لهذا المنتج بعد.
            </p>
          ) : (
            <div className="space-y-3">
              {reviews.map((r) => (
                <div key={r.id} className="bg-[#FFF9F1] border border-[#D9AD7C]/35 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm text-[#581526]">{r.customerDisplayName}</span>
                    <div className="flex items-center gap-0.5 text-[#B68B56]">
                      {Array.from({ length: r.rating }).map((_, i) => (
                        <Star key={i} className="h-3.5 w-3.5 fill-current" />
                      ))}
                    </div>
                  </div>
                  <p className="text-sm text-[#2A0D16]">{r.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleReviewSubmit} className="lg:col-span-5 bg-[#FFF9F1] border border-[#D9AD7C]/40 p-6 space-y-3">
          <h3 className="font-display text-base font-semibold text-[#581526]">أضيفي تقييمكِ (للمشتريات المؤكدة)</h3>
          <p className="text-xs text-[#6C4B55]">يُراجع التقييم من الإدارة قبل النشر للتأكد من أصالة التجربة.</p>
          <input
            type="text"
            required
            value={revOrderNo}
            onChange={(e) => setRevOrderNo(e.target.value)}
            placeholder="رقم الطلب (مثال: MESK-2026-000001)"
            className="w-full border border-[#D9AD7C]/50 bg-[#F6EBDD]/40 px-3 py-2 text-sm"
          />
          <input
            type="tel"
            required
            value={revPhone}
            onChange={(e) => setRevPhone(e.target.value)}
            placeholder="رقم الهاتف المستخدم في الطلب"
            className="w-full border border-[#D9AD7C]/50 bg-[#F6EBDD]/40 px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            value={revName}
            onChange={(e) => setRevName(e.target.value)}
            placeholder="اسم العرض (مثال: سارة م.)"
            className="w-full border border-[#D9AD7C]/50 bg-[#F6EBDD]/40 px-3 py-2 text-sm"
          />
          <select
            aria-label="التقييم"
            value={revRating}
            onChange={(e) => setRevRating(Number(e.target.value))}
            className="w-full border border-[#D9AD7C]/50 bg-[#F6EBDD]/40 px-3 py-2 text-sm"
          >
            <option value={5}>5 نجوم — ممتاز</option>
            <option value={4}>4 نجوم — جيد جدًا</option>
            <option value={3}>3 نجوم — جيد</option>
            <option value={2}>2 نجمتان</option>
            <option value={1}>1 نجمة</option>
          </select>
          <textarea
            required
            rows={3}
            value={revComment}
            onChange={(e) => setRevComment(e.target.value)}
            placeholder="اكتبي تجربتكِ مع القطعة..."
            className="w-full border border-[#D9AD7C]/50 bg-[#F6EBDD]/40 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={revBusy}
            className="w-full bg-[#581526] text-[#FFF9F1] py-2.5 text-sm font-medium hover:bg-[#3E1020]"
          >
            {revBusy ? 'جاري الإرسال...' : 'إرسال التقييم للمراجعة'}
          </button>
        </form>
      </section>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="mt-14 pt-10 border-t border-[#D9AD7C]/35">
          <h2 className="font-display text-2xl font-semibold text-[#581526] mb-6">قطع قد تعجبكِ أيضًا</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Zoom Modal */}
      {zoomOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A0D16]/80 p-4" onClick={() => setZoomOpen(false)}>
          <button
            type="button"
            aria-label="إغلاق التكبير"
            onClick={() => setZoomOpen(false)}
            className="absolute top-5 left-5 p-2 bg-[#FFF9F1] text-[#581526]"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={activeImage || product.primaryImage}
            alt={product.name}
            referrerPolicy="no-referrer"
            className="max-h-[88vh] max-w-full object-contain border-2 border-[#D9AD7C]"
          />
        </div>
      )}
    </div>
  );
};
