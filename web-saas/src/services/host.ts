import { apiGet, apiPost } from './api'

export interface Host {
  id: number
  client_id: number
  host: string
  target?: string
  scheme?: string
  remark?: string
  is_close?: boolean
  auto_ssl?: boolean
  auto_https?: boolean
  cert_type?: number
  cert_hash?: string
  service_total_bytes?: number
}

export interface CreateHostInput {
  client_id: number
  host: string
  target?: string
  scheme?: string
  remark?: string
  auto_https?: boolean
  auto_ssl?: boolean
}

export async function fetchHosts(params: { offset?: number; limit?: number; search?: string }) {
  const res = await apiGet<Host[]>('/api/hosts', { params })
  return { list: res.data || [], pagination: res.meta?.pagination }
}

export async function createHost(input: CreateHostInput) {
  return (await apiPost('/api/hosts', input)).data
}

export async function deleteHost(id: number) {
  await apiPost(`/api/hosts/${id}/actions/delete`)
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
