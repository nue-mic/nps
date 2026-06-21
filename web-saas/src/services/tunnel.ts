import { apiGet, apiPost } from './api'

// ── 隧道类型(value 对齐后端 Tunnel.Mode 取值;http/socks5 由 mixProxy + 开关表达) ──
export const TUNNEL_MODES = [
  { value: 'tcp', label: 'TCP 隧道' },
  { value: 'udp', label: 'UDP 隧道' },
  { value: 'mixProxy', label: '混合代理 (HTTP/SOCKS5)' },
  { value: 'secret', label: '私密代理' },
  { value: 'p2p', label: 'P2P 隧道' },
  { value: 'file', label: '文件服务' },
] as const

// 每种类型的用途说明(让用户一看就懂,文案借鉴原版 info-casexxx)
export const TUNNEL_MODE_TIPS: Record<string, string> = {
  tcp: '把内网的某个 TCP 服务映射到服务端公网端口,外网访问该端口即可直达内网服务。',
  udp: '把内网的某个 UDP 服务映射到服务端公网端口,适用于 DNS、游戏等 UDP 应用。',
  mixProxy:
    '在服务端开放一个端口,同时提供 HTTP / SOCKS5 代理。通过它即可访问客户端所在内网的任意资源,无需逐个映射。',
  secret: '点对点私密隧道,不在服务端开放端口;访问方需使用相同密钥的客户端连接,安全性更高。',
  p2p: 'P2P 直连隧道,两端凭相同密钥打洞直连,流量不经服务端中转,延迟更低。',
  file: '把客户端的某个本地目录作为文件服务,通过服务端端口在线访问与下载。',
}

// 目标类型(secret/p2p 专用)
export const TARGET_TYPES = [
  { value: 'all', label: '全部' },
  { value: 'tcp', label: 'TCP' },
  { value: 'udp', label: 'UDP' },
]

// 访问控制 / 代理协议下拉
export const ACL_MODES = [
  { value: 0, label: '关闭' },
  { value: 1, label: '白名单' },
  { value: 2, label: '黑名单' },
]
export const PROXY_PROTOCOLS = [
  { value: 0, label: '关闭' },
  { value: 1, label: 'v1 (文本)' },
  { value: 2, label: 'v2 (二进制)' },
]

// 后端隧道资源(GET 回显;字段对齐 nodeTunnelResourcePayload)
export interface Tunnel {
  id: number
  revision?: number
  client_id: number
  port: number
  server_ip?: string
  mode: string
  status: boolean
  run_status?: boolean
  remark?: string
  target_type?: string
  target?: string
  password?: string
  local_path?: string
  strip_pre?: string
  local_proxy?: boolean
  proxy_protocol?: number
  auth?: string
  is_http?: boolean
  enable_http?: boolean
  enable_socks5?: boolean
  entry_acl_mode?: number
  entry_acl_rules?: string
  dest_acl_mode?: number
  dest_acl_rules?: string
  flow_limit_total_bytes?: number
  rate_limit_total_bps?: number
  max_connections?: number
  expire_at?: number
  now_conn?: number
  service_total_bytes?: number
}

// 创建 / 编辑共用请求体(对齐后端 nodeTunnelWriteRequest)
export interface TunnelInput {
  client_id: number
  mode: string
  port?: number
  server_ip?: string
  target_type?: string
  target?: string
  password?: string
  local_path?: string
  strip_pre?: string
  local_proxy?: boolean
  proxy_protocol?: number
  auth?: string
  enable_http?: boolean
  enable_socks5?: boolean
  entry_acl_mode?: number
  entry_acl_rules?: string
  dest_acl_mode?: number
  dest_acl_rules?: string
  flow_limit_total_bytes?: number
  rate_limit_total_bps?: number
  max_connections?: number
  expire_at?: string
  remark?: string
  expected_revision?: number
  reset_flow?: boolean
}

// ── 单位换算 helper(UI 用 MB / KB·s⁻¹,后端用字节 / 字节·s⁻¹) ──
const MB = 1024 * 1024
const KB = 1024
export const bytesToMB = (b?: number) => (b && b > 0 ? Math.round((b / MB) * 100) / 100 : undefined)
export const mbToBytes = (mb?: number) => (mb && mb > 0 ? Math.round(mb * MB) : 0)
export const bpsToKB = (bps?: number) => (bps && bps > 0 ? Math.round(bps / KB) : undefined)
export const kbToBps = (kb?: number) => (kb && kb > 0 ? Math.round(kb * KB) : 0)

export async function fetchTunnels(params: { offset?: number; limit?: number; search?: string }) {
  const res = await apiGet<Tunnel[]>('/api/tunnels', { params })
  return { list: res.data || [], pagination: res.meta?.pagination }
}

export async function createTunnel(input: TunnelInput) {
  const res = await apiPost('/api/tunnels', input)
  return res.data
}

export async function updateTunnel(id: number, input: TunnelInput) {
  const res = await apiPost(`/api/tunnels/${id}/actions/update`, input)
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

export async function clearTunnel(id: number) {
  await apiPost(`/api/tunnels/${id}/actions/clear`)
}
