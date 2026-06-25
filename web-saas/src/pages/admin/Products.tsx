import { useRef } from 'react'
import {
  PageContainer,
  ProTable,
  DrawerForm,
  ProFormText,
  ProFormDigit,
  ProFormSelect,
  type ActionType,
  type ProColumns,
} from '@ant-design/pro-components'
import { Button, Tag, App as AntApp, Popconfirm } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import {
  adminListProducts,
  adminCreateProduct,
  adminDeleteProduct,
} from '@/services/admin'
import { yuan, type Product } from '@/services/commerce'
import { DRAWER_WIDTH } from '@/constants/ui'

const typeOptions = [
  { value: 'subscription', label: '订阅套餐' },
  { value: 'trial', label: '免费试用' },
  { value: 'addon', label: '加量包' },
  { value: 'code', label: '卡密商品' },
]

export default function AdminProducts() {
  const actionRef = useRef<ActionType>()
  const { message } = AntApp.useApp()

  const columns: ProColumns<Product>[] = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '名称', dataIndex: 'name', ellipsis: true },
    {
      title: '类型',
      dataIndex: 'type',
      width: 100,
      render: (_, r) => <Tag color="cyan">{typeOptions.find((t) => t.value === r.type)?.label || r.type}</Tag>,
    },
    { title: '时长(天)', dataIndex: 'duration_days', width: 90 },
    { title: '价格', dataIndex: 'price_cents', width: 100, render: (_, r) => `¥${yuan(r.price_cents)}` },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (_, r) => (r.status === 1 ? <Tag color="success">上架</Tag> : <Tag>下架</Tag>),
    },
    {
      title: '操作',
      key: 'op',
      width: 90,
      render: (_, r) => (
        <Popconfirm
          title="确认删除该商品？"
          onConfirm={async () => {
            await adminDeleteProduct(r.id)
            message.success('已删除')
            actionRef.current?.reload()
          }}
        >
          <Button size="small" danger type="link">
            删除
          </Button>
        </Popconfirm>
      ),
    },
  ]

  return (
    <PageContainer title="商品管理" subTitle="管理套餐商品（独立商品管理）">
      <ProTable<Product>
        actionRef={actionRef}
        rowKey="id"
        search={false}
        options={{ reload: true }}
        columns={columns}
        request={async () => {
          const { products } = await adminListProducts()
          return { data: products, success: true, total: products.length }
        }}
        toolBarRender={() => [
          <DrawerForm
            key="add"
            title="新建商品"
            trigger={
              <Button type="primary" icon={<PlusOutlined />} data-testid="new-product">
                新建商品
              </Button>
            }
            initialValues={{ type: 'subscription', status: 1, group_id: 1 }}
            drawerProps={{ destroyOnClose: true }}
            width={DRAWER_WIDTH}
            onFinish={async (v: Record<string, unknown>) => {
              try {
                const ent = {
                  rate_limit_bps: Math.round((Number(v.bandwidth_mbps) || 0) * 1024 * 1024) / 8,
                  max_tunnels: Number(v.max_tunnels) || 0,
                  max_clients: 1,
                }
                await adminCreateProduct({
                  group_id: Number(v.group_id) || 1,
                  name: String(v.name),
                  type: String(v.type),
                  duration_days: Number(v.duration_days) || 0,
                  price_cents: Math.round((Number(v.price_yuan) || 0) * 100),
                  entitlements: JSON.stringify(ent),
                  status: Number(v.status),
                } as Partial<Product>)
                message.success('商品已创建')
                actionRef.current?.reload()
                return true
              } catch (e) {
                message.error((e as Error).message)
                return false
              }
            }}
          >
            <ProFormText name="name" label="商品名称" rules={[{ required: true }]} placeholder="如 8Mbps 年付套餐" />
            <ProFormSelect name="type" label="类型" options={typeOptions} rules={[{ required: true }]} />
            <ProFormDigit name="group_id" label="分组ID" min={1} initialValue={1} />
            <ProFormDigit name="duration_days" label="时长(天)" min={0} />
            <ProFormDigit name="price_yuan" label="价格(元)" min={0} fieldProps={{ precision: 2 }} />
            <ProFormDigit name="bandwidth_mbps" label="带宽(Mbps)" min={0} />
            <ProFormDigit name="max_tunnels" label="隧道数" min={0} />
            <ProFormSelect
              name="status"
              label="状态"
              options={[
                { value: 1, label: '上架' },
                { value: 0, label: '下架' },
              ]}
            />
          </DrawerForm>,
        ]}
      />
    </PageContainer>
  )
}
