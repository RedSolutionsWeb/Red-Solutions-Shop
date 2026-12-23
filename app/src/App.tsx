import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { ToastProvider } from './ui/Toast'
import { ReloadProvider } from './shop/ReloadContext'
import { SignIn } from './shop/SignIn'
import { SetPassword } from './shop/SetPassword'
import { Shell } from './shop/Shell'
import { JobBoard } from './shop/JobBoard'
import { Intake } from './shop/Intake'
import { RetailSale } from './shop/RetailSale'
import { TicketDetail } from './shop/TicketDetail'
import { Inventory } from './shop/Inventory'
import { Bundles } from './shop/Bundles'
import { Customers } from './shop/Customers'
import { TrailerBuilds } from './shop/TrailerBuilds'
import { DroneHistory } from './shop/DroneHistory'
import { Feedback } from './shop/Feedback'
import { ToDo } from './shop/ToDo'
import { Invoicing } from './shop/Invoicing'
import { InvoiceDetail } from './shop/InvoiceDetail'
import { InventoryCounts, InventoryCountDetail } from './shop/InventoryCount'
import { PurchaseOrders, PurchaseOrderDetail } from './shop/PurchaseOrders'
import { Dealers } from './shop/Dealers'
import { DealerOrders } from './shop/DealerOrders'
import { DealerOrderDetail } from './shop/DealerOrderDetail'
import { Reports } from './shop/Reports'
import { Users } from './shop/Users'
import { PriceCheck } from './shop/PriceCheck'
import { PurchaseOrderEditor } from './shop/PurchaseOrderEditor'
import { RequireOwner } from './shop/RequireOwner'
import { RequireManager } from './shop/RequireManager'
import { DealerPortalApp } from './dealer-portal/DealerPortalApp'
import { Quotes } from './shop/Quotes'
import { QuoteDetail } from './shop/QuoteDetail'
import { QuoteSheet } from './shop/QuoteSheet'

function Gate() {
  const { loading, identity } = useAuth()

  if (loading) return null
  if (!identity) return <SignIn />

  if (identity.kind === 'dealer') return <DealerPortalApp />

  if (identity.profile.must_change_password) return <SetPassword />

  return (
    <ReloadProvider>
      <Routes>
        <Route path="quotes/:id/sheet" element={<QuoteSheet />} />
        <Route element={<Shell />}>
          <Route index element={<JobBoard />} />
          <Route path="quotes" element={<Quotes />} />
          <Route path="quotes/:id" element={<QuoteDetail />} />
          <Route path="intake" element={<Intake />} />
          <Route path="sale" element={<RetailSale />} />
          <Route path="tickets/:id" element={<TicketDetail />} />
          <Route path="inventory" element={<Inventory />} />
          <Route path="bundles" element={<Bundles />} />
          <Route path="customers" element={<Customers />} />
          <Route path="trailers" element={<TrailerBuilds />} />
          <Route path="drones" element={<DroneHistory />} />
          <Route path="feedback" element={<Feedback />} />
          <Route path="todo" element={<ToDo />} />
          <Route path="invoices" element={<Invoicing />} />
          <Route path="invoices/:id" element={<InvoiceDetail />} />
          <Route path="counts" element={<InventoryCounts />} />
          <Route path="counts/:id" element={<InventoryCountDetail />} />
          <Route path="purchase-orders" element={<PurchaseOrders />} />
          <Route path="purchase-orders/new" element={<PurchaseOrderEditor />} />
          <Route path="purchase-orders/:id" element={<PurchaseOrderDetail />} />
          <Route
            path="purchase-orders/:id/edit"
            element={
              <RequireManager>
                <PurchaseOrderEditor />
              </RequireManager>
            }
          />
          <Route
            path="orders"
            element={
              <RequireManager>
                <DealerOrders />
              </RequireManager>
            }
          />
          <Route
            path="orders/:id"
            element={
              <RequireManager>
                <DealerOrderDetail />
              </RequireManager>
            }
          />
          <Route
            path="dealers"
            element={
              <RequireManager>
                <Dealers />
              </RequireManager>
            }
          />
          <Route
            path="reports"
            element={
              <RequireManager>
                <Reports />
              </RequireManager>
            }
          />
          <Route
            path="price-check"
            element={
              <RequireOwner>
                <PriceCheck />
              </RequireOwner>
            }
          />
          <Route
            path="users"
            element={
              <RequireOwner>
                <Users />
              </RequireOwner>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </ReloadProvider>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Gate />
      </ToastProvider>
    </AuthProvider>
  )
}
