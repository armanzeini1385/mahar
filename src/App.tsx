/**
 * MAHAR route table.
 * Three areas: the public marketplace, the buyer panel (/app) and the operations console
 * (/ops). /app is gated by role; /ops is gated by role and, through OpsGate, by the
 * per-page capability in OPS_PAGE_CAPS.
 */
import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthLayout, DashboardLayout, OpsGate, PublicLayout, RequireAuth } from '@/components/layout';
import { ThemeProvider } from '@/components/theme-provider';
import { PageTransition } from '@/components/page-transition';
import { Toasts } from '@/components/ui';
import { BrandSplash } from '@/components/brand';

const STAFF = ['super_admin', 'ops_manager', 'sales', 'technical', 'warehouse', 'finance', 'support', 'content'] as const;

/* public */
const Landing = lazy(() => import('@/pages/public/Landing'));
const Catalog = lazy(() => import('@/pages/public/Catalog'));
const ProductDetail = lazy(() => import('@/pages/public/ProductDetail'));
const Compare = lazy(() => import('@/pages/public/Compare'));
const Cart = lazy(() => import('@/pages/public/Cart'));
const Checkout = lazy(() => import('@/pages/public/Checkout'));
const RfqWizard = lazy(() => import('@/pages/public/RfqWizard'));
const Estimator = lazy(() => import('@/pages/public/Estimator'));
const Guides = lazy(() => import('@/pages/public/Guides'));
const GuideArticlePage = lazy(() => import('@/pages/public/GuideArticle'));
const About = lazy(() => import('@/pages/public/About'));
const Contact = lazy(() => import('@/pages/public/Contact'));
const Login = lazy(() => import('@/pages/public/Login'));
const NotFound = lazy(() => import('@/pages/public/NotFound'));

/* buyer panel */
const BuyerDashboard = lazy(() => import('@/pages/buyer/Dashboard'));
const BuyerOrders = lazy(() => import('@/pages/buyer/Orders'));
const BuyerOrderDetail = lazy(() => import('@/pages/buyer/OrderDetail'));
const BuyerRfqs = lazy(() => import('@/pages/buyer/Rfqs'));
const BuyerRfqDetail = lazy(() => import('@/pages/buyer/RfqDetail'));
const BuyerInvoices = lazy(() => import('@/pages/buyer/Invoices'));
const BuyerCredit = lazy(() => import('@/pages/buyer/Credit'));
const BuyerAddresses = lazy(() => import('@/pages/buyer/Addresses'));
const BuyerSupport = lazy(() => import('@/pages/buyer/Support'));
const BuyerSupportDetail = lazy(() => import('@/pages/buyer/SupportDetail'));
const BuyerFavourites = lazy(() => import('@/pages/buyer/Favourites'));
const BuyerProfile = lazy(() => import('@/pages/buyer/Profile'));
const BuyerSettings = lazy(() => import('@/pages/buyer/Settings'));

/* operations console */
const OpsCommand = lazy(() => import('@/pages/ops/Command'));
const OpsRfqInbox = lazy(() => import('@/pages/ops/RfqInbox'));
const OpsRfqDetail = lazy(() => import('@/pages/ops/RfqDetail'));
const OpsOrders = lazy(() => import('@/pages/ops/Orders'));
const OpsOrderDetail = lazy(() => import('@/pages/ops/OrderDetail'));
const OpsProducts = lazy(() => import('@/pages/ops/Products'));
const OpsProductEditor = lazy(() => import('@/pages/ops/ProductEditor'));
const OpsStock = lazy(() => import('@/pages/ops/Stock'));
const OpsCustomers = lazy(() => import('@/pages/ops/Customers'));
const OpsCustomerDetail = lazy(() => import('@/pages/ops/CustomerDetail'));
const OpsCrm = lazy(() => import('@/pages/ops/Crm'));
const OpsFinance = lazy(() => import('@/pages/ops/Finance'));
const OpsSupport = lazy(() => import('@/pages/ops/Support'));
const OpsSupportDetail = lazy(() => import('@/pages/ops/SupportDetail'));
const OpsContent = lazy(() => import('@/pages/ops/Content'));
const OpsAnalytics = lazy(() => import('@/pages/ops/Analytics'));
const OpsAutomation = lazy(() => import('@/pages/ops/Automation'));
const OpsAi = lazy(() => import('@/pages/ops/AiCenter'));
const OpsTeam = lazy(() => import('@/pages/ops/Team'));
const OpsAudit = lazy(() => import('@/pages/ops/Audit'));
const OpsSettings = lazy(() => import('@/pages/ops/Settings'));
const OpsTheme = lazy(() => import('@/pages/ops/ThemeStudio'));

