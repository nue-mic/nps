// 与 nps 后端 /api/* 契约对齐的类型定义。

export interface Envelope<T> {
  data: T
  meta?: {
    request_id?: string
    generated_at?: number
    pagination?: Pagination
  }
}

export interface Pagination {
  offset: number
  limit: number
  returned: number
  total: number
  has_more: boolean
}

export interface Actor {
  kind: string
  subject_id?: string
  username?: string
  is_admin: boolean
  client_ids?: number[]
  roles?: string[]
  permissions?: string[]
}

export interface TokenPayload {
  access_token: string
  token_type: string
  issued_at: number
  expires_at: number
  expires_in: number
}

export interface DiscoveryFeatures {
  allow_user_login: boolean
  allow_user_register: boolean
  open_captcha: boolean
  [k: string]: unknown
}

export interface DiscoverySession {
  authenticated: boolean
  is_admin: boolean
  username?: string
  kind?: string
}

export interface DiscoveryApp {
  name: string
  version: string
  year: number
  web_base_url: string
}

export interface Discovery {
  app: DiscoveryApp
  session: DiscoverySession
  actor?: Actor
  features: DiscoveryFeatures
  security: { secure_mode: boolean; force_pow: boolean; pow_bits: number }
  actions?: { resource: string; action: string; method: string; path?: string }[]
}

// nps client（在 SaaS 语义里即「实例」）
export interface NpsClient {
  id: number
  remark?: string
  verify_key?: string
  is_connect?: boolean
  status?: boolean
  expire_at?: number
  flow?: { export_flow?: number; inlet_flow?: number; flow_limit?: number }
  owner_user_id?: number
  max_tunnel_num?: number
  [k: string]: unknown
}

export interface SaasOverview {
  actor: Actor
  saas: { enabled: boolean; driver: string; currency: string }
}
