import { useEffect, useState } from 'react'
import { PageContainer, StatisticCard, ProCard } from '@ant-design/pro-components'
import { Typography, Tag, Alert, Button, App as AntApp } from 'antd'
import { NotificationOutlined, DesktopOutlined, CheckCircleOutlined, ClockCircleOutlined, DatabaseOutlined, GiftOutlined } from '@ant-design/icons'
import { fetchClients, fetchSaasOverview } from '@/services/auth'
import { fetchPublicSettings, FEATURE, featureOn, type PublicSettings } from '@/services/admin'
import { checkinStatus, doCheckin } from '@/services/wallet'
import { fetchUsageTrend, type UsageSnapshot } from '@/services/usage'
import { yuan } from '@/services/commerce'
import UsageChart from '@/components/UsageChart'
import type { NpsClient, SaasOverview } from '@/services/types'

const { Statistic } = StatisticCard

export default function DashboardPage() {
  const { message } = AntApp.useApp()
  const [clients, setClients] = useState<NpsClient[]>([])
  const [overview, setOverview] = useState<SaasOverview>()
  const [settings, setSettings] = useState<PublicSettings>()
  const [loading, setLoading] = useState(true)
  const [checked, setChecked] = useState(false)
  const [reward, setReward] = useState(0)
  const [checkinBusy, setCheckinBusy] = useState(false)
  const [trend, setTrend] = useState<UsageSnapshot[]>([])

  useEffect(() => {
    ;(async () => {
      try {
        const [c, o, s, ci, ut] = await Promise.all([
          fetchClients({ offset: 0, limit: 1000 }),
          fetchSaasOverview().catch(() => undefined),
          fetchPublicSettings().catch(() => undefined),
          checkinStatus().catch(() => undefined),
          fetchUsageTrend().catch(() => undefined),
        ])
        setClients(c.list)
        setOverview(o)
        setSettings(s)
        if (ci) {
          setChecked(ci.checked)
          setReward(ci.reward_cents)
        }
        if (ut) setTrend(ut.trend || [])
      } catch (e) {
        message.error((e as Error).message)
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  const handleCheckin = async () => {
    setCheckinBusy(true)
    try {
      const r = await doCheckin()
      setChecked(true)
      message.success(`签到成功，获得 ¥${yuan(r.reward_cents)} 余额奖励！`)
    } catch (e) {
      message.error((e as Error).message)
    } finally {
      setCheckinBusy(false)
    }
  }

  const canCheckin = featureOn(settings, FEATURE.checkin)
  const now = Math.floor(Date.now() / 1000)
  const total = clients.length
  const online = clients.filter((c) => c.is_connect).length
  const expiring = clients.filter((c) => c.expire_at && c.expire_at > now && c.expire_at - now < 7 * 86400).length

  return (
    <PageContainer
      title="NPS 实例管理"
      subTitle="查看和管理您的 NPS 实例"
      tags={
        overview?.saas?.enabled ? <Tag color="cyan" data-testid="saas-tag">SaaS · {overview.saas.driver}</Tag> : undefined
      }
    >
      {settings?.announcement ? (
        <Alert
          style={{ marginBottom: 16 }}
          type="info"
          showIcon
          icon={<NotificationOutlined />}
          message="站点公告"
          description={settings.announcement}
          data-testid="announcement"
        />
      ) : null}

      <StatisticCard.Group direction="row" loading={loading} data-testid="kpi-group">
        <StatisticCard
          statistic={{
            title: '总实例数',
            value: total,
            icon: <DesktopOutlined style={{ color: '#2f6feb', fontSize: 28 }} />,
          }}
        />
        <StatisticCard
          statistic={{
            title: '运行中',
            value: online,
            icon: <CheckCircleOutlined style={{ color: '#15a87b', fontSize: 28 }} />,
          }}
        />
        <StatisticCard
          statistic={{
            title: '即将到期',
            value: expiring,
            icon: <ClockCircleOutlined style={{ color: '#e08a1e', fontSize: 28 }} />,
          }}
        />
        <StatisticCard
          statistic={{
            title: '数据库',
            value: overview?.saas?.driver || '-',
            icon: <DatabaseOutlined style={{ color: '#22b8cc', fontSize: 28 }} />,
          }}
        />
      </StatisticCard.Group>

      <ProCard style={{ marginTop: 16 }} title="流量用量趋势" data-testid="usage-card">
        <UsageChart data={trend} />
      </ProCard>

      {canCheckin ? (
        <ProCard
          style={{ marginTop: 16 }}
          title={
            <span>
              <GiftOutlined style={{ color: '#14b8a6', marginRight: 8 }} />
              每日签到
            </span>
          }
          extra={
            <Button
              type="primary"
              disabled={checked}
              loading={checkinBusy}
              onClick={handleCheckin}
              data-testid="checkin-btn"
            >
              {checked ? '今日已签到' : `签到领 ¥${yuan(reward)}`}
            </Button>
          }
          data-testid="checkin-card"
        >
          <Typography.Text type="secondary">
            每日签到可领取余额奖励，余额可用于购买套餐与充值抵扣。
          </Typography.Text>
        </ProCard>
      ) : null}

      <ProCard style={{ marginTop: 16 }} title="欢迎" data-testid="welcome-card">
        <Typography.Paragraph type="secondary">
          欢迎使用 NPS 综合管理系统。当前账户：
          <b>{overview?.actor?.username || '-'}</b>
          {overview?.actor?.is_admin ? '（管理员）' : ''}。
          您可以在「实例管理」中查看与管理您的内网穿透实例，后续将开放套餐购买、订单、激活码等功能。
        </Typography.Paragraph>
      </ProCard>
    </PageContainer>
  )
}
