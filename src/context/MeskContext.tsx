import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AdminUser,
  Announcement,
  Banner,
  CartItem,
  Category,
  Product,
  Review,
  ShippingZone,
  SiteSettings,
} from '../shared/types';

interface CustomerAuthUser {
  id: string;
  name: string;
  phone: string;
  email: string | null;
}

interface StorefrontBootstrap {
  settings: SiteSettings;
  announcements: Announcement[];
  banners: Banner[];
  categories: Category[];
  featuredProducts: Product[];
  newArrivals: Product[];
  bestSellers: Product[];
  specialOffers: Product[];
  approvedReviews: Review[];
  shippingZones: ShippingZone[];
}

interface MeskContextValue {
  currentPath: string;
  navigate: (to: string) => void;
  bootstrap: StorefrontBootstrap | null;
  loadingBootstrap: boolean;
  bootstrapError: string | null;
  reloadBootstrap: () => Promise<void>;

  // Cart
  cart: CartItem[];
  addToCart: (product: Product, qty?: number, color?: string, size?: string) => string | null;
  updateCartQty: (key: string, qty: number) => void;
  removeFromCart: (key: string) => void;
  clearCart: () => void;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  cartCount: number;
  cartSubtotal: number;

  // Wishlist
  wishlistIds: string[];
  toggleWishlist: (productId: string) => void;
  wishlistOpen: boolean;
  setWishlistOpen: (open: boolean) => void;

  // Search Overlay
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;

  // Toast feedback
  toast: { message: string; type: 'info' | 'error' } | null;
  showToast: (message: string, type?: 'info' | 'error') => void;

  // Customer Auth (in-memory Bearer token)
  customerToken: string | null;
  customerUser: CustomerAuthUser | null;
  setCustomerSession: (token: string | null, user: CustomerAuthUser | null) => void;

  // Admin Auth (in-memory Bearer token + HttpOnly cookie — never persisted to localStorage)
  adminToken: string | null;
  adminUser: AdminUser | null;
  adminAuthChecked: boolean;
  setAdminSession: (token: string | null, user: AdminUser | null) => void;

  // Live event tick
  liveTick: number;
}

const MeskContext = createContext<MeskContextValue | null>(null);

export function getCartItemKey(item: Pick<CartItem, 'productId' | 'selectedColor' | 'selectedSize'>): string {
  return `${item.productId}::${item.selectedColor || ''}::${item.selectedSize || ''}`;
}

