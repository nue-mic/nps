import { apiGet, apiPost, setToken, clearToken } from './api'
import type { Discovery, TokenPayload, NpsClient, SaasOverview, Pagination } from './types'

export interface LoginInput {
  username: string
  password: string
  captcha_id?: string
  captcha_answer?: string
  totp?: string
}

export interface RegisterInput {
  username: string
  password: string
  captcha_id?: string
  captcha_answer?: string
}

export async function login(input: LoginInput): Promise<TokenPayload> {
  const res = await apiPost<TokenPayload>('/api/auth/token', input)
  setToken(res.data.access_token)
  return res.data
}

export async function register(input: RegisterInput): Promise<void> {
  await apiPost('/api/auth/register', input)
}

export async function logout(): Promise<void> {
  try {
    await apiPost('/api/auth/session/logout')
  } catch {
    // ignore
  }
  clearToken()
}

export async function fetchDiscovery(): Promise<Discovery> {
  const res = await apiGet<Discovery>('/api/system/discovery')
  return res.data
}

export async function fetchSaasOverview(): Promise<SaasOverview> {
  const res = await apiGet<SaasOverview>('/api/saas/me/overview')
  return res.data
}

export interface ClientListResult {
  list: NpsClient[]
  pagination?: Pagination
}

export async function fetchClients(params: { offset?: number; limit?: number; search?: string }): Promise<ClientListResult> {
  const res = await apiGet<NpsClient[]>('/api/clients', { params })
  return { list: res.data || [], pagination: res.meta?.pagination }
}

export async function fetchClientDetail(id: number): Promise<NpsClient> {
  const res = await apiGet<NpsClient>(`/api/clients/${id}`)
  return res.data
}

// 新建验证码：返回验证码 id（图片地址为 /api/captcha/{id} 或 /captcha/{id}）
export async function newCaptcha(): Promise<{ id: string; url: string }> {
  const res = await apiGet<{ captcha_id?: string; id?: string }>('/api/captcha/new')
  const id = (res.data?.captcha_id || res.data?.id || '') as string
  return { id, url: `/captcha/${id}.png` }
}
