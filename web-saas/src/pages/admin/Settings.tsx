import { useEffect, useState } from 'react'
import { PageContainer, ProForm, ProFormText, ProFormTextArea, ProFormSwitch } from '@ant-design/pro-components'
import { Card, App as AntApp, Alert, Tag, Divider } from 'antd'
import {
  adminGetSettings,
  adminUpdateSettings,
  fetchPublicSettings,
  FEATURE,
  featureOn,
  type PublicSettings,
} from '@/services/admin'

// 全部功能开关键 + 初始/提交值映射工具。
const FEATURE_ALL = Object.values(FEATURE) as string[]
function featureInit(pub: PublicSettings): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  FEATURE_ALL.forEach((k) => (out[k] = featureOn(pub, k)))
  return out
}
function featureBoolMap(v: Record<string, unknown>): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  FEATURE_ALL.forEach((k) => (out[k] = !!v[k]))
  return out
}

export default function AdminSettings() {
  const { message } = AntApp.useApp()
  const [values, setValues] = useState<Record<string, string>>({})
  const [pub, setPub] = useState<PublicSettings>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([adminGetSettings(), fetchPublicSettings()])
      .then(([s, p]) => {
        setValues(s)
        setPub(p)
      })
      .finally(() => setLoading(false))
  }, [])

  const epayReady = !!(values.epay_gateway && values.epay_pid && values.epay_key)

  return (
    <PageContainer title="系统设置" subTitle="功能开关 · 支付通道 · 站点信息">
      <Card title="功能开关（用户自助功能）" loading={loading} style={{ marginBottom: 16 }}>
        <Alert
          style={{ marginBottom: 16 }}
          type="info"
          showIcon
          message="关闭某项后：用户端隐藏对应入口，后端拒绝该操作。后台「建用户 / 分配套餐 / 调整余额」始终可用，可全程手动运营无需开启自助支付。"
        />
        <ProForm
          initialValues={featureInit(pub)}
          key={loading ? 'fl' : 'fr'}
          submitter={{ searchConfig: { submitText: '保存功能开关' }, render: (_, dom) => dom[1] }}
          onFinish={async (v) => {
            const patch: Record<string, string> = {}
            FEATURE_ALL.forEach((k) => (patch[k] = v[k] ? '1' : '0'))
            await adminUpdateSettings(patch)
            message.success('功能开关已保存')
            setPub((p) => ({ ...p, features: { ...(p.features || {}), ...featureBoolMap(v) } }))
            return true
          }}
        >
          <Divider orientation="left" plain>
            商城 / 支付（默认关闭，开通商户后再开启）
          </Divider>
          <ProFormSwitch name={FEATURE.purchase} label="自助购买套餐" />
          <ProFormSwitch name={FEATURE.walletRecharge} label="钱包余额充值" />
          <ProFormSwitch name={FEATURE.onlinePay} label="在线支付（第三方网关）" />
          <ProFormSwitch name={FEATURE.balancePay} label="余额支付订单" />
          <ProFormSwitch name={FEATURE.simulatePay} label="模拟支付（无网关测试用）" />
          <Divider orientation="left" plain>
            增值 / 自助（默认开启）
          </Divider>
          <ProFormSwitch name={FEATURE.freeTrial} label="0 元免费试用（关闭则无试用套餐自助开通）" />
          <ProFormSwitch name={FEATURE.checkin} label="每日签到" />
          <ProFormSwitch name={FEATURE.redeem} label="激活码兑换" />
          <ProFormSwitch name={FEATURE.ticket} label="工单 / 在线客服" />
          <ProFormSwitch name={FEATURE.selfCert} label="自助生成自签证书" />
          <ProFormSwitch name={FEATURE.selfPassword} label="自助修改密码" />
          <ProFormSwitch
            name={FEATURE.selfRegister}
            label="自助注册"
            tooltip="需配置文件 allow_user_register 总开关已开启；关闭后改由后台手动建用户"
          />
        </ProForm>
      </Card>

      <Card title="支付配置（易支付 / 彩虹易支付通用协议）" loading={loading} style={{ marginBottom: 16 }}>
        <Alert
          style={{ marginBottom: 16 }}
          type={epayReady ? 'success' : 'info'}
          showIcon
          message={
            epayReady ? (
              <span>
                易支付已配置 <Tag color="green">支付宝/微信扫码收款可用</Tag>
              </span>
            ) : (
              '未配置易支付时，下单将走「人工/测试」通道。填入商户 ID + 密钥 + 网关即可启用真实收款，无需企业资质。'
            )
          }
        />
        <ProForm
          initialValues={values}
          key={loading ? 'loading' : 'ready'}
          onFinish={async (v) => {
            await adminUpdateSettings(v as Record<string, string>)
            message.success('支付配置已保存')
            setValues((p) => ({ ...p, ...v }))
            return true
          }}
        >
          <ProFormText
            name="epay_gateway"
            label="网关地址"
            placeholder="https://pay.example.com/"
            tooltip="易支付站点根地址，下单会请求其 /submit.php"
          />
          <ProFormText name="epay_pid" label="商户 ID (PID)" placeholder="1000" />
          <ProFormText.Password name="epay_key" label="商户密钥 (KEY)" placeholder="商户通讯密钥" />
          <ProFormText name="epay_type" label="支付方式" placeholder="alipay 或 wxpay（留空默认 alipay）" />
        </ProForm>
      </Card>

      <Card
        title="支付宝（官方电脑网站支付 · RSA2）"
        loading={loading}
        style={{ marginBottom: 16 }}
        extra={values.alipay_app_id && values.alipay_private_key ? <Tag color="green">已配置</Tag> : <Tag>未配置</Tag>}
      >
        <ProForm
          initialValues={values}
          key={loading ? 'la' : 'ra'}
          onFinish={async (v) => {
            await adminUpdateSettings(v as Record<string, string>)
            message.success('支付宝配置已保存')
            setValues((p) => ({ ...p, ...v }))
            return true
          }}
        >
          <ProFormText name="alipay_app_id" label="APPID" placeholder="2021000000000000" />
          <ProFormTextArea
            name="alipay_private_key"
            label="应用私钥 (PKCS8)"
            placeholder="-----BEGIN PRIVATE KEY----- 或裸 base64"
            fieldProps={{ autoSize: { minRows: 3, maxRows: 6 } }}
          />
          <ProFormTextArea
            name="alipay_public_key"
            label="支付宝公钥"
            placeholder="用于回调验签，支付宝控制台获取"
            fieldProps={{ autoSize: { minRows: 3, maxRows: 6 } }}
          />
          <ProFormText name="alipay_gateway" label="网关地址" placeholder="留空默认 https://openapi.alipay.com/gateway.do" />
        </ProForm>
      </Card>

      <Card
        title="微信支付（v3 · Native 扫码）"
        loading={loading}
        style={{ marginBottom: 16 }}
        extra={
          values.wxpay_mchid && values.wxpay_appid && values.wxpay_serial_no && values.wxpay_private_key ? (
            <Tag color="green">已配置</Tag>
          ) : (
            <Tag>未配置</Tag>
          )
        }
      >
        <ProForm
          initialValues={values}
          key={loading ? 'lw' : 'rw'}
          onFinish={async (v) => {
            await adminUpdateSettings(v as Record<string, string>)
            message.success('微信支付配置已保存')
            setValues((p) => ({ ...p, ...v }))
            return true
          }}
        >
          <ProFormText name="wxpay_mchid" label="商户号 (mchid)" placeholder="1900000000" />
          <ProFormText name="wxpay_appid" label="APPID" placeholder="公众号/小程序/APP 的 appid" />
          <ProFormText name="wxpay_serial_no" label="商户证书序列号" placeholder="API 证书序列号" />
          <ProFormTextArea
            name="wxpay_private_key"
            label="商户 API 私钥 (PKCS8)"
            placeholder="apiclient_key.pem 内容"
            fieldProps={{ autoSize: { minRows: 3, maxRows: 6 } }}
          />
          <ProFormText.Password name="wxpay_apiv3_key" label="APIv3 密钥" placeholder="32 位，回调解密用" />
          <ProFormTextArea
            name="wxpay_platform_public_key"
            label="微信平台公钥（可选）"
            placeholder="填入后启用回调签名校验，留空则仅解密"
            fieldProps={{ autoSize: { minRows: 3, maxRows: 6 } }}
          />
        </ProForm>
      </Card>

      <Card
        title="Stripe（Checkout 跳转收银台）"
        loading={loading}
        style={{ marginBottom: 16 }}
        extra={values.stripe_secret_key ? <Tag color="green">已配置</Tag> : <Tag>未配置</Tag>}
      >
        <ProForm
          initialValues={values}
          key={loading ? 'ls' : 'rs'}
          onFinish={async (v) => {
            await adminUpdateSettings(v as Record<string, string>)
            message.success('Stripe 配置已保存')
            setValues((p) => ({ ...p, ...v }))
            return true
          }}
        >
          <ProFormText.Password name="stripe_secret_key" label="Secret Key" placeholder="sk_live_... 或 sk_test_..." />
          <ProFormText.Password name="stripe_webhook_secret" label="Webhook 签名密钥" placeholder="whsec_...，回调验签用" />
          <ProFormText name="stripe_currency" label="结算币种" placeholder="留空默认 usd" />
        </ProForm>
      </Card>

      <Card title="站点信息" loading={loading}>
        <ProForm
          initialValues={values}
          key={loading ? 'l2' : 'r2'}
          onFinish={async (v) => {
            await adminUpdateSettings(v as Record<string, string>)
            message.success('站点信息已保存')
            setValues((p) => ({ ...p, ...v }))
            return true
          }}
        >
          <ProFormText name="site_name" label="站点名称" placeholder="NPS 综合管理系统" />
          <ProFormText name="site_icp" label="ICP 备案号" placeholder="湘ICP备2023001532号" />
          <ProFormText name="site_customer" label="客服联系方式" placeholder="QQ / 微信 / 邮箱" />
          <ProFormTextArea name="announcement" label="站点公告" placeholder="将展示给所有用户" />
        </ProForm>
      </Card>
    </PageContainer>
  )
}
