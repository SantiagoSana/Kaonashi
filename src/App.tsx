import React from 'react';
import { Route, Switch, useLocation } from 'wouter';
import { AppProvider } from './context/AppContext';
import { Navigation } from './components/Navigation';
import { SiteFooter } from './components/SiteFooter';
import { AiConciergeDrawer } from './components/AiConciergeDrawer';
import { SitioCliente } from './components/SitioCliente';

// Customer Pages
import { Home } from './pages/Home';
// The quiz (with motion) loads only when someone opens it, so other pages do not pay for it.
const EresLoQueComes = React.lazy(() => import('./pages/EresLoQueComes').then((m) => ({ default: m.EresLoQueComes })));
import { Menu } from './pages/Menu';
import { Checkout } from './pages/Checkout';
import { OrderTracking } from './pages/OrderTracking';
import { CampaignLanding } from './pages/CampaignLanding';
import { Reservations } from './pages/Reservations';
import { Rewards } from './pages/Rewards';
import { Redeem } from './pages/Redeem';
import { Unsubscribe } from './pages/Unsubscribe';
import { StaffLogin } from './pages/auth/StaffLogin';
import { CustomerLogin } from './pages/auth/CustomerLogin';
import { Account } from './pages/Account';
import { Legal } from './pages/Legal';

// Admin Pages
import { AdminLayout } from './pages/admin/AdminLayout';
import { Dashboard } from './pages/admin/Dashboard';
import { Kds } from './pages/admin/Kds';
import { MenuAdmin } from './pages/admin/MenuAdmin';
import { MarketingCampaigns } from './pages/admin/MarketingCampaigns';
import { QrWizard } from './pages/admin/QrWizard';
import { RedeemInPerson } from './pages/admin/RedeemInPerson';
import { AuditViewer } from './pages/admin/AuditViewer';
import { ReservationsAdmin } from './pages/admin/ReservationsAdmin';
import { PromotionsAdmin } from './pages/admin/PromotionsAdmin';
import { DataHub } from './pages/admin/DataHub';
import { DataAnalytics } from './pages/admin/DataAnalytics';
import { Deliveries } from './pages/admin/Deliveries';
import { ManualOrder } from './pages/admin/ManualOrder';
import { Pos } from './pages/admin/Pos';
import { Invoices } from './pages/admin/Invoices';
import { Inventory } from './pages/admin/Inventory';
import { Staff } from './pages/admin/Staff';
import { Shifts } from './pages/admin/Shifts';
import { Attendance } from './pages/admin/Attendance';
import { ClockKiosk, ClockPhone } from './pages/Clock';
import { Payroll } from './pages/admin/Payroll';
import { Panel } from './pages/admin/Panel';
import { MyPayroll } from './pages/MyPayroll';
import { Operation } from './pages/admin/Operation';
import { HumanTimes } from './pages/HumanTimes';
import { SimulatedCheckout } from './pages/SimulatedCheckout';

/** The funnel view now lives in the BTL tab of the data analytics page (real SQL figures). */
function BtlAnalyticsRedirect() {
  const [, setLocation] = useLocation();
  React.useEffect(() => {
    try {
      localStorage.setItem('kns_analytics_tab', 'btl');
    } catch {}
    setLocation('/admin/analytics', { replace: true });
  }, []);
  return null;
}

