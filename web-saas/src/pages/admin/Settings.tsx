import { useEffect, useState } from 'react'
import { PageContainer, ProForm, ProFormText, ProFormTextArea } from '@ant-design/pro-components'
import { Card, App as AntApp, Alert, Tag } from 'antd'
import { adminGetSettings, adminUpdateSettings } from '@/services/admin'

export default function AdminSettings() {
  const { message } = AntApp.useApp()
  const [values, setValues] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    adminGetSettings()
      .then(setValues)
      .finally(() => setLoading(false))
  }, [])

  const epayReady = !!(values.epay_gateway && values.epay_pid && values.epay_key)

  return (
    <PageContainer title="系统设置" subTitle="配置支付通道与站点信息">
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
