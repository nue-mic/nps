import { apiGet, apiPost } from './api'
import { bytesToMB, mbToBytes, bpsToKB, kbToBps } from './tunnel'

export { bytesToMB, mbToBytes, bpsToKB, kbToBps }

// 协议方案
export const HOST_SCHEMES = [
  { value: 'http', label: 'HTTP' },
  { value: 'https', label: 'HTTPS' },
  { value: 'all', label: 'HTTP + HTTPS' },
]

// 后端域名资源(回显;对齐 nodeHostResourcePayload)
export interface Host {
  id: number
  revision?: number
  client_id: number
  host: string
  target?: string
  scheme?: string
  remark?: string
  is_close?: boolean
  run_status?: boolean
  // TLS / 证书
  https_just_proxy?: boolean
  tls_offload?: boolean
  auto_ssl?: boolean
  auto_https?: boolean
  auto_cors?: boolean
  compat_mode?: boolean
  target_is_https?: boolean
  cert_type?: string
  cert_hash?: string
  cert_file?: string
  key_file?: string
  // 路由 / 转发
  location?: string
  path_rewrite?: string
  redirect_url?: string
  host_change?: string
  header?: string
  resp_header?: string
  auth?: string
  proxy_protocol?: number
  local_proxy?: boolean
  // ACL / 限制
  entry_acl_mode?: number
  entry_acl_rules?: string
  flow_limit_total_bytes?: number
  rate_limit_total_bps?: number
  max_connections?: number
  expire_at?: number
  service_total_bytes?: number
}

// 创建 / 编辑共用请求体(对齐后端 nodeHostWriteRequest)
export interface HostInput {
  client_id: number
  host: string
  target?: string
  scheme?: string
  remark?: string
  https_just_proxy?: boolean
  tls_offload?: boolean
  auto_ssl?: boolean
  auto_https?: boolean
  auto_cors?: boolean
  compat_mode?: boolean
  target_is_https?: boolean
  cert_file?: string
  key_file?: string
  location?: string
  path_rewrite?: string
  redirect_url?: string
  host_change?: string
  header?: string
  resp_header?: string
  auth?: string
  proxy_protocol?: number
  local_proxy?: boolean
  entry_acl_mode?: number
  entry_acl_rules?: string
  flow_limit_total_bytes?: number
  rate_limit_total_bps?: number
  max_connections?: number
  expire_at?: string
  expected_revision?: number
  reset_flow?: boolean
}

// 兼容旧引用
export type CreateHostInput = HostInput

export async function fetchHosts(params: { offset?: number; limit?: number; search?: string }) {
  const res = await apiGet<Host[]>('/api/hosts', { params })
  return { list: res.data || [], pagination: res.meta?.pagination }
}

export async function createHost(input: HostInput) {
  return (await apiPost('/api/hosts', input)).data
}

export async function updateHost(id: number, input: HostInput) {
  return (await apiPost(`/api/hosts/${id}/actions/update`, input)).data
}

export async function deleteHost(id: number) {
  await apiPost(`/api/hosts/${id}/actions/delete`)
}

export async function startHost(id: number) {
  await apiPost(`/api/hosts/${id}/actions/start`)
}

export async function stopHost(id: number) {
  await apiPost(`/api/hosts/${id}/actions/stop`)
}

// 更新域名的证书配置（手动上传 PEM 或开启自动 SSL）。
// 后端 EditHost 需要完整域名字段，故合并现有 host 字段后再提交，避免域名被清空导致冲突。
export async function updateHostCert(
  host: Host,
  patch: { cert_file?: string; key_file?: string; auto_ssl?: boolean; auto_https?: boolean },
) {
  await apiPost(`/api/hosts/${host.id}/actions/update`, {
    client_id: host.client_id,
    host: host.host,
    target: host.target || '',
    scheme: host.scheme || 'http',
    remark: host.remark || '',
    ...patch,
  })
}

// 为域名生成自签证书（申请信息可填或留空自动生成）
export async function generateSelfSignedCert(input: {
  host: string
  common_name?: string
  org?: string
  days?: number
}): Promise<{ cert: string; key: string }> {
  return (await apiPost<{ cert: string; key: string }>('/api/saas/certs/self-signed', input)).data
}
