import { apiGet, apiPost } from './api'

export interface Product {
  id: number
  group_id: number
  name: string
  type: string
  provision_mode: string
  duration_days: number
  price_cents: number
  original_price_cents: number
  entitlements: string
  status: number
  sort: number
}

export interface ProductGroup {
  id: number
  name: string
  subtitle: string
  highlight: boolean
  feature_list: string
  products: Product[]
}

export interface Order {
  order_no: string
  product_name: string
  amount_cents: number
  status: string
  pay_channel?: string
  created_at?: string
  paid_at?: string
}

export interface PayResult {
  order_no: string
  method: string // redirect|manual
  pay_url: string
  qrcode?: string
  channel: string
}

export async function fetchStorefront(): Promise<ProductGroup[]> {
  const res = await apiGet<ProductGroup[]>('/api/saas/storefront')
  return res.data || []
}

export async function createOrder(productId: number, qty = 1, channel?: string): Promise<Order> {
  const res = await apiPost<Order>('/api/saas/orders', { product_id: productId, qty, pay_channel: channel })
  return res.data
}

// PAY_CHANNEL_LABEL 渠道名 → 展示文案，供下单/充值的渠道选择器复用。
export const PAY_CHANNEL_LABEL: Record<string, string> = {
  epay: '易支付',
  alipay: '支付宝',
  wxpay: '微信支付',
  stripe: 'Stripe',
  manual: '人工/测试',
}

export async function payOrder(orderNo: string): Promise<PayResult> {
  const res = await apiPost<PayResult>(`/api/saas/orders/${orderNo}/actions/pay`)
  return res.data
}

export async function simulatePay(orderNo: string): Promise<Order> {
  const res = await apiPost<Order>(`/api/saas/orders/${orderNo}/actions/simulate-pay`)
  return res.data
}

export async function fetchOrders(): Promise<Order[]> {
  const res = await apiGet<Order[]>('/api/saas/orders')
  return res.data || []
}

export function parseFeatures(s?: string): string[] {
  if (!s) return []
  try {
    const v = JSON.parse(s)
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

export function yuan(cents: number): string {
  return (cents / 100).toFixed(2)
}
