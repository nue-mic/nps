import { useEffect, useState } from 'react'
import { PageContainer, ProCard, StatisticCard, ProTable, type ProColumns } from '@ant-design/pro-components'
import { Button, App as AntApp, Drawer, InputNumber, Space, Tag, Radio, Alert } from 'antd'
import { WalletOutlined, PlusOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { fetchWallet, recharge, type WalletTx } from '@/services/wallet'
import { payOrder, simulatePay, yuan, PAY_CHANNEL_LABEL } from '@/services/commerce'
import { fetchPublicSettings, FEATURE, featureOn, type PublicSettings } from '@/services/admin'
import { DRAWER_WIDTH } from '@/constants/ui'

const txType: Record<string, { c: string; t: string }> = {
  recharge: { c: 'green', t: '充值' },
  spend: { c: 'orange', t: '消费' },
  checkin: { c: 'cyan', t: '签到' },
  admin: { c: 'blue', t: '管理员' },
  refund: { c: 'purple', t: '退款' },
}

export default function WalletPage() {
  const { message } = AntApp.useApp()
  const [balance, setBalance] = useState(0)
  const [txs, setTxs] = useState<WalletTx[]>([])
  const [loading, setLoading] = useState(true)
  const [amount, setAmount] = useState<number>(10)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [onlineChannels, setOnlineChannels] = useState<string[]>([])
  const [channel, setChannel] = useState<string>('')
  const [pub, setPub] = useState<PublicSettings>({})
  const canRecharge = featureOn(pub, FEATURE.walletRecharge)

  const load = async () => {
    setLoading(true)
    try {
      const w = await fetchWallet()
      setBalance(w.balance_cents)
      setTxs(w.transactions || [])
    } catch (e) {
      message.error((e as Error).message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
    fetchPublicSettings()
      .then((s) => {
        setPub(s)
        const chs = (s.pay_channels || []).filter((c) => c !== 'manual')
        setOnlineChannels(chs)
        setChannel(chs[0] || '')
      })
      .catch(() => {})
  }, [])

  const doRecharge = async () => {
    if (!amount || amount < 1) {
      message.warning('充值金额至少 ¥1')
      return
    }
    setBusy(true)
    try {
      const order = await recharge(Math.round(amount * 100), channel || undefined)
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
      await simulatePay(order.order_no)
      message.success(`充值成功，到账 ¥${amount}`)
      setOpen(false)
      load()
    } catch (e) {
      message.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const columns: ProColumns<WalletTx>[] = [
    {
      title: '类型',
      dataIndex: 'type',
      width: 90,
      render: (_, r) => <Tag color={txType[r.type]?.c}>{txType[r.type]?.t || r.type}</Tag>,
    },
    {
      title: '金额',
      dataIndex: 'amount_cents',
      width: 120,
      render: (_, r) => (
        <span style={{ color: r.amount_cents >= 0 ? '#15a87b' : '#e05566', fontWeight: 600 }}>
          {r.amount_cents >= 0 ? '+' : ''}¥{yuan(r.amount_cents)}
        </span>
      ),
    },
    { title: '余额', dataIndex: 'balance_after', width: 110, render: (_, r) => `¥${yuan(r.balance_after)}` },
    { title: '备注', dataIndex: 'remark', ellipsis: true },
    {
      title: '时间',
      dataIndex: 'created_at',
      width: 170,
      render: (_, r) => dayjs(r.created_at).format('YYYY-MM-DD HH:mm'),
    },
  ]

  return (
    <PageContainer title="我的钱包" subTitle="余额充值与消费记录">
      <StatisticCard
        loading={loading}
        statistic={{
          title: '账户余额',
          value: yuan(balance),
          prefix: '¥',
          icon: <WalletOutlined style={{ color: '#14b8a6', fontSize: 36 }} />,
        }}
        chart={
          canRecharge ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)} data-testid="recharge-open">
              充值
            </Button>
          ) : (
            <Alert type="info" showIcon message="充值功能未开放，余额由管理员分配" />
          )
        }
        chartPlacement="right"
        style={{ marginBottom: 16 }}
      />

      <ProCard title="消费记录">
        <ProTable<WalletTx>
          rowKey="id"
          search={false}
          options={false}
          columns={columns}
          dataSource={txs}
          loading={loading}
          pagination={{ pageSize: 10 }}
        />
      </ProCard>

      <Drawer title="账户充值" open={open} onClose={() => setOpen(false)} destroyOnClose width={DRAWER_WIDTH}>
        <Space direction="vertical" style={{ width: '100%' }} size="large">
          <div>
            <span style={{ marginRight: 8 }}>充值金额(元)：</span>
            <InputNumber
              min={1}
              max={100000}
              value={amount}
              onChange={(v) => setAmount(v || 0)}
              style={{ width: 160 }}
              data-testid="recharge-amount"
            />
          </div>
          <Space>
            {[10, 30, 50, 100, 500].map((v) => (
              <Button key={v} onClick={() => setAmount(v)}>
                ¥{v}
              </Button>
            ))}
          </Space>
          {onlineChannels.length > 1 && (
            <div>
              <span style={{ marginRight: 8 }}>支付方式：</span>
              <Radio.Group
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                optionType="button"
                buttonStyle="solid"
              >
                {onlineChannels.map((c) => (
                  <Radio.Button key={c} value={c}>
                    {PAY_CHANNEL_LABEL[c] || c}
                  </Radio.Button>
                ))}
              </Radio.Group>
            </div>
          )}
          <Button type="primary" block loading={busy} onClick={doRecharge} data-testid="recharge-submit">
            立即充值 ¥{amount}
          </Button>
        </Space>
      </Drawer>
    </PageContainer>
  )
}
