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
import TunnelsPage from '@/pages/Tunnels'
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
        <Route path="store" element={<StorePage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  )
}
