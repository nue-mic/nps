import { useRef, useState } from 'react'
import { PageContainer, ProTable, type ActionType, type ProColumns } from '@ant-design/pro-components'
import { Tag, Button, Typography } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import dayjs from 'dayjs'
import { fetchClients } from '@/services/auth'
import type { NpsClient } from '@/services/types'
import InstanceModal from '@/components/InstanceModal'

function fmtBytes(n?: number): string {
  if (!n || n <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let v = n
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(2)} ${units[i]}`
}

export default function InstancesPage() {
  const actionRef = useRef<ActionType>()
  const navigate = useNavigate()
  const [detail, setDetail] = useState<NpsClient | null>(null)

  const columns: ProColumns<NpsClient>[] = [
    { title: '实例ID', dataIndex: 'id', width: 90, copyable: true },
    {
      title: '名称/备注',
      dataIndex: 'remark',
      ellipsis: true,
      render: (_, r) => r.remark || <Typography.Text type="secondary">未命名实例</Typography.Text>,
    },
    {
      title: '状态',
      dataIndex: 'is_connect',
      width: 110,
      hideInSearch: true,
      render: (_, r) =>
        r.is_connect ? <Tag color="success">在线</Tag> : <Tag color="default">离线</Tag>,
    },
    {
      title: '到期时间',
      dataIndex: 'expire_at',
      width: 180,
      hideInSearch: true,
      render: (_, r) =>
        r.expire_at && r.expire_at > 0 ? dayjs(r.expire_at * 1000).format('YYYY-MM-DD HH:mm') : '永久',
    },
    {
      title: '已用流量',
      key: 'flow',
      width: 140,
      hideInSearch: true,
      render: (_, r) => fmtBytes((r.flow?.export_flow || 0) + (r.flow?.inlet_flow || 0)),
    },
    {
      title: '操作',
      key: 'op',
      width: 160,
      hideInSearch: true,
      render: (_, r) => [
        <Button key="renew" size="small" type="primary" onClick={() => navigate('/store')}>
          续费
        </Button>,
        <Button
          key="manage"
          size="small"
          style={{ marginLeft: 8 }}
          onClick={() => setDetail(r)}
          data-testid={`manage-${r.id}`}
        >
          管理
        </Button>,
      ],
    },
  ]

  return (
    <PageContainer title="实例管理" subTitle="管理您的内网穿透客户端实例">
      <ProTable<NpsClient>
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        cardProps={{ bodyStyle: { padding: 0 } }}
        search={{ labelWidth: 'auto' }}
        options={{ reload: true, density: true, setting: true }}
        toolBarRender={() => [
          <Button key="reload" icon={<ReloadOutlined />} onClick={() => actionRef.current?.reload()}>
            刷新
          </Button>,
        ]}
        request={async (params) => {
          const offset = ((params.current || 1) - 1) * (params.pageSize || 10)
          const res = await fetchClients({
            offset,
            limit: params.pageSize || 10,
            search: (params.remark as string) || undefined,
          })
          return {
            data: res.list,
            success: true,
            total: res.pagination?.total ?? res.list.length,
          }
        }}
        pagination={{ pageSize: 10, showSizeChanger: true }}
        data-testid="instances-table"
      />
      <InstanceModal instance={detail} open={!!detail} onClose={() => setDetail(null)} />
    </PageContainer>
  )
}
