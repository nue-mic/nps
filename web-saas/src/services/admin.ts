import { apiGet, apiPost } from './api'
import type { Product, ProductGroup, Order } from './commerce'

// ---------- 商品 ----------
export async function adminListProducts(): Promise<{ groups: ProductGroup[]; products: Product[] }> {
  const res = await apiGet<{ groups: ProductGroup[]; products: Product[] }>('/api/saas/admin/products')
  return res.data
}
export async function adminCreateProduct(p: Partial<Product>) {
  return (await apiPost('/api/saas/admin/products', p)).data
}
export async function adminUpdateProduct(id: number, patch: Partial<Product>) {
  return (await apiPost(`/api/saas/admin/products/${id}/actions/update`, patch)).data
}
export async function adminDeleteProduct(id: number) {
  return (await apiPost(`/api/saas/admin/products/${id}/actions/delete`)).data
}
export async function adminCreateGroup(g: Partial<ProductGroup>) {
  return (await apiPost('/api/saas/admin/product-groups', g)).data
}

// ---------- 订单 ----------
export async function adminListOrders(): Promise<Order[]> {
  return (await apiGet<Order[]>('/api/saas/admin/orders')).data || []
}

// ---------- 激活码 ----------
export interface CodeBatch {
  id: number
  batch_no: string
  product_id: number
  total: number
  used: number
  prefix: string
  status: number
  created_at: string
}
export interface ActivationCode {
  id: number
  code: string
  batch_id: number
  product_id: number
  status: string
  redeemed_at?: string
}
export async function adminGenerateCodes(product_id: number, count: number, prefix: string) {
  return (await apiPost('/api/saas/admin/code-batches', { product_id, count, prefix })).data
}
export async function adminListBatches(): Promise<CodeBatch[]> {
  return (await apiGet<CodeBatch[]>('/api/saas/admin/code-batches')).data || []
}
export async function adminListCodes(batchId?: number): Promise<ActivationCode[]> {
  return (await apiGet<ActivationCode[]>('/api/saas/admin/codes', { params: batchId ? { batch_id: batchId } : {} }))
    .data || []
}
export async function redeemCode(code: string) {
  return (await apiPost('/api/saas/codes/redeem', { code })).data
}

// ---------- 渠道 ----------
export interface Channel {
  id: number
  name: string
  code: string
  commission_rate: number
  status: number
  balance_cents: number
  remark?: string
}
export async function adminListChannels(): Promise<Channel[]> {
  return (await apiGet<Channel[]>('/api/saas/admin/channels')).data || []
}
export async function adminCreateChannel(c: Partial<Channel>) {
  return (await apiPost('/api/saas/admin/channels', c)).data
}
export async function adminDeleteChannel(id: number) {
  return (await apiPost(`/api/saas/admin/channels/${id}/actions/delete`)).data
}

// ---------- 服务器 ----------
export interface Server {
  id: number
  name: string
  region: string
  isp: string
  node_ref: string
  bandwidth_mbps: number
  status: string
  sort: number
}
export async function adminListServers(): Promise<Server[]> {
  return (await apiGet<Server[]>('/api/saas/admin/servers')).data || []
}
export async function adminCreateServer(s: Partial<Server>) {
  return (await apiPost('/api/saas/admin/servers', s)).data
}
export async function adminDeleteServer(id: number) {
  return (await apiPost(`/api/saas/admin/servers/${id}/actions/delete`)).data
}

// ---------- 用户 / 批量续费 ----------
export interface SaasUser {
  id: number
  username: string
  status: number
  expire_at?: number
  max_clients?: number
}
export async function adminListUsers(): Promise<SaasUser[]> {
  const res = await apiGet<SaasUser[]>('/api/users', { params: { offset: 0, limit: 500 } })
  // 倒序：最新创建的用户排在最前，便于管理。
  return (res.data || []).slice().reverse()
}
export async function adminBulkRenew(userIds: number[], days: number) {
  return (await apiPost('/api/saas/admin/users/actions/bulk-renew', { user_ids: userIds, days })).data
}
export async function adminCreateUser(username: string, password: string) {
  return (await apiPost('/api/users', { username, password })).data
}
export async function adminAssignPackage(userId: number, productId: number) {
  return (await apiPost(`/api/saas/admin/users/${userId}/actions/assign-package`, { product_id: productId })).data
}

// ---------- 设置 / 审计 ----------
export async function adminGetSettings(): Promise<Record<string, string>> {
  return (await apiGet<Record<string, string>>('/api/saas/admin/settings')).data || {}
}
export async function adminUpdateSettings(patch: Record<string, string>) {
  return (await apiPost('/api/saas/admin/settings', patch)).data
}
export interface AuditLog {
  id: number
  actor: string
  role: string
  action: string
  target_type: string
  target_id: string
  detail: string
  ip: string
  created_at: string
}
export async function adminAuditLogs(): Promise<AuditLog[]> {
  return (await apiGet<AuditLog[]>('/api/saas/admin/audit-logs')).data || []
}

// ---------- 账户 ----------
export async function changePassword(oldPassword: string, newPassword: string) {
  return (await apiPost('/api/saas/me/change-password', { old_password: oldPassword, new_password: newPassword })).data
}

export interface PublicSettings {
  site_name?: string
  site_icp?: string
  site_customer?: string
  announcement?: string
  epay_ready?: boolean
  pay_channels?: string[]
  features?: Record<string, boolean>
}
export async function fetchPublicSettings(): Promise<PublicSettings> {
  return (await apiGet<PublicSettings>('/api/saas/public/settings')).data || {}
}

// FEATURE 功能开关键（与后端 web/api/saas_features.go 对应）。
export const FEATURE = {
  purchase: 'feature_purchase',
  walletRecharge: 'feature_wallet_recharge',
  onlinePay: 'feature_online_pay',
  balancePay: 'feature_balance_pay',
  simulatePay: 'feature_simulate_pay',
  checkin: 'feature_checkin',
  redeem: 'feature_redeem',
  ticket: 'feature_ticket',
  selfCert: 'feature_self_cert',
  selfPassword: 'feature_self_password',
  freeTrial: 'feature_free_trial',
  selfRegister: 'feature_self_register',
} as const

// 各开关默认值（与后端 saasFeatureDefaults 对应）：支付购买类默认关，其余默认开。
export const FEATURE_DEFAULTS: Record<string, boolean> = {
  feature_purchase: false,
  feature_wallet_recharge: false,
  feature_online_pay: false,
  feature_balance_pay: false,
  feature_simulate_pay: false,
  feature_checkin: true,
  feature_redeem: true,
  feature_ticket: true,
  feature_self_cert: true,
  feature_self_password: true,
  feature_free_trial: true,
  feature_self_register: true,
}

// featureOn 判断某自助功能是否开启：优先用后端下发的有效值，缺失时回退默认值。
export function featureOn(s: PublicSettings | undefined, key: string): boolean {
  const v = s?.features?.[key]
  if (typeof v === 'boolean') return v
  return FEATURE_DEFAULTS[key] ?? true
}
