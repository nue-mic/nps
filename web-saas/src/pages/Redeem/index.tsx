import { useState, useEffect } from 'react'
import { PageContainer } from '@ant-design/pro-components'
import { Card, Input, Button, App as AntApp, Result, Typography, Alert } from 'antd'
import { GiftOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { redeemCode, fetchPublicSettings, FEATURE, featureOn, type PublicSettings } from '@/services/admin'

export default function RedeemPage() {
  const { message } = AntApp.useApp()
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState<string>('')
  const [pub, setPub] = useState<PublicSettings>({})

  useEffect(() => {
    fetchPublicSettings().then(setPub).catch(() => {})
  }, [])

  const canRedeem = featureOn(pub, FEATURE.redeem)

  const onRedeem = async () => {
    if (!code.trim()) {
      message.warning('请输入激活码')
      return
    }
    setLoading(true)
    try {
      const r = await redeemCode(code.trim())
      setDone((r as { product_name?: string })?.product_name || '套餐')
    } catch (e) {
      message.error((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <PageContainer title="激活码激活" subTitle="输入激活码，立即开通对应套餐">
      <Card style={{ maxWidth: 560 }}>
        {done ? (
          <Result
            status="success"
            title="激活成功！"
            subTitle={`已为您开通：${done}`}
            extra={[
              <Button type="primary" key="go" onClick={() => navigate('/instances')}>
                查看我的实例
              </Button>,
              <Button key="again" onClick={() => { setDone(''); setCode('') }}>
                继续激活
              </Button>,
            ]}
          />
        ) : (
          <>
            {!canRedeem && (
              <Alert
                type="warning"
                showIcon
                message="激活码兑换已关闭"
                style={{ marginBottom: 16 }}
              />
            )}
            <Typography.Paragraph type="secondary">
              <GiftOutlined /> 在购买卡密后，于此输入激活码即可自助开通/续费。
            </Typography.Paragraph>
            <Input
              size="large"
              placeholder="请输入激活码，如 NPS-XXXXXXXXXXXXXXXX"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onPressEnter={onRedeem}
              disabled={!canRedeem}
              data-testid="redeem-input"
              style={{ marginBottom: 16 }}
            />
            <Button type="primary" size="large" block loading={loading} disabled={!canRedeem} onClick={onRedeem} data-testid="redeem-submit">
              立即激活
            </Button>
          </>
        )}
      </Card>
    </PageContainer>
  )
}