export function App() {
  return (
    <AppProvider>
      <div className="min-h-screen bg-[rgb(var(--background))] text-[rgb(var(--text))] flex flex-col font-sans">
        <Switch>
          {/* Admin Routes with AdminLayout */}
          <Route path="/admin/dashboard">
            <AdminLayout>
              <Dashboard />
            </AdminLayout>
          </Route>
          <Route path="/admin/analytics">
            <AdminLayout>
              <DataAnalytics />
            </AdminLayout>
          </Route>
          <Route path="/admin/kds">
            <AdminLayout>
              <Kds />
            </AdminLayout>
          </Route>
          <Route path="/admin/orders">
            <AdminLayout>
              <Kds />
            </AdminLayout>
          </Route>
          <Route path="/admin/deliveries">
            <AdminLayout>
              <Deliveries />
            </AdminLayout>
          </Route>
          <Route path="/admin/orders/new">
            <AdminLayout>
              <ManualOrder />
            </AdminLayout>
          </Route>
          <Route path="/admin/pos">
            <AdminLayout>
              <Pos />
            </AdminLayout>
          </Route>
          <Route path="/admin/invoices">
            <AdminLayout>
              <Invoices />
            </AdminLayout>
          </Route>
          <Route path="/admin/operation">
            <AdminLayout>
              <Operation />
            </AdminLayout>
          </Route>
          <Route path="/admin/reservations">
            <AdminLayout>
              <ReservationsAdmin />
            </AdminLayout>
          </Route>
          <Route path="/admin/promotions">
            <AdminLayout>
              <PromotionsAdmin />
            </AdminLayout>
          </Route>
          <Route path="/admin/data-hub">
            <AdminLayout>
              <DataHub />
            </AdminLayout>
          </Route>
          <Route path="/admin/menu">
            <AdminLayout>
              <MenuAdmin />
            </AdminLayout>
          </Route>
          <Route path="/admin/inventory">
            <AdminLayout>
              <Inventory />
            </AdminLayout>
          </Route>
          <Route path="/admin/staff">
            <AdminLayout>
              <Staff />
            </AdminLayout>
          </Route>
          <Route path="/admin/shifts">
            <AdminLayout>
              <Shifts />
            </AdminLayout>
          </Route>
          <Route path="/admin/attendance">
            <AdminLayout>
              <Attendance />
            </AdminLayout>
          </Route>
          <Route path="/admin/panel">
            <AdminLayout>
              <Panel />
            </AdminLayout>
          </Route>
          <Route path="/admin/payroll">
            <AdminLayout>
              <Payroll />
            </AdminLayout>
          </Route>
          <Route path="/admin/marketing/campaigns">
            <AdminLayout>
              <MarketingCampaigns />
            </AdminLayout>
          </Route>
          <Route path="/admin/marketing/qr">
            <AdminLayout>
              <QrWizard />
            </AdminLayout>
          </Route>
          <Route path="/admin/marketing/analytics">
            <BtlAnalyticsRedirect />
          </Route>
          <Route path="/admin/redeem">
            <AdminLayout>
              <RedeemInPerson />
            </AdminLayout>
          </Route>
          <Route path="/admin/audit">
            <AdminLayout>
              <AuditViewer />
            </AdminLayout>
          </Route>

          {/* The clock at the restaurant (tablet) and its phone flow: no site chrome. */}
          <Route path="/fichar/qr">
            <ClockPhone />
          </Route>
          <Route path="/fichar">
            <ClockKiosk />
          </Route>
          <Route path="/mi-nomina">
            <MyPayroll />
          </Route>

          {/* Standalone Login Route */}
          <Route path="/login">
            <StaffLogin />
          </Route>
          <Route path="/account/login">
            <SitioCliente>
              <CustomerLogin step="login" />
            </SitioCliente>
          </Route>
          <Route path="/account/verify">
            <SitioCliente>
              <CustomerLogin step="verify" />
            </SitioCliente>
          </Route>

          {/* Public Routes with Global Shell Navigation */}
          <Route>
            <SitioCliente>
            <Navigation />
            <AiConciergeDrawer />

            <main id="contenido" className="flex-1">
              <Switch>
                <Route path="/" component={Home} />
                <Route path="/menu" component={Menu} />
                <Route path="/eres-lo-que-comes">
                  <React.Suspense fallback={<div className="min-h-[60vh] bg-papel" />}>
                    <EresLoQueComes />
                  </React.Suspense>
                </Route>
                <Route path="/checkout" component={Checkout} />
                <Route path="/order/:id" component={OrderTracking} />
                <Route path="/c/:slug" component={CampaignLanding} />
                <Route path="/reservations" component={Reservations} />
                <Route path="/rewards" component={Rewards} />
                <Route path="/account" component={Account} />
                <Route path="/legal/privacy">
                  <Legal kind="privacy" />
                </Route>
                <Route path="/legal/terms">
                  <Legal kind="terms" />
                </Route>
                <Route path="/tiempos-humanos" component={HumanTimes} />
                <Route path="/pago-simulado" component={SimulatedCheckout} />
                <Route path="/redeem" component={Redeem} />
                <Route path="/u/:token" component={Unsubscribe} />

                {/* Catch-all Fallback */}
                <Route>
                  <Home />
                </Route>
              </Switch>
            </main>
            <SiteFooter />
            </SitioCliente>
          </Route>
        </Switch>
      </div>
    </AppProvider>
  );
}

export default App;
