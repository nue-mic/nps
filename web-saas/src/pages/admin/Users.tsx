import { useRef, useState } from 'react'
import { PageContainer, ProTable, ModalForm, ProFormDigit, type ActionType, type ProColumns } from '@ant-design/pro-components'
import { Button, Tag, App as AntApp } from 'antd'
import { ClockCircleOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { adminListUsers, adminBulkRenew, type SaasUser } from '@/services/admin'

export default function AdminUsers() {
  const actionRef = useRef<ActionType>()
  const { message } = AntApp.useApp()
  const [selected, setSelected] = useState<number[]>([])

  const columns: ProColumns<SaasUser>[] = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '用户名', dataIndex: 'username' },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (_, r) => (r.status === 1 ? <Tag color="success">正常</Tag> : <Tag>停用</Tag>),
    },
    {
      title: '到期时间',
      dataIndex: 'expire_at',
      width: 170,
      render: (_, r) => (r.expire_at && r.expire_at > 0 ? dayjs(r.expire_at * 1000).format('YYYY-MM-DD') : '永久'),
    },
    { title: '实例上限', dataIndex: 'max_clients', width: 90 },
  ]

  return (
    <PageContainer title="用户管理" subTitle="NPS 用户有效期与批量续费">
      <ProTable<SaasUser>
        actionRef={actionRef}
        rowKey="id"
        search={false}
        options={{ reload: true }}
        columns={columns}
        rowSelection={{ onChange: (keys) => setSelected(keys as number[]) }}
        request={async () => {
          const list = await adminListUsers()
          return { data: list, success: true, total: list.length }
        }}
        toolBarRender={() => [
          <ModalForm
            key="renew"
            title={`批量续费（已选 ${selected.length} 个用户）`}
            trigger={
              <Button type="primary" icon={<ClockCircleOutlined />} disabled={selected.length === 0} data-testid="bulk-renew">
                批量续费
              </Button>
            }
            modalProps={{ destroyOnClose: true }}
            onFinish={async (v: { days: number }) => {
              try {
                const r = await adminBulkRenew(selected, Number(v.days))
                message.success(`已为 ${selected.length} 个用户的 ${(r as { renewed_clients?: number })?.renewed_clients ?? 0} 个实例续费`)
                actionRef.current?.reload()
                return true
              } catch (e) {
                message.error((e as Error).message)
                return false
              }
            }}
          >
            <ProFormDigit name="days" label="续费天数" min={1} max={3650} initialValue={30} rules={[{ required: true }]} />
          </ModalForm>,
        ]}
      />
    </PageContainer>
  )
}