export const MeskProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname + window.location.search);
  const [bootstrap, setBootstrap] = useState<StorefrontBootstrap | null>(null);
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('mesk_cart_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('mesk_wishlist_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [cartOpen, setCartOpen] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'info' | 'error' } | null>(null);

  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [customerUser, setCustomerUser] = useState<CustomerAuthUser | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [adminAuthChecked, setAdminAuthChecked] = useState<boolean>(() => !window.location.pathname.startsWith('/admin'));
  const [liveTick, setLiveTick] = useState(0);

  const showToast = useCallback((message: string, type: 'info' | 'error' = 'info') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    try {
      localStorage.setItem('mesk_cart_v1', JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem('mesk_wishlist_v1', JSON.stringify(wishlistIds));
    } catch {
      // ignore
    }
  }, [wishlistIds]);

  const navigate = useCallback((to: string) => {
    if (to === currentPath) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    window.history.pushState({}, '', to);
    setCurrentPath(to);
    window.scrollTo({ top: 0 });
  }, [currentPath]);

  useEffect(() => {
    const onPop = () => {
      setCurrentPath(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const reloadBootstrap = useCallback(async () => {
    try {
      setBootstrapError(null);
      const res = await fetch('/api/storefront/bootstrap');
      if (!res.ok) throw new Error('فشل تحميل بيانات المتجر');
      const data = await res.json();
      setBootstrap(data);
    } catch (err) {
      setBootstrapError(err instanceof Error ? err.message : 'تعذر الاتصال بالخادم');
    } finally {
      setLoadingBootstrap(false);
    }
  }, []);

  useEffect(() => {
    reloadBootstrap();
  }, [reloadBootstrap]);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | undefined;
    const hydrate = async (token: string | null, path: string) => {
      if (!active) return;
      if (!token) {
        setCustomerSession(null, null);
        setAdminSession(null, null);
        setAdminAuthChecked(!path.startsWith('/admin') || path.startsWith('/admin/login'));
        return;
      }
      setCustomerToken(token);
      const headers = { Authorization: `Bearer ${token}` };
      const [customerRes, adminRes] = await Promise.all([
        fetch('/api/customer/me', { headers }),
        fetch('/api/admin/auth/me', { headers }),
      ]);
      if (!active) return;
      if (customerRes.ok) {
        const data = await customerRes.json();
        setCustomerUser(data.customer);
      } else setCustomerUser(null);
      if (adminRes.ok) {
        const data = await adminRes.json();
        setAdminToken(token);
        setAdminUser(data.admin);
      } else {
        setAdminToken(null);
        setAdminUser(null);
      }
      setAdminAuthChecked(true);
    };
    import('../lib/supabase').then(({ getBrowserSupabaseClient }) => {
      const client = getBrowserSupabaseClient();
      client.auth.getSession().then(({ data }) => void hydrate(data.session?.access_token ?? null, currentPath));
      const { data } = client.auth.onAuthStateChange((_event, session) => void hydrate(session?.access_token ?? null, currentPath));
      subscription = data.subscription;
    }).catch(() => {
      if (active) setAdminAuthChecked(true);
    });
    return () => { active = false; subscription?.unsubscribe(); };
  }, [currentPath]);

  // Real-time SSE updates
  useEffect(() => {
    const es = new EventSource('/api/events');
    const handleEvent = () => {
      setLiveTick((n) => n + 1);
      reloadBootstrap();
    };
    es.addEventListener('order_updated', handleEvent);
    es.addEventListener('payment_confirmed', handleEvent);
    es.addEventListener('inventory_updated', handleEvent);
    return () => {
      es.close();
    };
  }, [reloadBootstrap]);

  const addToCart = useCallback(
    (product: Product, qty = 1, color?: string, size?: string): string | null => {
      const maxAvailable = Math.max(0, product.availableQty - product.reservedQty);
      if (maxAvailable <= 0) {
        showToast('عذرًا، هذا المنتج نفد من المخزون حاليًا.', 'error');
        return 'out_of_stock';
      }
      const chosenColor = color || product.colors[0] || '';
      const chosenSize = size || product.sizes[0] || '';
      const key = getCartItemKey({
        productId: product.id,
        selectedColor: chosenColor,
        selectedSize: chosenSize,
      });

      let blocked = false;
      setCart((prev) => {
        const idx = prev.findIndex((it) => getCartItemKey(it) === key);
        if (idx >= 0) {
          const nextQty = prev[idx].quantity + qty;
          if (nextQty > maxAvailable) {
            blocked = true;
            return prev;
          }
          const copy = [...prev];
          copy[idx] = { ...copy[idx], quantity: nextQty, maxAvailable };
          return copy;
        }
        if (qty > maxAvailable) {
          blocked = true;
          return prev;
        }
        return [
          ...prev,
          {
            productId: product.id,
            slug: product.slug,
            name: product.name,
            image: product.primaryImage,
            unitPrice: product.discountPrice ?? product.price,
            originalPrice: product.price,
            quantity: qty,
            selectedColor: chosenColor,
            selectedSize: chosenSize,
            maxAvailable,
          },
        ];
      });

      if (blocked) {
        showToast(`الكمية المتاحة من "${product.name}" هي ${maxAvailable} فقط.`, 'error');
        return 'exceeded_stock';
      }
      showToast(`تمت إضافة "${product.name}" إلى حقيبتكِ.`);
      setCartOpen(true);
      return null;
    },
    [showToast]
  );

  const updateCartQty = useCallback(
    (key: string, qty: number) => {
      if (qty <= 0) {
        setCart((prev) => prev.filter((it) => getCartItemKey(it) !== key));
        return;
      }
      setCart((prev) =>
        prev.map((it) => {
          if (getCartItemKey(it) !== key) return it;
          const clamped = Math.min(qty, it.maxAvailable);
          if (qty > it.maxAvailable) {
            showToast(`الحد الأقصى المتاح هو ${it.maxAvailable} قطعة.`, 'error');
          }
          return { ...it, quantity: clamped };
        })
      );
    },
    [showToast]
  );

  const removeFromCart = useCallback((key: string) => {
    setCart((prev) => prev.filter((it) => getCartItemKey(it) !== key));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const toggleWishlist = useCallback(
    (productId: string) => {
      setWishlistIds((prev) => {
        const exists = prev.includes(productId);
        const next = exists ? prev.filter((id) => id !== productId) : [...prev, productId];
        showToast(exists ? 'تمت الإزالة من المفضلة.' : 'تمت الإضافة إلى مفضلتكِ.');
        return next;
      });
    },
    [showToast]
  );

  const setCustomerSession = useCallback((token: string | null, user: CustomerAuthUser | null) => {
    setCustomerToken(token);
    setCustomerUser(user);
  }, []);

  const setAdminSession = useCallback((token: string | null, user: AdminUser | null) => {
    setAdminToken(token);
    setAdminUser(user);
  }, []);

  const cartCount = cart.reduce((s, it) => s + it.quantity, 0);
  const cartSubtotal = cart.reduce((s, it) => s + it.unitPrice * it.quantity, 0);

  return (
    <MeskContext.Provider
      value={{
        currentPath,
        navigate,
        bootstrap,
        loadingBootstrap,
        bootstrapError,
        reloadBootstrap,
        cart,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        cartOpen,
        setCartOpen,
        cartCount,
        cartSubtotal,
        wishlistIds,
        toggleWishlist,
        wishlistOpen,
        setWishlistOpen,
        searchOpen,
        setSearchOpen,
        toast,
        showToast,
        customerToken,
        customerUser,
        setCustomerSession,
        adminToken,
        adminUser,
        adminAuthChecked,
        setAdminSession,
        liveTick,
      }}
    >
      {children}
    </MeskContext.Provider>
  );
};

export function useMesk() {
  const ctx = useContext(MeskContext);
  if (!ctx) throw new Error('useMesk must be used inside MeskProvider');
  return ctx;
}
