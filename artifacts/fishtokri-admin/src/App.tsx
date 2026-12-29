import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState } from "react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout";

const NotFound = lazy(() => import("@/pages/not-found"));
const RoleSelect = lazy(() => import("@/pages/role-select"));
const Login = lazy(() => import("@/pages/login"));
const Dashboard = lazy(() => import("@/pages/dashboard"));
const DeliveryDashboard = lazy(() => import("@/pages/delivery-dashboard"));
const MyDeliveries = lazy(() => import("@/pages/my-deliveries"));
const DeliveryHubs = lazy(() => import("@/pages/delivery-hubs"));
const HubDetail = lazy(() => import("@/pages/hub-detail"));
const SettingsPage = lazy(() => import("@/pages/settings"));
const ResetAdminPassword = lazy(() => import("@/pages/reset-admin-password"));
const Customers = lazy(() => import("@/pages/customers"));
const Orders = lazy(() => import("@/pages/orders"));
const ComingSoon = lazy(() => import("@/pages/coming-soon"));
const SubHubMenuAdmin = lazy(() => import("@/pages/sub-hub-menu-admin"));
const Vendors = lazy(() => import("@/pages/vendors"));
const VendorInvoices = lazy(() => import("@/pages/vendor-invoices"));
const VendorStatement = lazy(() => import("@/pages/vendor-statement"));
const VendorManagementOverview = lazy(() => import("@/pages/vendor-management-overview"));
const VendorItems = lazy(() => import("@/pages/vendor-items"));
const VendorCategories = lazy(() => import("@/pages/vendor-categories"));
const StockAdjustmentPage = lazy(() => import("@/pages/stock-adjustment"));
const InventoryPage = lazy(() => import("@/pages/inventory"));
const InventoryOverview = lazy(() => import("@/pages/inventory-overview"));
const InventoryHistoryPage = lazy(() => import("@/pages/inventory-history"));
const InventoryStockAdjustmentPage = lazy(() => import("@/pages/inventory-stock-adjustment"));
const InventoryProductDetail = lazy(() => import("@/pages/inventory-product-detail"));
const InventoryProductUsage = lazy(() => import("@/pages/inventory-product-usage"));
const BankingOverview = lazy(() => import("@/pages/banking-overview"));
const BankingAccounts = lazy(() => import("@/pages/banking-accounts"));
const BankingReceipts = lazy(() => import("@/pages/banking-receipts"));
const BankingPayments = lazy(() => import("@/pages/banking-payments"));
const DeliveryReport = lazy(() => import("@/pages/delivery-report"));
const DeliveryReportPerson = lazy(() => import("@/pages/delivery-report-person"));
const DayEndReport = lazy(() => import("@/pages/day-end-report"));
const WastageReport = lazy(() => import("@/pages/wastage-report"));
const FishCalculatorPrice = lazy(() => import("@/pages/fish-calculator-price"));
const FishCalculatorYield = lazy(() => import("@/pages/fish-calculator-yield"));
const FishCalculatorHistory = lazy(() => import("@/pages/fish-calculator-history"));
const FishCalculatorConfig = lazy(() => import("@/pages/fish-calculator-config"));
const LiveChat = lazy(() => import("@/pages/live-chat"));
const CustomerDisplayPreview = lazy(() => import("@/pages/customer-display-preview"));
const CustomerDisplayLive = lazy(() => import("@/pages/customer-display-live"));
const WaContacts = lazy(() => import("@/pages/wa-contacts"));
const AnalyticsGate = lazy(() => import("@/pages/analytics"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function getStoredAdmin() {
  try {
    const raw = sessionStorage.getItem("fishtokri_admin");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Default landing route for each role.
function homeFor(role?: string) {
  if (role === "delivery_person") return "/my-deliveries";
  // master_admin, super_hub, sub_hub all share the same unified shell
  return "/dashboard";
}

function ProtectedRoute({
  component: Component,
  allowedRoles,
}: {
  component: React.ElementType;
  // If undefined → any authenticated user. If provided → only listed roles.
  allowedRoles?: string[];
}) {
  const [, setLocation] = useLocation();
  const [sessionAdmin, setSessionAdmin] = useState<any>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const role: string | undefined = sessionAdmin?.role;

  useEffect(() => {
    let active = true;
    fetch("/api/auth/session", { credentials: "same-origin" })
      .then(async (response) => response.ok ? response.json() : null)
      .then((session) => {
        if (!active) return;
        const admin = session?.admin ?? null;
        setSessionAdmin(admin);
        if (admin) sessionStorage.setItem("fishtokri_admin", JSON.stringify(admin));
        else sessionStorage.removeItem("fishtokri_admin");
        setCheckingSession(false);
      })
      .catch(() => {
        if (!active) return;
        setSessionAdmin(null);
        setCheckingSession(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (checkingSession) return;
    if (!sessionAdmin) {
      setLocation("/");
      return;
    }
    if (allowedRoles && (!role || !allowedRoles.includes(role))) {
      setLocation(homeFor(role));
    }
  }, [checkingSession, sessionAdmin, role, allowedRoles, setLocation]);

  if (checkingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6FA] text-sm text-gray-500" role="status">
        Checking your session…
      </div>
    );
  }
  if (!sessionAdmin) return null;
  if (allowedRoles && (!role || !allowedRoles.includes(role))) return null;

  return (
    <Layout>
      <Component />
    </Layout>
  );
}

// Sub-hub Menu shortcut: redirect /menu to the menu admin for the user's
// first assigned sub hub.
function MenuRedirect() {
  const [, setLocation] = useLocation();
  const admin = getStoredAdmin();
  const subHubIds: string[] =
    admin?.subHubIds?.length > 0 ? admin.subHubIds : admin?.subHubId ? [admin.subHubId] : [];
  useEffect(() => {
    if (subHubIds.length > 0) {
      setLocation(`/sub-hub-menu/${subHubIds[0]}`);
    } else {
      setLocation("/dashboard");
    }
  }, [subHubIds.join(",")]);
  return null;
}

// Generic redirect helper used for legacy (super-hub-dashboard etc.) routes.
function RedirectTo({ to }: { to: string }) {
  const [, setLocation] = useLocation();
  useEffect(() => { setLocation(to); }, [to]);
  return null;
}

// Role groups used across many routes.
const ALL_ADMIN_ROLES = ["master_admin", "super_hub", "sub_hub"];
const HUB_OWNERS = ["master_admin", "super_hub"]; // can manage vendors, banking, hubs
const MASTER_ONLY = ["master_admin"];
const SUB_HUB_ONLY = ["sub_hub"];

function App() {
  useEffect(() => {
    // Public QR links carry a token only long enough to open FishTokri.
    // Remove it from the address bar immediately after navigation.
    const params = new URLSearchParams(window.location.search);
    if (params.has("order_qr")) {
      window.history.replaceState({}, document.title, window.location.pathname || "/");
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground" role="status">
                Loading page…
              </div>
            }
          >
          <Switch>
            <Route path="/customer-display/:token">{(p) => <CustomerDisplayLive token={p.token} />}</Route>
            <Route path="/customer-display" component={CustomerDisplayPreview} />
            <Route path="/" component={RoleSelect} />
            <Route path="/login" component={Login} />
            <Route path="/reset-admin-password" component={ResetAdminPassword} />

            {/* ── Unified admin routes ───────────────────────────────────── */}
            {/* Dashboard — every admin role lands here */}
            <Route path="/dashboard">
              <ProtectedRoute component={Dashboard} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>

            {/* The old Hubs module now lives on the dashboard. Keep this route as
                a compatibility redirect for saved bookmarks and legacy links. */}
            <Route path="/hubs">
              <RedirectTo to="/dashboard" />
            </Route>
            <Route path="/hubs/:id">
              <ProtectedRoute component={HubDetail} allowedRoles={HUB_OWNERS} />
            </Route>

            {/* Orders — all admin roles */}
            <Route path="/orders">
              <ProtectedRoute component={Orders} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>
            <Route path="/orders/new">
              <ProtectedRoute component={Orders} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>
            <Route path="/orders/edit/:id">
              <ProtectedRoute component={Orders} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>
            <Route path="/pos">
              <ProtectedRoute component={() => <RedirectTo to="/orders/new" />} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>

            {/* Vendor Management — Master Admin & Super Hub */}
            <Route path="/vendor-management">
              <ProtectedRoute component={VendorManagementOverview} allowedRoles={HUB_OWNERS} />
            </Route>
            <Route path="/vendors">
              <ProtectedRoute component={Vendors} allowedRoles={HUB_OWNERS} />
            </Route>
            <Route path="/vendor-statement/:vendorId">
              <ProtectedRoute component={VendorStatement} allowedRoles={HUB_OWNERS} />
            </Route>
            <Route path="/vendor-invoices">
              <ProtectedRoute component={VendorInvoices} allowedRoles={HUB_OWNERS} />
            </Route>
            <Route path="/vendor-items">
              <ProtectedRoute component={VendorItems} allowedRoles={HUB_OWNERS} />
            </Route>
            <Route path="/vendor-categories">
              <ProtectedRoute component={VendorCategories} allowedRoles={HUB_OWNERS} />
            </Route>
            <Route path="/stock-adjustment">
              <ProtectedRoute component={StockAdjustmentPage} allowedRoles={HUB_OWNERS} />
            </Route>

            {/* Inventory — all admin roles */}
            <Route path="/inventory">
              <ProtectedRoute component={InventoryOverview} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>
            <Route path="/inventory/products">
              <ProtectedRoute component={InventoryPage} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>
            <Route path="/inventory/history">
              <ProtectedRoute component={InventoryHistoryPage} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>
            <Route path="/inventory/adjustment">
              <ProtectedRoute component={InventoryStockAdjustmentPage} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>
            <Route path="/inventory/products/:productId/usage">
              <ProtectedRoute component={InventoryProductUsage} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>
            <Route path="/inventory/products/:productId">
              <ProtectedRoute component={InventoryProductDetail} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>

            {/* Banking — Master Admin & Super Hub */}
            <Route path="/banking">
              <ProtectedRoute component={BankingOverview} allowedRoles={HUB_OWNERS} />
            </Route>
            <Route path="/banking/accounts">
              <ProtectedRoute component={BankingAccounts} allowedRoles={HUB_OWNERS} />
            </Route>
            <Route path="/banking/receipts">
              <ProtectedRoute component={BankingReceipts} allowedRoles={HUB_OWNERS} />
            </Route>
            <Route path="/banking/payments">
              <ProtectedRoute component={BankingPayments} allowedRoles={HUB_OWNERS} />
            </Route>

            {/* Hub Settings — Master Admin only */}
            <Route path="/hub-settings">
              <ProtectedRoute component={SettingsPage} allowedRoles={MASTER_ONLY} />
            </Route>
            <Route path="/settings">
              <RedirectTo to="/hub-settings" />
            </Route>
            <Route path="/admin-users">
              <RedirectTo to="/hub-settings" />
            </Route>

            {/* Customers — all admin roles */}
            <Route path="/customers">
              <ProtectedRoute component={Customers} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>

            {/* Business Analytics — scoped to the signed-in admin's hubs */}
            <Route path="/analytics">
              <ProtectedRoute component={AnalyticsGate} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>

            {/* Pincodes / Coupons placeholders */}
            <Route path="/pincodes">
              <ProtectedRoute component={ComingSoon} allowedRoles={MASTER_ONLY} />
            </Route>
            <Route path="/coupons">
              <ProtectedRoute component={ComingSoon} allowedRoles={MASTER_ONLY} />
            </Route>

            {/* Sub-hub menu admin (per sub hub) */}
            <Route path="/sub-hub-menu/:id">
              <ProtectedRoute component={SubHubMenuAdmin} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>
            {/* Sub Hub menu shortcut → resolves to first sub hub's menu */}
            <Route path="/menu">
              <ProtectedRoute component={MenuRedirect} allowedRoles={SUB_HUB_ONLY} />
            </Route>

            {/* ── Legacy redirects (preserve old bookmarks) ──────────────── */}
            <Route path="/super-hub-dashboard">
              <RedirectTo to="/dashboard" />
            </Route>
            <Route path="/sub-hub-dashboard">
              <RedirectTo to="/dashboard" />
            </Route>
            <Route path="/my-hubs">
              <RedirectTo to="/hubs" />
            </Route>
            <Route path="/my-sub-hubs">
              <RedirectTo to="/dashboard" />
            </Route>
            <Route path="/my-hub/:id">
              {(params) => <RedirectTo to={`/hubs/${params.id}`} />}
            </Route>
            <Route path="/my-sub-hub/:id">
              {(params) => <RedirectTo to={`/hubs/${params.id}`} />}
            </Route>
            <Route path="/my-hub">
              <RedirectTo to="/hubs" />
            </Route>

            {/* Fish Purchase Calculator — redirect base path to first sub-page */}
            <Route path="/fish-calculator">
              <RedirectTo to="/fish-calculator/price" />
            </Route>

            {/* Fish Purchase Calculator — Master Admin only */}
            <Route path="/fish-calculator/price">
              <ProtectedRoute component={FishCalculatorPrice} allowedRoles={MASTER_ONLY} />
            </Route>
            <Route path="/fish-calculator/yield">
              <ProtectedRoute component={FishCalculatorYield} allowedRoles={MASTER_ONLY} />
            </Route>
            <Route path="/fish-calculator/history">
              <ProtectedRoute component={FishCalculatorHistory} allowedRoles={MASTER_ONLY} />
            </Route>
            <Route path="/fish-calculator/config">
              <ProtectedRoute component={FishCalculatorConfig} allowedRoles={MASTER_ONLY} />
            </Route>

            {/* Day End Report — all admin roles */}
            <Route path="/day-end-report">
              <ProtectedRoute component={DayEndReport} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>

            {/* Wastage Report — all admin roles (under inventory) */}
            <Route path="/inventory/wastage">
              <ProtectedRoute component={WastageReport} allowedRoles={ALL_ADMIN_ROLES} />
            </Route>

            {/* Live Chat — master admin only */}
            <Route path="/live-chat">
              <ProtectedRoute component={LiveChat} allowedRoles={MASTER_ONLY} />
            </Route>

            {/* WA Contacts — master admin only */}
            <Route path="/wa-contacts">
              <ProtectedRoute component={WaContacts} allowedRoles={MASTER_ONLY} />
            </Route>

            {/* Delivery Report — all roles */}
            <Route path="/delivery-report/person/:id">
              <ProtectedRoute component={DeliveryReportPerson} allowedRoles={[...ALL_ADMIN_ROLES, "delivery_person"]} />
            </Route>
            <Route path="/delivery-report">
              <ProtectedRoute component={DeliveryReport} allowedRoles={[...ALL_ADMIN_ROLES, "delivery_person"]} />
            </Route>

            {/* Delivery Person routes (unchanged) */}
            <Route path="/delivery-dashboard">
              <ProtectedRoute component={DeliveryDashboard} allowedRoles={["delivery_person"]} />
            </Route>
            <Route path="/my-deliveries">
              <ProtectedRoute component={MyDeliveries} allowedRoles={["delivery_person"]} />
            </Route>
            <Route path="/my-deliveries-hubs">
              <ProtectedRoute component={DeliveryHubs} allowedRoles={["delivery_person"]} />
            </Route>

            <Route component={NotFound} />
          </Switch>
          </Suspense>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