function RouteLoading() {
  return <BrandSplash />;
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <ThemeProvider>
        <PageTransition>
          <Suspense fallback={<RouteLoading />}>
            <Routes>
              <Route element={<PublicLayout />}>
                <Route path="/" element={<Landing />} />
                <Route path="/catalog" element={<Catalog />} />
                <Route path="/product/:code" element={<ProductDetail />} />
                <Route path="/compare" element={<Compare />} />
                <Route path="/cart" element={<Cart />} />
                <Route path="/estimator" element={<Estimator />} />
                <Route path="/guides" element={<Guides />} />
                <Route path="/guide/:slug" element={<GuideArticlePage />} />
                <Route path="/about" element={<About />} />
                <Route path="/contact" element={<Contact />} />
                <Route element={<AuthLayout />}>
                  <Route path="/login" element={<Login />} />
                </Route>
                <Route element={<RequireAuth />}>
                  <Route path="/rfq" element={<RfqWizard />} />
                  <Route path="/checkout" element={<Checkout />} />
                </Route>
                <Route path="*" element={<NotFound />} />
              </Route>

              <Route element={<RequireAuth roles={['buyer']} />}>
                <Route path="/app" element={<DashboardLayout />}>
                  <Route index element={<BuyerDashboard />} />
                  <Route path="orders" element={<BuyerOrders />} />
                  <Route path="orders/:id" element={<BuyerOrderDetail />} />
                  <Route path="rfq" element={<BuyerRfqs />} />
                  <Route path="rfq/:id" element={<BuyerRfqDetail />} />
                  <Route path="invoices" element={<BuyerInvoices />} />
                  <Route path="credit" element={<BuyerCredit />} />
                  <Route path="addresses" element={<BuyerAddresses />} />
                  <Route path="support" element={<BuyerSupport />} />
                  <Route path="support/:id" element={<BuyerSupportDetail />} />
                  <Route path="favourites" element={<BuyerFavourites />} />
                  <Route path="profile" element={<BuyerProfile />} />
                  <Route path="settings" element={<BuyerSettings />} />
                </Route>
              </Route>

              <Route element={<RequireAuth roles={[...STAFF]} />}>
                <Route element={<OpsGate />}>
                  <Route path="/ops" element={<DashboardLayout />}>
                    <Route index element={<OpsCommand />} />
                    <Route path="rfq" element={<OpsRfqInbox />} />
                    <Route path="rfq/:id" element={<OpsRfqDetail />} />
                    <Route path="orders" element={<OpsOrders />} />
                    <Route path="orders/:id" element={<OpsOrderDetail />} />
                    <Route path="products" element={<OpsProducts />} />
                    <Route path="products/new" element={<OpsProductEditor />} />
                    <Route path="products/:code" element={<OpsProductEditor />} />
                    <Route path="stock" element={<OpsStock />} />
                    <Route path="customers" element={<OpsCustomers />} />
                    <Route path="customers/:id" element={<OpsCustomerDetail />} />
                    <Route path="crm" element={<OpsCrm />} />
                    <Route path="finance" element={<OpsFinance />} />
                    <Route path="support" element={<OpsSupport />} />
                    <Route path="support/:id" element={<OpsSupportDetail />} />
                    <Route path="content" element={<OpsContent />} />
                    <Route path="analytics" element={<OpsAnalytics />} />
                    <Route path="automation" element={<OpsAutomation />} />
                    <Route path="ai" element={<OpsAi />} />
                    <Route path="team" element={<OpsTeam />} />
                    <Route path="audit" element={<OpsAudit />} />
                    <Route path="settings" element={<OpsSettings />} />
                    <Route path="theme" element={<OpsTheme />} />
                  </Route>
                </Route>
              </Route>
            </Routes>
          </Suspense>
        </PageTransition>
        <Toasts />
      </ThemeProvider>
    </BrowserRouter>
  );
}
