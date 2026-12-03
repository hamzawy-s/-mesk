import React, { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useMesk } from '../../context/MeskContext';
import type { Product } from '../../shared/types';
import { ProductCard } from '../../components/ProductCard';
import { MeskArch } from '../../components/MeskArch';
import { IznikDivider } from '../../components/IznikOrnament';

interface CatalogPageProps {
  categorySlug?: string;
  initialQuery?: string;
}

export const CatalogPage: React.FC<CatalogPageProps> = ({ categorySlug, initialQuery = '' }) => {
  const { bootstrap, navigate } = useMesk();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState(categorySlug || '');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [onlyDiscounted, setOnlyDiscounted] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState('newest');

  useEffect(() => {
    setSelectedCategory(categorySlug || '');
  }, [categorySlug]);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (selectedCategory) params.set('category', selectedCategory);
    if (onlyAvailable) params.set('available', 'true');
    if (onlyDiscounted) params.set('discounted', 'true');
    if (minPrice) params.set('minPrice', minPrice);
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (sort) params.set('sort', sort);

    fetch(`/api/products?${params.toString()}`, { signal: controller.signal })
      .then((r) => r.json())
      .then((d) => setProducts(d.products || []))
      .catch(() => {})
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [query, selectedCategory, onlyAvailable, onlyDiscounted, minPrice, maxPrice, sort]);

  const categories = bootstrap?.categories || [];
  const activeCat = categories.find((c) => c.slug === selectedCategory);

  return (
    <div className="mx-auto max-w-7xl px-4 md:px-8 py-8 md:py-12">
      {/* Breadcrumbs */}
      <nav aria-label="مسار التنقل" className="mb-6 flex items-center gap-2 text-xs text-[#6C4B55]">
        <a href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }} className="hover:text-[#581526]">
          الرئيسية
        </a>
        <span>/</span>
        <span className="text-[#581526] font-medium">{activeCat ? activeCat.name : 'كل المنتجات'}</span>
      </nav>

      {/* Category Banner or Catalog Title */}
      {activeCat ? (
        <div className="mb-8 bg-[#FFF9F1] border border-[#D9AD7C]/40 p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-3 max-w-[180px] mx-auto w-full">
            <MeskArch variant={activeCat.archStyle} src={activeCat.coverImage} alt={activeCat.name} aspectRatio="3/4" />
          </div>
          <div className="md:col-span-9 space-y-2">
            <h1 className="font-display text-2xl md:text-3xl font-semibold text-[#581526]">{activeCat.name}</h1>
            <p className="text-sm md:text-base text-[#6C4B55] leading-relaxed">{activeCat.description}</p>
          </div>
        </div>
      ) : (
        <div className="mb-8">
          <h1 className="font-display text-2xl md:text-3xl font-semibold text-[#581526]">
            {query ? `نتائج البحث: "${query}"` : 'جميع منتجات مِسك'}
          </h1>
          <p className="mt-1 text-sm text-[#6C4B55]">تصفحي مجموعاتنا المختارة وصفيها حسب القسم أو السعر</p>
        </div>
      )}

      {/* Filter & Sort Toolbar */}
      <div className="mb-8 bg-[#FFF9F1] border border-[#D9AD7C]/40 p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-sm font-medium text-[#581526]">
            <SlidersHorizontal className="h-4 w-4" />
            <span>تصفية</span>
          </div>

          <input
            type="text"
            aria-label="بحث داخل الكتالوج"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحثي بالاسم أو الرمز..."
            className="flex-1 min-w-[200px] bg-[#F6EBDD]/50 border border-[#D9AD7C]/50 px-3 py-2 text-sm focus:outline-none focus:border-[#581526]"
          />

          <select
            aria-label="تصفية حسب القسم"
            value={selectedCategory}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedCategory(val);
              navigate(val ? `/category/${encodeURIComponent(val)}` : '/shop');
            }}
            className="bg-[#F6EBDD]/50 border border-[#D9AD7C]/50 px-3 py-2 text-sm focus:outline-none focus:border-[#581526]"
          >
            <option value="">كل الأقسام</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>{c.name}</option>
            ))}
          </select>

          <select
            aria-label="الترتيب"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="bg-[#F6EBDD]/50 border border-[#D9AD7C]/50 px-3 py-2 text-sm focus:outline-none focus:border-[#581526]"
          >
            <option value="newest">الأحدث</option>
            <option value="price_asc">السعر: من الأقل للأعلى</option>
            <option value="price_desc">السعر: من الأعلى للأقل</option>
            <option value="popular">الأكثر طلبًا</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#D9AD7C]/25 text-xs md:text-sm">
          <div className="flex items-center gap-2">
            <label htmlFor="min-price" className="text-[#6C4B55]">السعر من</label>
            <input
              id="min-price"
              type="number"
              min="0"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="0"
              className="w-20 bg-[#F6EBDD]/50 border border-[#D9AD7C]/50 px-2 py-1 text-xs tabular-nums"
            />
            <label htmlFor="max-price" className="text-[#6C4B55]">إلى</label>
            <input
              id="max-price"
              type="number"
              min="0"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="5000"
              className="w-20 bg-[#F6EBDD]/50 border border-[#D9AD7C]/50 px-2 py-1 text-xs tabular-nums"
            />
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => setOnlyAvailable(e.target.checked)}
              className="accent-[#581526]"
            />
            <span>المتوفر فقط</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyDiscounted}
              onChange={(e) => setOnlyDiscounted(e.target.checked)}
              className="accent-[#581526]"
            />
            <span>عروض وخصومات فقط</span>
          </label>
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-80 bg-[#FFF9F1] animate-pulse border border-[#D9AD7C]/30" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="bg-[#FFF9F1] border border-[#D9AD7C]/40 p-12 text-center space-y-4">
          <IznikDivider tone="gold" />
          <h2 className="font-display text-lg font-medium text-[#581526]">لا توجد منتجات مطابقة لبحثكِ</h2>
          <p className="text-sm text-[#6C4B55]">جربي تغيير كلمات البحث أو إزالة بعض قيود التصفية.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSelectedCategory('');
              setOnlyAvailable(false);
              setOnlyDiscounted(false);
              setMinPrice('');
              setMaxPrice('');
              navigate('/shop');
            }}
            className="bg-[#581526] text-[#FFF9F1] px-6 py-2.5 text-sm font-medium"
          >
            عرض كل المنتجات
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
};
