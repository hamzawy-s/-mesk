import React from 'react';
import { Heart, ShoppingBag } from 'lucide-react';
import type { Product } from '../shared/types';
import { formatEgp } from '../shared/rules';
import { MeskArch } from './MeskArch';
import { useMesk } from '../context/MeskContext';

interface ProductCardProps {
  product: Product;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const { navigate, addToCart, wishlistIds, toggleWishlist } = useMesk();
  const isWishlisted = wishlistIds.includes(product.id);
  const netAvailable = Math.max(0, product.availableQty - product.reservedQty);
  const isOutOfStock = netAvailable <= 0;

  const effectivePrice = product.discountPrice ?? product.price;
  const discountPct =
    product.discountPrice !== null && product.price > 0
      ? Math.round(((product.price - product.discountPrice) / product.price) * 100)
      : 0;

  const archTag = isOutOfStock
    ? 'نفد مؤقتًا'
    : discountPct > 0
      ? `خصم ${discountPct}%`
      : product.isNewArrival
        ? 'وصل حديثًا'
        : product.isBestSeller
          ? 'الأكثر طلبًا'
          : undefined;

  return (
    <article className="group flex flex-col justify-between bg-[#FFF9F1] border border-[#D9AD7C]/30 p-3 transition-transform duration-200 hover:-translate-y-0.5">
      <div>
        <div className="relative">
          <a
            href={`/product/${encodeURIComponent(product.slug)}`}
            onClick={(e) => {
              e.preventDefault();
              navigate(`/product/${encodeURIComponent(product.slug)}`);
            }}
            className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#581526]"
          >
            <MeskArch
              variant={product.archStyle || 'horseshoe'}
              src={product.primaryImage}
              alt={product.name}
              aspectRatio="3/4"
              badgeText={archTag}
            />
          </a>

          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-label={isWishlisted ? `إزالة ${product.name} من المفضلة` : `إضافة ${product.name} إلى المفضلة`}
            className="absolute top-3 left-3 z-30 flex h-9 w-9 items-center justify-center bg-[#FFF9F1]/90 border border-[#D9AD7C]/45 text-[#581526] transition-colors hover:bg-[#581526] hover:text-[#FFF9F1]"
          >
            <Heart className="h-4 w-4" fill={isWishlisted ? 'currentColor' : 'none'} />
          </button>
        </div>

        {/* Clean Unboxed Metadata */}
        <div className="mt-3 flex items-center gap-1.5 text-xs text-[#6C4B55]">
          <span className="truncate">{product.categoryName || 'مِسك'}</span>
          <span aria-hidden="true">·</span>
          <span className={isOutOfStock ? 'text-[#B85C55]' : netAvailable <= product.lowStockThreshold ? 'text-[#B68B56]' : 'text-[#244D52]'}>
            {isOutOfStock ? 'غير متوفر' : netAvailable <= product.lowStockThreshold ? `متبقي ${netAvailable}` : 'متوفر'}
          </span>
        </div>

        <h3 className="mt-1 font-display text-sm md:text-base font-medium leading-snug text-[#2A0D16] line-clamp-2 min-h-[2.5rem]">
          <a
            href={`/product/${encodeURIComponent(product.slug)}`}
            onClick={(e) => {
              e.preventDefault();
              navigate(`/product/${encodeURIComponent(product.slug)}`);
            }}
            className="hover:text-[#581526] transition-colors"
          >
            {product.name}
          </a>
        </h3>

        {product.colors.length > 0 && (
          <p className="mt-1 text-xs text-[#6C4B55] truncate">
            {product.colors.slice(0, 2).join(' · ')}
            {product.colors.length > 2 ? ` (+${product.colors.length - 2})` : ''}
          </p>
        )}
      </div>

      <div className="mt-3 pt-3 border-t border-[#D9AD7C]/25 flex items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="font-display text-base md:text-lg font-semibold text-[#581526] tabular-nums">
            {formatEgp(effectivePrice)}
          </span>
          {product.discountPrice !== null && (
            <span className="text-xs text-[#6C4B55] line-through tabular-nums">
              {formatEgp(product.price)}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={isOutOfStock}
          onClick={() => addToCart(product, 1)}
          aria-label={`أضف ${product.name} إلى الحقيبة`}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs md:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
            isOutOfStock
              ? 'bg-[#E9C9BD]/40 text-[#6C4B55] cursor-not-allowed'
              : 'bg-[#581526] text-[#FFF9F1] hover:bg-[#3E1020]'
          }`}
        >
          <ShoppingBag className="h-3.5 w-3.5" />
          <span>{isOutOfStock ? 'نفد' : 'أضيفي للحقيبة'}</span>
        </button>
      </div>
    </article>
  );
};
