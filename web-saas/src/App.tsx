import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Spin } from 'antd'
import { getToken } from '@/services/api'
import { useApp } from '@/store/app'
import BasicLayout from '@/layouts/BasicLayout'
import LoginPage from '@/pages/Login'
import RegisterPage from '@/pages/Register'
import DashboardPage from '@/pages/Dashboard'
import InstancesPage from '@/pages/Instances'
import StorePage from '@/pages/Store'
import OrdersPage from '@/pages/Orders'
import PackagesPage from '@/pages/Packages'
import WalletPage from '@/pages/Wallet'
import TunnelsPage from '@/pages/Tunnels'
import HostsPage from '@/pages/Hosts'
import RedeemPage from '@/pages/Redeem'
import AccountPage from '@/pages/Account'
import TutorialPage from '@/pages/Tutorial'
import TicketsPage from '@/pages/Tickets'
import AdminTickets from '@/pages/admin/Tickets'
import AdminProducts from '@/pages/admin/Products'
import AdminOrders from '@/pages/admin/Orders'
import AdminCodes from '@/pages/admin/Codes'
import AdminChannels from '@/pages/admin/Channels'
import AdminServers from '@/pages/admin/Servers'
import AdminUsers from '@/pages/admin/Users'
import AdminSettings from '@/pages/admin/Settings'
import AdminAudit from '@/pages/admin/Audit'
import type { ReactElement } from 'react'

function RequireAuth({ children }: { children: ReactElement }) {
  const location = useLocation()
  const { loading } = useApp()
  if (!getToken()) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  if (loading) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spin size="large" />
      </div>
    )
  }
  return children
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        path="/*"
        element={
          <RequireAuth>
            <BasicLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="instances" element={<InstancesPage />} />
        <Route path="tunnels" element={<TunnelsPage />} />
        <Route path="hosts" element={<HostsPage />} />
        <Route path="store" element={<StorePage />} />
        <Route path="wallet" element={<WalletPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="packages" element={<PackagesPage />} />
        <Route path="redeem" element={<RedeemPage />} />
        <Route path="tickets" element={<TicketsPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="tutorial" element={<TutorialPage />} />
        <Route path="admin/products" element={<AdminProducts />} />
        <Route path="admin/orders" element={<AdminOrders />} />
        <Route path="admin/codes" element={<AdminCodes />} />
        <Route path="admin/channels" element={<AdminChannels />} />
        <Route path="admin/servers" element={<AdminServers />} />
        <Route path="admin/users" element={<AdminUsers />} />
        <Route path="admin/tickets" element={<AdminTickets />} />
        <Route path="admin/settings" element={<AdminSettings />} />
        <Route path="admin/audit" element={<AdminAudit />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  )
}
