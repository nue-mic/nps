import { apiGet } from './api'

export interface UsageSnapshot {
  day: string
  total_flow_bytes: number
  instance_count: number
  online_count: number
}

export interface UsageTrend {
  trend: UsageSnapshot[]
  current: { total_flow_bytes: number; instance_count: number; online_count: number }
}

export async function fetchUsageTrend(): Promise<UsageTrend> {
  return (await apiGet<UsageTrend>('/api/saas/usage/trend')).data
}
