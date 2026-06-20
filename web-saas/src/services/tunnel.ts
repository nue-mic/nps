import { apiGet, apiPost } from './api'

export interface Tunnel {
  id: number
  client_id: number
  port: number
  mode: string
  status: boolean
  run_status?: boolean
  remark?: string
  target?: string
  target_type?: string
  service_total_bytes?: number
}

export interface CreateTunnelInput {
  client_id: number
  mode: string
  port: number
  target?: string
  remark?: string
}

export const TUNNEL_MODES = [
  { value: 'tcp', label: 'TCP 隧道' },
  { value: 'udp', label: 'UDP 隧道' },
  { value: 'socks5', label: 'SOCKS5 代理' },
  { value: 'httpProxy', label: 'HTTP 代理' },
  { value: 'secret', label: '私密代理' },
  { value: 'p2p', label: 'P2P 隧道' },
]

export async function fetchTunnels(params: { offset?: number; limit?: number; search?: string }) {
  const res = await apiGet<Tunnel[]>('/api/tunnels', { params })
  return { list: res.data || [], pagination: res.meta?.pagination }
}

export async function createTunnel(input: CreateTunnelInput) {
  const res = await apiPost('/api/tunnels', input)
  return res.data
}

export async function deleteTunnel(id: number) {
  await apiPost(`/api/tunnels/${id}/actions/delete`)
}

export async function startTunnel(id: number) {
  await apiPost(`/api/tunnels/${id}/actions/start`)
}

export async function stopTunnel(id: number) {
  await apiPost(`/api/tunnels/${id}/actions/stop`)
}
