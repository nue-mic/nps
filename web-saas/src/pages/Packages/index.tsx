import { useEffect, useRef, useState } from 'react'
import {
  PageContainer,
  ProTable,
  DrawerForm,
  ProFormSelect,
  type ActionType,
  type ProColumns,
} from '@ant-design/pro-components'
import { Button, Tag, App as AntApp, Alert } from 'antd'
import { LinkOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { fetchPackages, bindPackage, type UserPackage } from '@/services/package'
import { fetchClients } from '@/services/auth'
import type { NpsClient } from '@/services/types'
import { DRAWER_WIDTH } from '@/constants/ui'

const statusTag: Record<string, { c: string; t: string }> = {
  unbound: { c: 'gold', t: '待绑定' },
  bound: { c: 'success', t: '已绑定' },
  expired: { c: 'default', t: '已过期' },
  refunded: { c: 'default', t: '已退款' },
}

export default function PackagesPage() {
  const actionRef = useRef<ActionType>()
  const { message } = AntApp.useApp()
  const [clients, setClients] = useState<NpsClient[]>([])

  useEffect(() => {
    fetchClients({ offset: 0, limit: 100 }).then((r) => setClients(r.list)).catch(() => {})
  }, [])

  const reload = () => actionRef.current?.reload()

  const columns: ProColumns<UserPackage>[] = [
    { title: 'ID', dataIndex: 'id', width: 64 },
    { title: '套餐', dataIndex: 'product_name', ellipsis: true },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (_, r) => <Tag color={statusTag[r.status]?.c}>{statusTag[r.status]?.t || r.status}</Tag>,
    },
    {
      title: '绑定实例',
      dataIndex: 'bound_client_id',
      width: 110,
      render: (_, r) => (r.bound_client_id ? `#${r.bound_client_id}` : '—'),
    },
    {
      title: '到期时间',
      dataIndex: 'expire_at',
      width: 180,
      render: (_, r) => (r.expire_at ? dayjs(r.expire_at).format('YYYY-MM-DD HH:mm') : '—'),
    },
    {
      title: '操作',
      key: 'op',
      width: 120,
      render: (_, r) =>
        r.status === 'unbound' ? (
          <DrawerForm
            title={`绑定套餐「${r.product_name}」到实例`}
            width={DRAWER_WIDTH}
            trigger={
              <Button type="link" size="small" icon={<LinkOutlined />} data-testid={`bind-${r.id}`}>
                绑定实例
              </Button>
            }
            drawerProps={{ destroyOnClose: true }}
            onFinish={async (v: { client_id: number }) => {
              try {
                await bindPackage(r.id, Number(v.client_id))
                message.success('套餐已绑定并生效')
                reload()
                return true
              } catch (e) {
                message.error((e as Error).message)
                return false
              }
            }}
          >
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message="绑定后套餐权益（带宽 / 流量 / 到期等）将一次性套用到所选实例，且不可更改绑定，请谨慎选择。"
            />
            <ProFormSelect
              name="client_id"
              label="目标实例"
              rules={[{ required: true, message: '请选择要绑定的实例' }]}
              options={clients.map((c) => ({ value: c.id, label: `${c.remark || '未命名实例'} (ID:${c.id})` }))}
            />
          </DrawerForm>
        ) : (
          <span style={{ color: '#999' }}>—</span>
        ),
    },
  ]

  return (
    <PageContainer title="我的套餐" subTitle="池中套餐与绑定状态（购买/兑换的 pool_bind 套餐在此绑定到实例）">
      <ProTable<UserPackage>
        actionRef={actionRef}
        rowKey="id"
        search={false}
        options={{ reload: true }}
        columns={columns}
        request={async () => {
          const list = await fetchPackages()
          return { data: list, success: true, total: list.length }
        }}
        pagination={{ pageSize: 10 }}
      />
    </PageContainer>
  )
}
