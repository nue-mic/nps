import { PageContainer, ProForm, ProFormText } from '@ant-design/pro-components'
import { Card, App as AntApp, Alert } from 'antd'
import { useEffect, useState } from 'react'
import {
  changePassword,
  fetchPublicSettings,
  FEATURE,
  featureOn,
  type PublicSettings,
} from '@/services/admin'

export default function AccountPage() {
  const { message } = AntApp.useApp()
  const [pub, setPub] = useState<PublicSettings>({})
  useEffect(() => {
    fetchPublicSettings().then(setPub).catch(() => {})
  }, [])
  const canChangePwd = featureOn(pub, FEATURE.selfPassword)
  return (
    <PageContainer title="账户设置" subTitle="修改登录密码">
      <Card title="修改密码" style={{ maxWidth: 520 }}>
        {!canChangePwd ? (
          <Alert type="info" showIcon message="自助修改密码已关闭，请联系管理员" />
        ) : (
        <ProForm
          onFinish={async (v: { old_password: string; new_password: string; confirm: string }) => {
            if (v.new_password !== v.confirm) {
              message.error('两次输入的新密码不一致')
              return false
            }
            try {
              await changePassword(v.old_password, v.new_password)
              message.success('密码修改成功')
              return true
            } catch (e) {
              message.error((e as Error).message)
              return false
            }
          }}
        >
          <ProFormText.Password name="old_password" label="原密码" rules={[{ required: true }]} />
          <ProFormText.Password
            name="new_password"
            label="新密码"
            rules={[{ required: true, min: 6, message: '至少 6 位' }]}
          />
          <ProFormText.Password name="confirm" label="确认新密码" rules={[{ required: true }]} />
        </ProForm>
        )}
      </Card>
    </PageContainer>
  )
}
