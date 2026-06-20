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
