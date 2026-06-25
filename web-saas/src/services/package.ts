import { apiGet, apiPost } from './api'

// UserPackage 对应后端 billing.UserPackage：pool_bind 商品买入「池」后产生，
// 未绑定(unbound)时可由用户绑定到自有实例，绑定后(bound)权益一次性套用到该实例。
export interface UserPackage {
  id: number
  user_id: number
  product_id: number
  product_name: string
  source: string // order|code|admin|trial
  source_ref: string
  status: string // unbound|bound|expired|refunded
  bound_client_id?: number | null
  entitlements_snapshot?: string
  start_at?: string | null
  expire_at?: string | null
  created_at?: string
}

export async function fetchPackages(): Promise<UserPackage[]> {
  const res = await apiGet<UserPackage[]>('/api/saas/packages')
  return res.data || []
}

export async function bindPackage(id: number, clientId: number): Promise<UserPackage> {
  const res = await apiPost<UserPackage>(`/api/saas/packages/${id}/actions/bind`, { client_id: clientId })
  return res.data
}
