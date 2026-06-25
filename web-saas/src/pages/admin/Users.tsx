import { useEffect, useRef, useState } from 'react'
import {
  PageContainer,
  ProTable,
  DrawerForm,
  ProFormDigit,
  ProFormText,
  ProFormSelect,
  type ActionType,
  type ProColumns,
} from '@ant-design/pro-components'
import { Button, Tag, App as AntApp, Space } from 'antd'
import { ClockCircleOutlined, UserAddOutlined, GiftOutlined, WalletOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { adminListUsers, adminBulkRenew, adminCreateUser, adminAssignPackage, adminListProducts, type SaasUser } from '@/services/admin'
import { adminAdjustBalance } from '@/services/wallet'
import { ProFormText as PFText } from '@ant-design/pro-components'
import type { Product } from '@/services/commerce'
import { DRAWER_WIDTH } from '@/constants/ui'

export default function AdminUsers() {
  const actionRef = useRef<ActionType>()
  const { message } = AntApp.useApp()
  const [selected, setSelected] = useState<number[]>([])
  const [products, setProducts] = useState<Product[]>([])

  useEffect(() => {
    adminListProducts().then((r) => setProducts(r.products))
  }, [])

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
      width: 160,
      render: (_, r) => (r.expire_at && r.expire_at > 0 ? dayjs(r.expire_at * 1000).format('YYYY-MM-DD') : '永久'),
    },
    { title: '实例上限', dataIndex: 'max_clients', width: 90 },
    {
      title: '操作',
      key: 'op',
      width: 200,
      render: (_, r) => (
        <Space size={0}>
          <DrawerForm
            title={`为用户 ${r.username} 分配套餐`}
            trigger={
              <Button size="small" type="link" icon={<GiftOutlined />} data-testid={`assign-${r.id}`}>
                分配套餐
              </Button>
            }
            drawerProps={{ destroyOnClose: true }}
            width={DRAWER_WIDTH}
            onFinish={async (v: { product_id: number }) => {
              try {
                const res = await adminAssignPackage(r.id, Number(v.product_id))
                message.success(`已为 ${r.username} 开通：${(res as { product_name?: string })?.product_name ?? ''}`)
                actionRef.current?.reload()
                return true
              } catch (e) {
                message.error((e as Error).message)
                return false
              }
            }}
          >
            <ProFormSelect
              name="product_id"
              label="选择套餐"
              rules={[{ required: true }]}
              options={products.map((p) => ({ value: p.id, label: `${p.name} (¥${(p.price_cents / 100).toFixed(2)})` }))}
            />
          </DrawerForm>
          <DrawerForm
            title={`调整 ${r.username} 的余额`}
            trigger={
              <Button size="small" type="link" icon={<WalletOutlined />} data-testid={`balance-${r.id}`}>
                调整余额
              </Button>
            }
            drawerProps={{ destroyOnClose: true }}
            width={DRAWER_WIDTH}
            onFinish={async (v: { amount_yuan: number; remark: string }) => {
              try {
                await adminAdjustBalance(r.id, Math.round(Number(v.amount_yuan) * 100), v.remark || '')
                message.success('余额已调整')
                return true
              } catch (e) {
                message.error((e as Error).message)
                return false
              }
            }}
          >
            <ProFormDigit
              name="amount_yuan"
              label="调整金额(元)"
              tooltip="正数为增加，负数为扣减"
              rules={[{ required: true }]}
              fieldProps={{ precision: 2 }}
            />
            <PFText name="remark" label="备注" />
          </DrawerForm>
        </Space>
      ),
    },
  ]

  return (
    <PageContainer title="用户管理" subTitle="手动建用户、分配套餐、批量续费">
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
          <DrawerForm
            key="create"
            title="新建用户"
            trigger={
              <Button type="primary" icon={<UserAddOutlined />} data-testid="new-user">
                新建用户
              </Button>
            }
            drawerProps={{ destroyOnClose: true }}
            width={DRAWER_WIDTH}
            onFinish={async (v: { username: string; password: string }) => {
              try {
                await adminCreateUser(v.username, v.password)
                message.success('用户已创建')
                actionRef.current?.reload()
                return true
              } catch (e) {
                message.error((e as Error).message)
                return false
              }
            }}
          >
            <ProFormText name="username" label="用户名" rules={[{ required: true }]} />
            <ProFormText.Password name="password" label="密码" rules={[{ required: true, min: 6 }]} />
          </DrawerForm>,
          <DrawerForm
            key="renew"
            title={`批量续费（已选 ${selected.length} 个用户）`}
            trigger={
              <Button icon={<ClockCircleOutlined />} disabled={selected.length === 0} data-testid="bulk-renew">
                批量续费
              </Button>
            }
            drawerProps={{ destroyOnClose: true }}
            width={DRAWER_WIDTH}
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
          </DrawerForm>,
        ]}
      />
    </PageContainer>
  )
}
