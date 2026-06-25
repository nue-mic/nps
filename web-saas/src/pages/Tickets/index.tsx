import { useEffect, useRef, useState } from 'react'
import {
  PageContainer,
  ProTable,
  DrawerForm,
  ProFormText,
  ProFormSelect,
  ProFormTextArea,
  type ActionType,
  type ProColumns,
} from '@ant-design/pro-components'
import { Button, Tag, App as AntApp, Drawer, Input, Space, Typography, Empty, Alert } from 'antd'
import { PlusOutlined, CustomerServiceOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import {
  fetchTickets,
  fetchTicket,
  createTicket,
  replyTicket,
  closeTicket,
  type Ticket,
  type TicketMessage,
} from '@/services/ticket'
import { fetchPublicSettings, FEATURE, featureOn, type PublicSettings } from '@/services/admin'
import { DRAWER_WIDTH } from '@/constants/ui'

const statusTag: Record<string, { c: string; t: string }> = {
  open: { c: 'gold', t: '待处理' },
  replied: { c: 'green', t: '已回复' },
  closed: { c: 'default', t: '已关闭' },
}
const catLabel: Record<string, string> = { billing: '财务', technical: '技术', other: '其他' }

export default function TicketsPage({ admin = false }: { admin?: boolean }) {
  const actionRef = useRef<ActionType>()
  const { message } = AntApp.useApp()
  const [cur, setCur] = useState<Ticket | null>(null)
  const [msgs, setMsgs] = useState<TicketMessage[]>([])
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [pub, setPub] = useState<PublicSettings>({})
  const canTicket = featureOn(pub, FEATURE.ticket)

  const openDetail = async (t: Ticket) => {
    setCur(t)
    const d = await fetchTicket(t.id, admin)
    setMsgs(d.messages || [])
  }

  useEffect(() => {
    if (!cur) setMsgs([])
  }, [cur])

  useEffect(() => {
    fetchPublicSettings().then(setPub).catch(() => {})
  }, [])

  const sendReply = async () => {
    if (!cur || !reply.trim()) return
    setBusy(true)
    try {
      await replyTicket(cur.id, reply.trim(), admin)
      setReply('')
      const d = await fetchTicket(cur.id, admin)
      setMsgs(d.messages || [])
      actionRef.current?.reload()
      message.success('已回复')
    } catch (e) {
      message.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const doClose = async () => {
    if (!cur) return
    await closeTicket(cur.id, admin)
    message.success('工单已关闭')
    setCur(null)
    actionRef.current?.reload()
  }

  const columns: ProColumns<Ticket>[] = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    ...(admin ? [{ title: '用户', dataIndex: 'username', width: 120 } as ProColumns<Ticket>] : []),
    { title: '标题', dataIndex: 'subject', ellipsis: true },
    { title: '分类', dataIndex: 'category', width: 80, render: (_, r) => catLabel[r.category] || r.category || '-' },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (_, r) => <Tag color={statusTag[r.status]?.c}>{statusTag[r.status]?.t || r.status}</Tag>,
    },
    {
      title: '更新时间',
      dataIndex: 'last_reply_at',
      width: 170,
      render: (_, r) => dayjs(r.last_reply_at).format('YYYY-MM-DD HH:mm'),
    },
    {
      title: '操作',
      key: 'op',
      width: 90,
      render: (_, r) => (
        <Button size="small" type="link" onClick={() => openDetail(r)} data-testid={`view-ticket-${r.id}`}>
          查看
        </Button>
      ),
    },
  ]

  return (
    <PageContainer
      title={admin ? '工单管理' : '在线客服'}
      subTitle={admin ? '处理用户工单' : '遇到问题？提交工单，我们会尽快回复'}
    >
      {!canTicket && (
        <Alert
          type="info"
          showIcon
          message="工单功能已关闭"
          description="当前仅可查看历史工单与消息，暂不支持提交或回复工单。"
          style={{ marginBottom: 16 }}
        />
      )}
      <ProTable<Ticket>
        actionRef={actionRef}
        rowKey="id"
        search={false}
        options={{ reload: true }}
        columns={columns}
        request={async () => {
          const list = await fetchTickets(admin)
          return { data: list, success: true, total: list.length }
        }}
        toolBarRender={
          admin || !canTicket
            ? undefined
            : () => [
                <DrawerForm
                  key="create"
                  title="提交工单"
                  width={DRAWER_WIDTH}
                  trigger={
                    <Button type="primary" icon={<PlusOutlined />} data-testid="new-ticket">
                      提交工单
                    </Button>
                  }
                  drawerProps={{ destroyOnClose: true }}
                  onFinish={async (v: { subject: string; category: string; content: string }) => {
                    try {
                      await createTicket(v)
                      message.success('工单已提交')
                      actionRef.current?.reload()
                      return true
                    } catch (e) {
                      message.error((e as Error).message)
                      return false
                    }
                  }}
                >
                  <ProFormText name="subject" label="标题" rules={[{ required: true }]} />
                  <ProFormSelect
                    name="category"
                    label="分类"
                    initialValue="technical"
                    options={[
                      { value: 'technical', label: '技术问题' },
                      { value: 'billing', label: '财务/支付' },
                      { value: 'other', label: '其他' },
                    ]}
                  />
                  <ProFormTextArea name="content" label="问题描述" rules={[{ required: true }]} fieldProps={{ rows: 5 }} />
                </DrawerForm>,
              ]
        }
      />

      <Drawer
        title={
          <span>
            <CustomerServiceOutlined style={{ color: '#14b8a6', marginRight: 8 }} />
            {cur?.subject}
          </span>
        }
        open={!!cur}
        onClose={() => setCur(null)}
        width={DRAWER_WIDTH}
        footer={
          cur?.status !== 'closed'
            ? [
                <Button key="close" danger onClick={doClose}>
                  关闭工单
                </Button>,
              ]
            : null
        }
      >
        <div style={{ maxHeight: 360, overflowY: 'auto', marginBottom: 16 }} data-testid="ticket-messages">
          {msgs.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : (
            msgs.map((m) => (
              <div
                key={m.id}
                style={{
                  marginBottom: 12,
                  textAlign: m.from_admin ? 'left' : 'right',
                }}
              >
                <div
                  style={{
                    display: 'inline-block',
                    maxWidth: '80%',
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: m.from_admin ? 'rgba(47,111,235,.15)' : 'rgba(20,184,166,.15)',
                    textAlign: 'left',
                  }}
                >
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {m.from_admin ? '客服' : '我'} · {dayjs(m.created_at).format('MM-DD HH:mm')}
                  </Typography.Text>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>
                </div>
              </div>
            ))
          )}
        </div>
        {canTicket && cur?.status !== 'closed' && (
          <Space.Compact style={{ width: '100%' }}>
            <Input.TextArea
              rows={2}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              placeholder="输入回复内容…"
              data-testid="ticket-reply-input"
            />
            <Button type="primary" loading={busy} onClick={sendReply} data-testid="ticket-reply-send">
              发送
            </Button>
          </Space.Compact>
        )}
      </Drawer>
    </PageContainer>
  )
}
