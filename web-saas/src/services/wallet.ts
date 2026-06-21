import { apiGet, apiPost } from './api'
import type { Order } from './commerce'

export interface WalletTx {
  id: number
  type: string
  amount_cents: number
  balance_after: number
  ref: string
  remark: string
  created_at: string
}

export interface WalletData {
  balance_cents: number
  transactions: WalletTx[]
}

export async function fetchWallet(): Promise<WalletData> {
  return (await apiGet<WalletData>('/api/saas/wallet')).data
}

export async function recharge(amountCents: number, channel?: string): Promise<Order> {
  return (await apiPost<Order>('/api/saas/wallet/recharge', { amount_cents: amountCents, pay_channel: channel })).data
}

export async function payOrderBalance(orderNo: string): Promise<Order> {
  return (await apiPost<Order>(`/api/saas/orders/${orderNo}/actions/pay-balance`)).data
}

export interface CheckinStatus {
  checked: boolean
  reward_cents: number
}
export async function checkinStatus(): Promise<CheckinStatus> {
  return (await apiGet<CheckinStatus>('/api/saas/checkin/status')).data
}
export async function doCheckin(): Promise<{ rewarded: boolean; reward_cents: number; balance_cents: number }> {
  return (await apiPost<{ rewarded: boolean; reward_cents: number; balance_cents: number }>('/api/saas/checkin')).data
}

export async function adminAdjustBalance(userId: number, amountCents: number, remark: string) {
  return (await apiPost(`/api/saas/admin/users/${userId}/actions/adjust-balance`, { amount_cents: amountCents, remark })).data
}
