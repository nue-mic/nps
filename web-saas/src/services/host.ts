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
