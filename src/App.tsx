import React, { useEffect } from 'react';
import { MeskProvider, useMesk } from './context/MeskContext';
import { StorefrontLayout } from './components/StorefrontLayout';
import { HomePage } from './pages/storefront/HomePage';
import { CatalogPage } from './pages/storefront/CatalogPage';
import { ProductDetailPage } from './pages/storefront/ProductDetailPage';
import { CartPage, CheckoutPage, OrderSuccessPage } from './pages/storefront/CartAndCheckoutPages';
import {
  CustomerAccountPage,
  EditorialInfoPage,
  TrackOrderPage,
} from './pages/storefront/TrackOrderAndInfoPages';
import { AdminLayout, AdminLoginPage } from './pages/admin/AdminAuthAndLayout';
import { AdminDashboardOverview } from './pages/admin/AdminDashboardOverview';
import { AdminProductFormPage, AdminProductsPage } from './pages/admin/AdminProductsPage';
import {
  AdminOrderDetailPage,
  AdminOrdersPage,
  AdminPaymentsPage,
} from './pages/admin/AdminOrdersAndPaymentsPage';
import {
  AdminCategoriesPage,
  AdminContentPage,
  AdminCustomersPage,
  AdminInventoryPage,
  AdminReviewsDiscountsUsersSettingsLogs,
  AdminShippingPage,
} from './pages/admin/AdminOperationsPages';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6EBDD] flex items-center justify-center p-6 text-center">
          <div className="max-w-md bg-[#FFF9F1] border border-[#D9AD7C] p-8 space-y-4">
            <h1 className="font-display text-2xl font-semibold text-[#581526]">حدث خطأ غير متوقع</h1>
            <p className="text-sm text-[#6C4B55]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="bg-[#581526] text-[#FFF9F1] px-6 py-2.5 text-sm font-medium"
            >
              العودة إلى الرئيسية
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const RedirectToShippingPolicy: React.FC = () => {
  const { navigate } = useMesk();
  useEffect(() => {
    navigate('/shipping-policy');
  }, [navigate]);
  return <EditorialInfoPage kind="shipping" />;
};

const MeskRouter: React.FC = () => {
  const { currentPath } = useMesk();
  const [pathname, searchStr] = currentPath.split('?');
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const searchParams = new URLSearchParams(searchStr || '');

  // Admin Routes
  if (cleanPath === '/admin/login') {
    return <AdminLoginPage />;
  }

  if (cleanPath.startsWith('/admin')) {
    let adminView: React.ReactNode = <AdminDashboardOverview />;

    if (cleanPath === '/admin') {
      adminView = <AdminDashboardOverview />;
    } else if (cleanPath === '/admin/reports') {
      adminView = <AdminDashboardOverview isReportsView />;
    } else if (cleanPath === '/admin/products') {
      adminView = <AdminProductsPage />;
    } else if (cleanPath === '/admin/products/new') {
      adminView = <AdminProductFormPage />;
    } else if (cleanPath.startsWith('/admin/products/')) {
      adminView = <AdminProductFormPage productId={cleanPath.slice('/admin/products/'.length)} />;
    } else if (cleanPath === '/admin/categories') {
      adminView = <AdminCategoriesPage />;
    } else if (cleanPath === '/admin/inventory') {
      adminView = <AdminInventoryPage />;
    } else if (cleanPath === '/admin/orders') {
      adminView = <AdminOrdersPage />;
    } else if (cleanPath.startsWith('/admin/orders/')) {
      adminView = <AdminOrderDetailPage orderId={cleanPath.slice('/admin/orders/'.length)} />;
    } else if (cleanPath === '/admin/payments') {
      adminView = <AdminPaymentsPage />;
    } else if (cleanPath === '/admin/customers') {
      adminView = <AdminCustomersPage />;
    } else if (cleanPath.startsWith('/admin/customers/')) {
      adminView = <AdminCustomersPage customerId={cleanPath.slice('/admin/customers/'.length)} />;
    } else if (cleanPath === '/admin/shipping') {
      adminView = <AdminShippingPage />;
    } else if (cleanPath === '/admin/content') {
      adminView = <AdminContentPage />;
    } else if (cleanPath === '/admin/reviews') {
      adminView = <AdminReviewsDiscountsUsersSettingsLogs view="reviews" />;
    } else if (cleanPath === '/admin/discounts') {
      adminView = <AdminReviewsDiscountsUsersSettingsLogs view="discounts" />;
    } else if (cleanPath === '/admin/users') {
      adminView = <AdminReviewsDiscountsUsersSettingsLogs view="users" />;
    } else if (cleanPath === '/admin/settings') {
      adminView = <AdminReviewsDiscountsUsersSettingsLogs view="settings" />;
    } else if (cleanPath === '/admin/audit-logs') {
      adminView = <AdminReviewsDiscountsUsersSettingsLogs view="audit-logs" />;
    }

    return <AdminLayout>{adminView}</AdminLayout>;
  }

  // Storefront Routes
  let page: React.ReactNode = <HomePage />;

  if (cleanPath === '/') {
    page = <HomePage />;
  } else if (cleanPath === '/shop') {
    page = <CatalogPage />;
  } else if (cleanPath === '/search') {
    page = <CatalogPage initialQuery={searchParams.get('q') || ''} />;
  } else if (cleanPath.startsWith('/category/')) {
    page = <CatalogPage categorySlug={decodeURIComponent(cleanPath.slice('/category/'.length))} />;
  } else if (cleanPath.startsWith('/product/')) {
    page = <ProductDetailPage slug={decodeURIComponent(cleanPath.slice('/product/'.length))} />;
  } else if (cleanPath === '/cart') {
    page = <CartPage />;
  } else if (cleanPath === '/checkout') {
    page = <CheckoutPage />;
  } else if (cleanPath.startsWith('/order-success/')) {
    page = <OrderSuccessPage orderNumber={decodeURIComponent(cleanPath.slice('/order-success/'.length))} />;
  } else if (cleanPath === '/track-order') {
    page = <TrackOrderPage initialOrder={searchParams.get('order') || ''} />;
  } else if (cleanPath === '/account') {
    page = <CustomerAccountPage initialTab="profile" />;
  } else if (cleanPath === '/account/orders') {
    page = <CustomerAccountPage initialTab="orders" />;
  } else if (cleanPath === '/account/wishlist') {
    page = <CustomerAccountPage initialTab="wishlist" />;
  } else if (cleanPath === '/our-story') {
    page = <EditorialInfoPage kind="story" />;
  } else if (cleanPath === '/contact') {
    page = <EditorialInfoPage kind="contact" />;
  } else if (cleanPath === '/shipping-policy') {
    page = <EditorialInfoPage kind="shipping" />;
  } else if (cleanPath === '/return-policy') {
    page = <RedirectToShippingPolicy />;
  } else if (cleanPath === '/privacy-policy') {
    page = <EditorialInfoPage kind="privacy" />;
  } else if (cleanPath === '/terms') {
    page = <EditorialInfoPage kind="terms" />;
  } else {
    page = <HomePage />;
  }

  return <StorefrontLayout>{page}</StorefrontLayout>;
};

export default function App() {
  return (
    <AppErrorBoundary>
      <MeskProvider>
        <MeskRouter />
      </MeskProvider>
    </AppErrorBoundary>
  );
}
