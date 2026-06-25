import { useEffect, useRef, useState } from 'react'
import { PageContainer, ProTable, type ActionType, type ProColumns } from '@ant-design/pro-components'
import { Tag, Button, App as AntApp } from 'antd'
import dayjs from 'dayjs'
import { fetchOrders, payOrder, simulatePay, yuan, type Order } from '@/services/commerce'
import { fetchPublicSettings, FEATURE, featureOn, type PublicSettings } from '@/services/admin'

const statusTag: Record<string, { color: string; text: string }> = {
  pending: { color: 'gold', text: '待支付' },
  paid: { color: 'green', text: '已支付' },
  closed: { color: 'default', text: '已关闭' },
  refunded: { color: 'red', text: '已退款' },
}

export default function OrdersPage() {
  const actionRef = useRef<ActionType>()
  const { message, modal } = AntApp.useApp()
  const [pub, setPub] = useState<PublicSettings>({})
  useEffect(() => {
    fetchPublicSettings().then(setPub).catch(() => {})
  }, [])
  // 「去支付」首步走 payOrder（受在线支付开关控制）；模拟支付为兜底（受模拟支付开关控制）。
  const canOnline = featureOn(pub, FEATURE.onlinePay)
  const canSimulate = featureOn(pub, FEATURE.simulatePay)

  const handlePay = async (order: Order) => {
    try {
      const pay = await payOrder(order.order_no)
      if (pay.method === 'redirect' && pay.pay_url) {
        window.location.href = pay.pay_url
        return
      }
      if (pay.method === 'qrcode' && pay.qrcode) {
        message.info('请使用手机扫码完成支付')
        window.open(pay.pay_url || pay.qrcode, '_blank')
        return
      }
      if (!canSimulate) {
        message.error('请完成在线支付')
        return
      }
      modal.confirm({
        title: '确认支付',
        content: `订单 ${order.order_no}，金额 ¥${yuan(order.amount_cents)}（测试通道）`,
        okText: '模拟支付成功',
        onOk: async () => {
          await simulatePay(order.order_no)
          message.success('支付成功')
          actionRef.current?.reload()
        },
      })
    } catch (e) {
      message.error((e as Error).message)
    }
  }

  const columns: ProColumns<Order>[] = [
    { title: '订单号', dataIndex: 'order_no', copyable: true, width: 200 },
    { title: '套餐', dataIndex: 'product_name', ellipsis: true },
    {
      title: '金额',
      dataIndex: 'amount_cents',
      width: 110,
      render: (_, r) => <b style={{ color: '#14b8a6' }}>¥{yuan(r.amount_cents)}</b>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (_, r) => {
        const s = statusTag[r.status] || { color: 'default', text: r.status }
        return <Tag color={s.color}>{s.text}</Tag>
      },
    },
    {
      title: '下单时间',
      dataIndex: 'created_at',
      width: 180,
      render: (_, r) => (r.created_at ? dayjs(r.created_at).format('YYYY-MM-DD HH:mm') : '-'),
    },
    {
      title: '操作',
      key: 'op',
      width: 120,
      render: (_, r) =>
        r.status === 'pending' && canOnline ? (
          <Button size="small" type="primary" onClick={() => handlePay(r)} data-testid={`pay-${r.order_no}`}>
            去支付
          </Button>
        ) : (
          <span style={{ color: 'rgba(255,255,255,.4)' }}>—</span>
        ),
    },
  ]

  return (
    <PageContainer title="我的订单" subTitle="查看与管理您的购买订单">
      <ProTable<Order>
        actionRef={actionRef}
        rowKey="order_no"
        columns={columns}
        search={false}
        options={{ reload: true }}
        request={async () => {
          const list = await fetchOrders()
          return { data: list, success: true, total: list.length }
        }}
        pagination={{ pageSize: 10 }}
      />
    </PageContainer>
  )
}
