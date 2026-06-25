import ReactECharts from 'echarts-for-react'
import { Empty } from 'antd'
import type { UsageSnapshot } from '@/services/usage'

function fmtBytes(n: number): string {
  if (!n || n <= 0) return '0 B'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let v = n
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(1)} ${u[i]}`
}

export default function UsageChart({ data }: { data: UsageSnapshot[] }) {
  if (!data || data.length === 0) {
    return <Empty description="暂无用量数据，使用后将逐日累积趋势" image={Empty.PRESENTED_IMAGE_SIMPLE} />
  }
  const days = data.map((d) => d.day)
  const flow = data.map((d) => d.total_flow_bytes)
  const online = data.map((d) => d.online_count)

  const option = {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      formatter: (params: { axisValue: string; seriesName: string; value: number; marker: string }[]) => {
        const lines = params.map((p) => {
          const val = p.seriesName === '总流量' ? fmtBytes(p.value) : p.value
          return `${p.marker}${p.seriesName}: ${val}`
        })
        return `${params[0].axisValue}<br/>${lines.join('<br/>')}`
      },
    },
    legend: { data: ['总流量', '在线实例'], textStyle: { color: '#93a4b7' }, top: 0 },
    grid: { left: 50, right: 50, top: 36, bottom: 28 },
    xAxis: {
      type: 'category',
      data: days,
      axisLine: { lineStyle: { color: '#2a323c' } },
      axisLabel: { color: '#93a4b7' },
    },
    yAxis: [
      {
        type: 'value',
        name: '流量',
        axisLabel: { color: '#93a4b7', formatter: (v: number) => fmtBytes(v) },
        splitLine: { lineStyle: { color: '#1f2730' } },
      },
      {
        type: 'value',
        name: '在线',
        minInterval: 1,
        axisLabel: { color: '#93a4b7' },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: '总流量',
        type: 'line',
        smooth: true,
        symbol: 'circle',
        data: flow,
        itemStyle: { color: '#14b8a6' },
        areaStyle: { color: 'rgba(20,184,166,0.15)' },
      },
      {
        name: '在线实例',
        type: 'line',
        smooth: true,
        yAxisIndex: 1,
        data: online,
        itemStyle: { color: '#2f6feb' },
      },
    ],
  }

  return <ReactECharts option={option} style={{ height: 300 }} notMerge data-testid="usage-chart" />
}
