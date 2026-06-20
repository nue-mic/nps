import { PageContainer, ProTable, type ProColumns } from '@ant-design/pro-components'
import { Tag } from 'antd'
import dayjs from 'dayjs'
import { adminListOrders } from '@/services/admin'
import { yuan, type Order } from '@/services/commerce'

const st: Record<string, { c: string; t: string }> = {
  pending: { c: 'gold', t: '待支付' },
  paid: { c: 'green', t: '已支付' },
  closed: { c: 'default', t: '已关闭' },
  refunded: { c: 'red', t: '已退款' },
}

export default function AdminOrders() {
  const columns: ProColumns<Order>[] = [
    { title: '订单号', dataIndex: 'order_no', copyable: true, width: 190 },
    { title: '套餐', dataIndex: 'product_name', ellipsis: true },
    { title: '金额', dataIndex: 'amount_cents', width: 100, render: (_, r) => `¥${yuan(r.amount_cents)}` },
    { title: '通道', dataIndex: 'pay_channel', width: 90 },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (_, r) => <Tag color={st[r.status]?.c}>{st[r.status]?.t || r.status}</Tag>,
    },
    {
      title: '下单时间',
      dataIndex: 'created_at',
      width: 170,
      render: (_, r) => (r.created_at ? dayjs(r.created_at).format('YYYY-MM-DD HH:mm') : '-'),
    },
  ]
  return (
    <PageContainer title="订单管理" subTitle="全部订单与对账">
      <ProTable<Order>
        rowKey="order_no"
        search={false}
        options={{ reload: true }}
        columns={columns}
        request={async () => {
          const list = await adminListOrders()
          return { data: list, success: true, total: list.length }
        }}
      />
    </PageContainer>
  )
}
