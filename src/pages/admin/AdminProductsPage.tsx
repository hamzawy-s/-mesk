import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Edit, Plus, Trash2, Upload } from 'lucide-react';
import { useMesk } from '../../context/MeskContext';
import type { ArchVariant, Category, Product } from '../../shared/types';
import { formatEgp } from '../../shared/rules';

export const AdminProductsPage: React.FC = () => {
  const { adminToken, navigate, showToast } = useMesk();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        fetch('/api/admin/products', { headers: { Authorization: `Bearer ${adminToken}` } }),
        fetch('/api/admin/categories', { headers: { Authorization: `Bearer ${adminToken}` } }),
      ]);
      const pData = await pRes.json();
      const cData = await cRes.json();
      setProducts(pData.products || []);
      setCategories(cData.categories || []);
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => { load(); }, [load]);

  const toggleFlag = async (p: Product, field: 'isActive' | 'isFeatured' | 'isNewArrival' | 'isBestSeller') => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/products/${p.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ [field]: !p[field] }),
    });
    if (res.ok) {
      showToast('تم تحديث حالة المنتج.');
      load();
    }
  };

  const handleDuplicate = async (p: Product) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/products/${p.id}/duplicate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      showToast('تم نسخ المنتج.');
      load();
    }
  };

  const handleDelete = async (p: Product) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/products/${p.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      showToast('تم حذف المنتج.');
      load();
    }
  };

  const filtered = products.filter((p) => {
    if (catFilter && p.categoryId !== catFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!`${p.name} ${p.sku}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-semibold text-[#581526]">إدارة المنتجات ({filtered.length})</h1>
        <button
          type="button"
          onClick={() => navigate('/admin/products/new')}
          className="inline-flex items-center gap-1.5 bg-[#581526] text-[#FFF9F1] px-4 py-2.5 text-sm font-medium hover:bg-[#3E1020]"
        >
          <Plus className="h-4 w-4" />
          <span>إضافة منتج جديد</span>
        </button>
      </div>

      <div className="bg-white border border-[#D9AD7C]/40 p-4 flex flex-wrap gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="بحث بالاسم أو SKU..."
          className="flex-1 min-w-[200px] border border-[#D9AD7C]/60 px-3 py-2 text-sm"
        />
        <select
          aria-label="تصفية حسب الفئة"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="border border-[#D9AD7C]/60 px-3 py-2 text-sm"
        >
          <option value="">كل الفئات</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-[#D9AD7C]/40 overflow-x-auto">
        <table className="w-full text-right text-sm">
          <thead className="bg-[#F6EBDD] text-[#581526] text-xs">
            <tr>
              <th className="p-3">المنتج</th>
              <th className="p-3">SKU</th>
              <th className="p-3">القسم</th>
              <th className="p-3">السعر</th>
              <th className="p-3">المتوفر / المحجوز</th>
              <th className="p-3">الحالة</th>
              <th className="p-3">الوسوم</th>
              <th className="p-3">إجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D9AD7C]/25">
            {loading ? (
              <tr><td colSpan={8} className="p-6 text-center text-[#6C4B55]">جاري التحميل...</td></tr>
            ) : filtered.map((p) => (
              <tr key={p.id} className="hover:bg-[#FFF9F1]">
                <td className="p-3">
                  <div className="flex items-center gap-3">
                    <img src={p.primaryImage} alt={p.name} referrerPolicy="no-referrer" className="h-11 w-9 object-cover border border-[#D9AD7C]/40 shrink-0" />
                    <span className="font-medium max-w-[200px] truncate">{p.name}</span>
                  </div>
                </td>
                <td className="p-3 text-xs tabular-nums text-[#6C4B55]">{p.sku}</td>
                <td className="p-3 text-xs">{p.categoryName}</td>
                <td className="p-3 tabular-nums font-medium">{formatEgp(p.discountPrice ?? p.price)}</td>
                <td className="p-3 tabular-nums text-xs">
                  {p.availableQty} / <span className="text-[#B68B56]">{p.reservedQty}</span>
                </td>
                <td className="p-3">
                  <button
                    type="button"
                    onClick={() => toggleFlag(p, 'isActive')}
                    className={`px-2 py-0.5 text-xs ${p.isActive ? 'bg-[#244D52]/15 text-[#244D52]' : 'bg-[#B85C55]/15 text-[#B85C55]'}`}
                  >
                    {p.isActive ? 'ظاهر' : 'مخفي'}
                  </button>
                </td>
                <td className="p-3">
                  <div className="flex gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => toggleFlag(p, 'isFeatured')}
                      className={`px-1.5 py-0.5 border ${p.isFeatured ? 'bg-[#581526] text-white border-[#581526]' : 'border-[#D9AD7C]/50'}`}
                    >
                      مختار
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFlag(p, 'isNewArrival')}
                      className={`px-1.5 py-0.5 border ${p.isNewArrival ? 'bg-[#234A78] text-white border-[#234A78]' : 'border-[#D9AD7C]/50'}`}
                    >
                      جديد
                    </button>
                  </div>
                </td>
                <td className="p-3">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`تعديل ${p.name}`}
                      onClick={() => navigate(`/admin/products/${p.id}`)}
                      className="p-1.5 text-[#234A78] hover:bg-[#F6EBDD]"
                    >
                      <Edit className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`نسخ ${p.name}`}
                      onClick={() => handleDuplicate(p)}
                      className="p-1.5 text-[#581526] hover:bg-[#F6EBDD]"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`حذف ${p.name}`}
                      onClick={() => handleDelete(p)}
                      className="p-1.5 text-[#B85C55] hover:bg-[#B85C55]/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const AdminProductFormPage: React.FC<{ productId?: string }> = ({ productId }) => {
  const { adminToken, navigate, showToast } = useMesk();
  const isEdit = Boolean(productId);
  const [categories, setCategories] = useState<Category[]>([]);

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [sku, setSku] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [discountPrice, setDiscountPrice] = useState('');
  const [availableQty, setAvailableQty] = useState('10');
  const [colorsText, setColorsText] = useState('');
  const [sizesText, setSizesText] = useState('');
  const [materialsText, setMaterialsText] = useState('');
  const [specsList, setSpecsList] = useState<{ k: string; v: string }[]>([{ k: '', v: '' }]);
  const [archStyle, setArchStyle] = useState<ArchVariant>('horseshoe');
  const [images, setImages] = useState<{ url: string; altText: string; isPrimary: boolean }[]>([]);
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [isFeatured, setIsFeatured] = useState(true);
  const [isNewArrival, setIsNewArrival] = useState(true);
  const [isBestSeller, setIsBestSeller] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!adminToken) return;
    fetch('/api/admin/categories', { headers: { Authorization: `Bearer ${adminToken}` } })
      .then((r) => r.json())
      .then((d) => {
        setCategories(d.categories || []);
        if (!isEdit && d.categories?.[0]) setCategoryId(d.categories[0].id);
      });

    if (productId) {
      fetch('/api/admin/products', { headers: { Authorization: `Bearer ${adminToken}` } })
        .then((r) => r.json())
        .then((d) => {
          const found = (d.products || []).find((p: Product) => p.id === productId);
          if (found) {
            setName(found.name);
            setCategoryId(found.categoryId);
            setSku(found.sku);
            setDescription(found.description);
            setPrice(String(found.price));
            setDiscountPrice(found.discountPrice !== null ? String(found.discountPrice) : '');
            setAvailableQty(String(found.availableQty));
            setColorsText(found.colors.join(', '));
            setSizesText(found.sizes.join(', '));
            setMaterialsText(found.materials.join(', '));
            setSpecsList(
              Object.entries(found.specifications || {}).map(([k, v]) => ({ k, v: String(v) }))
            );
            setArchStyle(found.archStyle || 'horseshoe');
            setImages(
              found.images.length > 0
                ? found.images.map((i: { url: string; altText: string; isPrimary: boolean }) => ({
                    url: i.url,
                    altText: i.altText,
                    isPrimary: i.isPrimary,
                  }))
                : found.primaryImage
                  ? [{ url: found.primaryImage, altText: found.name, isPrimary: true }]
                  : []
            );
            setSeoTitle(found.seoTitle);
            setSeoDescription(found.seoDescription);
            setIsFeatured(found.isFeatured);
            setIsNewArrival(found.isNewArrival);
            setIsBestSeller(found.isBestSeller);
            setIsActive(found.isActive);
          }
        });
    }
  }, [adminToken, productId, isEdit]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !adminToken) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await fetch('/api/uploads', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: fd,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'فشل رفع الصورة');
      setImages((prev) => [...prev, { url: d.url, altText: name || 'صورة منتج مِسك', isPrimary: prev.length === 0 }]);
      showToast('تم رفع الصورة بنجاح.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'فشل رفع الصورة', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setError(null);
    if (!categoryId) {
      setError('يجب اختيار الفئة قبل حفظ المنتج.');
      return;
    }

    setSaving(true);
    try {
      const specifications: Record<string, string> = {};
      specsList.forEach((row) => {
        if (row.k.trim() && row.v.trim()) specifications[row.k.trim()] = row.v.trim();
      });

      const payload = {
        name,
        categoryId,
        sku,
        description,
        price: Number(price),
        discountPrice: discountPrice ? Number(discountPrice) : null,
        availableQty: Number(availableQty),
        colors: colorsText.split(',').map((s) => s.trim()).filter(Boolean),
        sizes: sizesText.split(',').map((s) => s.trim()).filter(Boolean),
        materials: materialsText.split(',').map((s) => s.trim()).filter(Boolean),
        specifications,
        archStyle,
        images,
        primaryImage: images.find((i) => i.isPrimary)?.url || images[0]?.url || '',
        seoTitle,
        seoDescription,
        isFeatured,
        isNewArrival,
        isBestSeller,
        isActive,
      };

      const res = await fetch(isEdit ? `/api/admin/products/${productId}` : '/api/admin/products', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'تعذر حفظ المنتج');
      showToast(isEdit ? 'تم تحديث المنتج بنجاح.' : 'تمت إضافة المنتج بنجاح.');
      navigate('/admin/products');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ المنتج');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-semibold text-[#581526]">
          {isEdit ? 'تعديل المنتج' : 'إضافة منتج جديد'}
        </h1>
        <button type="button" onClick={() => navigate('/admin/products')} className="text-sm text-[#6C4B55] hover:text-[#581526]">
          رجوع للمنتجات
        </button>
      </div>

      {error && (
        <div role="alert" className="bg-[#B85C55]/15 border border-[#B85C55] p-3 text-sm text-[#3E1020]">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-[#D9AD7C]/40 p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="p-name" className="block text-xs font-medium text-[#581526] mb-1">اسم المنتج *</label>
            <input id="p-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="p-cat" className="block text-xs font-medium text-[#581526] mb-1">القسم *</label>
            <select id="p-cat" required value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm">
              <option value="">اختاري القسم...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="p-sku" className="block text-xs font-medium text-[#581526] mb-1">رمز المنتج SKU *</label>
            <input id="p-sku" type="text" required value={sku} onChange={(e) => setSku(e.target.value)} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="p-arch" className="block text-xs font-medium text-[#581526] mb-1">نمط النافذة الأندلسية</label>
            <select id="p-arch" value={archStyle} onChange={(e) => setArchStyle(e.target.value as ArchVariant)} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm">
              <option value="horseshoe">قوس حدوة الفرس (Horseshoe)</option>
              <option value="lobed">قوس مفصص (Lobed)</option>
              <option value="ogee">قوس مدبب (Ogee)</option>
              <option value="niche">مشكاة زخرفية (Niche)</option>
            </select>
          </div>
          <div>
            <label htmlFor="p-price" className="block text-xs font-medium text-[#581526] mb-1">السعر (ج.م) *</label>
            <input id="p-price" type="number" min="1" required value={price} onChange={(e) => setPrice(e.target.value)} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label htmlFor="p-disc" className="block text-xs font-medium text-[#581526] mb-1">سعر بعد الخصم (اختياري)</label>
            <input id="p-disc" type="number" min="0" value={discountPrice} onChange={(e) => setDiscountPrice(e.target.value)} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm tabular-nums" />
          </div>
          {!isEdit && (
            <div>
              <label htmlFor="p-qty" className="block text-xs font-medium text-[#581526] mb-1">الكمية المتوفرة الافتتاحية *</label>
              <input id="p-qty" type="number" min="0" required value={availableQty} onChange={(e) => setAvailableQty(e.target.value)} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm tabular-nums" />
            </div>
          )}
        </div>

        <div>
          <label htmlFor="p-desc" className="block text-xs font-medium text-[#581526] mb-1">وصف المنتج</label>
          <textarea id="p-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="p-colors" className="block text-xs font-medium text-[#581526] mb-1">الألوان (مفصولة بفاصلة)</label>
            <input id="p-colors" type="text" value={colorsText} onChange={(e) => setColorsText(e.target.value)} placeholder="عنابي, عاجي" className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="p-sizes" className="block text-xs font-medium text-[#581526] mb-1">المقاسات / الأحجام</label>
            <input id="p-sizes" type="text" value={sizesText} onChange={(e) => setSizesText(e.target.value)} placeholder="50 مل, 100 مل" className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="p-mats" className="block text-xs font-medium text-[#581526] mb-1">الخامات</label>
            <input id="p-mats" type="text" value={materialsText} onChange={(e) => setMaterialsText(e.target.value)} placeholder="قطن مصري" className="w-full border border-[#D9AD7C]/60 px-3 py-2 text-sm" />
          </div>
        </div>

        {/* Dynamic Specs */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#581526]">مواصفات إضافية (حسب نوع المنتج)</span>
            <button type="button" onClick={() => setSpecsList((s) => [...s, { k: '', v: '' }])} className="text-xs text-[#234A78] hover:underline">
              + إضافة مواصفة
            </button>
          </div>
          {specsList.map((row, idx) => (
            <div key={idx} className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="اسم الخاصية (مثال: الأبعاد)"
                value={row.k}
                onChange={(e) => setSpecsList((s) => s.map((r, i) => (i === idx ? { ...r, k: e.target.value } : r)))}
                className="border border-[#D9AD7C]/60 px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder="القيمة (مثال: 200 × 70 سم)"
                value={row.v}
                onChange={(e) => setSpecsList((s) => s.map((r, i) => (i === idx ? { ...r, v: e.target.value } : r)))}
                className="border border-[#D9AD7C]/60 px-3 py-1.5 text-xs"
              />
            </div>
          ))}
        </div>

        {/* Images Upload */}
        <div className="space-y-3 pt-2 border-t border-[#D9AD7C]/25">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#581526]">صور المنتج</span>
            <label className="inline-flex items-center gap-1.5 bg-[#F6EBDD] border border-[#D9AD7C] px-3 py-1.5 text-xs font-medium cursor-pointer hover:bg-[#E9C9BD]/40">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'جاري الرفع...' : 'رفع صورة'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileUpload} className="sr-only" />
            </label>
          </div>
          <div className="flex flex-wrap gap-3">
            {images.map((img, idx) => (
              <div key={idx} className="border border-[#D9AD7C]/50 p-2 bg-[#FFF9F1] space-y-1.5 w-28">
                <img src={img.url} alt={img.altText} referrerPolicy="no-referrer" className="h-24 w-full object-cover" />
                <div className="flex items-center justify-between text-[10px]">
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.map((it, i) => ({ ...it, isPrimary: i === idx })))}
                    className={img.isPrimary ? 'font-bold text-[#581526]' : 'text-[#6C4B55]'}
                  >
                    {img.isPrimary ? 'رئيسية' : 'تعيين رئيسية'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-[#B85C55]"
                  >
                    حذف
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-5 pt-2 text-xs">
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="accent-[#581526]" /><span>منشور في المتجر</span></label>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} className="accent-[#581526]" /><span>اختيارات مِسك</span></label>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={isNewArrival} onChange={(e) => setIsNewArrival(e.target.checked)} className="accent-[#581526]" /><span>وصل حديثًا</span></label>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={isBestSeller} onChange={(e) => setIsBestSeller(e.target.checked)} className="accent-[#581526]" /><span>الأكثر طلبًا</span></label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="bg-[#581526] text-[#FFF9F1] px-8 py-3 text-sm font-semibold hover:bg-[#3E1020]"
        >
          {saving ? 'جاري الحفظ...' : isEdit ? 'حفظ التعديلات' : 'حفظ ونشر المنتج'}
        </button>
      </form>
    </div>
  );
};
