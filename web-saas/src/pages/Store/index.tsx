import { useEffect, useState } from 'react'
import { PageContainer } from '@ant-design/pro-components'
import { Card, Row, Col, Button, Tag, Typography, App as AntApp, Modal, Spin, Divider, Space } from 'antd'
import { CheckCircleFilled, ThunderboltFilled } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import {
  fetchStorefront,
  createOrder,
  payOrder,
  simulatePay,
  parseFeatures,
  yuan,
  type ProductGroup,
  type Product,
} from '@/services/commerce'
import { payOrderBalance } from '@/services/wallet'

const { Title, Text } = Typography

const typeLabel: Record<string, string> = {
  trial: '试用',
  subscription: '订阅',
  addon: '加量包',
}

export default function StorePage() {
  const { message, modal } = AntApp.useApp()
  const navigate = useNavigate()
  const [groups, setGroups] = useState<ProductGroup[]>([])
  const [loading, setLoading] = useState(true)
  const [buying, setBuying] = useState<number>(0)

  const load = async () => {
    setLoading(true)
    try {
      setGroups(await fetchStorefront())
    } catch (e) {
      message.error((e as Error).message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const handleBuy = async (p: Product) => {
    setBuying(p.id)
    try {
      const order = await createOrder(p.id)
      const onBalance = async () => {
        try {
          await payOrderBalance(order.order_no)
          message.success('余额支付成功，套餐已开通！')
          navigate('/instances')
        } catch (e) {
          message.error((e as Error).message)
        }
      }
      const onOnline = async () => {
        const pay = await payOrder(order.order_no)
        if (pay.method === 'redirect' && pay.pay_url) {
          window.location.href = pay.pay_url
          return
        }
        await simulatePay(order.order_no)
        message.success('支付成功，套餐已开通！')
        navigate('/instances')
      }
      const inst = modal.confirm({
        title: '确认支付',
        icon: <ThunderboltFilled style={{ color: '#14b8a6' }} />,
        content: (
          <div>
            <p>
              订单号：<b>{order.order_no}</b>
            </p>
            <p>
              金额：<b style={{ color: '#14b8a6' }}>¥{yuan(order.amount_cents)}</b>
            </p>
            <Button
              size="small"
              onClick={async () => {
                inst.destroy()
                await onBalance()
              }}
              data-testid="pay-balance"
            >
              余额支付
            </Button>
            <Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
              或点击下方「在线支付/模拟支付」按钮。
            </Text>
          </div>
        ),
        okText: '在线支付',
        cancelText: '稍后支付',
        onOk: onOnline,
      })
    } catch (e) {
      message.error((e as Error).message)
    } finally {
      setBuying(0)
    }
  }

  return (
    <PageContainer title="购买套餐" subTitle="选择适合您的套餐方案，开启高速内网穿透服务">
      {loading ? (
        <div style={{ textAlign: 'center', padding: 60 }}>
          <Spin size="large" />
        </div>
      ) : (
        groups.map((g) => (
          <div key={g.id} style={{ marginBottom: 28 }}>
            <Space align="center">
              <Title level={4} style={{ margin: 0 }}>
                {g.name}
              </Title>
              {g.highlight && <Tag color="cyan">推荐</Tag>}
              <Text type="secondary">{g.subtitle}</Text>
            </Space>
            <Divider style={{ margin: '12px 0' }} />
            <Row gutter={[16, 16]}>
              {g.products.map((p) => {
                const feats = parseFeatures(p.entitlements ? buildFeatureText(p) : '')
                return (
                  <Col key={p.id} xs={24} sm={12} md={8} lg={6}>
                    <Card
                      hoverable
                      style={{ height: '100%' }}
                      styles={{ body: { display: 'flex', flexDirection: 'column', height: '100%' } }}
                    >
                      <div style={{ minHeight: 48 }}>
                        <Text strong style={{ fontSize: 16 }}>
                          {p.name}
                        </Text>{' '}
                        <Tag>{typeLabel[p.type] || p.type}</Tag>
                      </div>
                      <div style={{ margin: '10px 0' }}>
                        <span style={{ fontSize: 28, fontWeight: 700, color: '#14b8a6' }}>
                          ¥{yuan(p.price_cents)}
                        </span>
                        {p.original_price_cents > p.price_cents && (
                          <Text delete type="secondary" style={{ marginLeft: 8 }}>
                            ¥{yuan(p.original_price_cents)}
                          </Text>
                        )}
                        {p.duration_days > 0 && (
                          <Text type="secondary"> / {p.duration_days}天</Text>
                        )}
                      </div>
                      <div style={{ flex: 1, marginBottom: 12 }}>
                        {feats.map((f) => (
                          <div key={f} style={{ color: 'rgba(255,255,255,.75)', fontSize: 13, lineHeight: '22px' }}>
                            <CheckCircleFilled style={{ color: '#15a87b', marginRight: 6 }} />
                            {f}
                          </div>
                        ))}
                      </div>
                      <Button
                        type="primary"
                        block
                        loading={buying === p.id}
                        onClick={() => handleBuy(p)}
                        data-testid={`buy-${p.id}`}
                      >
                        {p.price_cents === 0 ? '免费开通' : '立即购买'}
                      </Button>
                    </Card>
                  </Col>
                )
              })}
            </Row>
          </div>
        ))
      )}
    </PageContainer>
  )
}

// 把权益 JSON 转为人类可读的卖点列表（带宽/隧道/流量/特性）。
function buildFeatureText(p: Product): string {
  try {
    const e = JSON.parse(p.entitlements || '{}')
    const out: string[] = []
    if (e.rate_limit_bps) out.push(`带宽 ${Math.round((e.rate_limit_bps * 8) / 1024 / 1024)} Mbps`)
    if (e.max_tunnels) out.push(`${e.max_tunnels} 条隧道`)
    if (e.max_clients) out.push(`${e.max_clients} 个实例`)
    if (e.flow_quota_bytes) out.push(`${Math.round(e.flow_quota_bytes / 1024 / 1024 / 1024)}GB 流量`)
    if (Array.isArray(e.features)) {
      const map: Record<string, string> = {
        custom_domain: '自定义域名',
        ssl: 'SSL 证书',
        p2p: 'P2P 加速',
        fixed_port: '固定端口',
      }
      e.features.forEach((f: string) => out.push(map[f] || f))
    }
    return JSON.stringify(out)
  } catch {
    return '[]'
  }
}
