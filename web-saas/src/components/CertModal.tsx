import { useEffect, useState } from 'react'
import { Drawer, Tabs, Input, Button, App as AntApp, Form, InputNumber, Alert, Space } from 'antd'
import { updateHostCert, generateSelfSignedCert, type Host } from '@/services/host'
import { fetchPublicSettings, FEATURE, featureOn, type PublicSettings } from '@/services/admin'
import { DRAWER_WIDTH } from '@/constants/ui'

export default function CertModal({
  host,
  open,
  onClose,
}: {
  host: Host | null
  open: boolean
  onClose: (changed: boolean) => void
}) {
  const { message } = AntApp.useApp()
  const [cert, setCert] = useState('')
  const [key, setKey] = useState('')
  const [genForm] = Form.useForm()
  const [busy, setBusy] = useState(false)
  const [pub, setPub] = useState<PublicSettings>({})

  useEffect(() => {
    fetchPublicSettings().then(setPub).catch(() => {})
  }, [])

  const canSelfCert = featureOn(pub, FEATURE.selfCert)

  if (!host) return null

  const enableAuto = async () => {
    setBusy(true)
    try {
      await updateHostCert(host, { auto_ssl: true, auto_https: true })
      message.success('已开启自动签发，系统将通过 ACME 自动申请并续期证书')
      onClose(true)
    } catch (e) {
      message.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const uploadCert = async () => {
    if (!cert.trim() || !key.trim()) {
      message.warning('请粘贴证书与私钥内容')
      return
    }
    setBusy(true)
    try {
      await updateHostCert(host, { cert_file: cert, key_file: key, auto_ssl: false })
      message.success('证书已上传并应用')
      onClose(true)
    } catch (e) {
      message.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const genAndApply = async () => {
    setBusy(true)
    try {
      const v = genForm.getFieldsValue()
      const res = await generateSelfSignedCert({
        host: host.host,
        common_name: v.common_name,
        org: v.org,
        days: v.days,
      })
      await updateHostCert(host, { cert_file: res.cert, key_file: res.key, auto_ssl: false })
      message.success('已生成自签证书并应用到域名')
      onClose(true)
    } catch (e) {
      message.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Drawer title={`证书管理 - ${host.host}`} open={open} onClose={() => onClose(false)} width={DRAWER_WIDTH} destroyOnClose>
      <Tabs
        defaultActiveKey="auto"
        items={[
          {
            key: 'auto',
            label: '自动签发 (ACME)',
            children: (
              <Space direction="vertical" style={{ width: '100%' }}>
                <Alert
                  type="info"
                  showIcon
                  message="开启后由本系统通过 ACME(Let's Encrypt 等) 自动为该域名申请并续期免费证书，需域名已正确解析到本服务器。"
                />
                <Button type="primary" loading={busy} onClick={enableAuto} data-testid="cert-auto">
                  开启自动签发
                </Button>
              </Space>
            ),
          },
          {
            key: 'upload',
            label: '上传证书',
            children: (
              <Space direction="vertical" style={{ width: '100%' }}>
                <Input.TextArea
                  rows={5}
                  placeholder="粘贴证书 PEM (-----BEGIN CERTIFICATE-----)"
                  value={cert}
                  onChange={(e) => setCert(e.target.value)}
                  data-testid="cert-file"
                />
                <Input.TextArea
                  rows={5}
                  placeholder="粘贴私钥 PEM (-----BEGIN PRIVATE KEY-----)"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  data-testid="cert-key"
                />
                <Button type="primary" loading={busy} onClick={uploadCert} data-testid="cert-upload">
                  上传并应用
                </Button>
              </Space>
            ),
          },
          ...(canSelfCert
            ? [
                {
                  key: 'self',
                  label: '生成自签证书',
                  children: (
                    <Space direction="vertical" style={{ width: '100%' }}>
                      <Alert
                        type="warning"
                        showIcon
                        message="自签证书用于内网/测试环境，浏览器会提示不受信任。申请信息可自行填写，留空则按域名自动生成。"
                      />
                      <Form form={genForm} layout="vertical" initialValues={{ days: 825 }}>
                        <Form.Item name="common_name" label="通用名 (CN)">
                          <Input placeholder={`留空则使用 ${host.host}`} />
                        </Form.Item>
                        <Form.Item name="org" label="组织 (O)">
                          <Input placeholder="留空则自动生成" />
                        </Form.Item>
                        <Form.Item name="days" label="有效期 (天)">
                          <InputNumber min={1} max={3650} style={{ width: 200 }} />
                        </Form.Item>
                      </Form>
                      <Button type="primary" loading={busy} onClick={genAndApply} data-testid="cert-self">
                        生成并应用
                      </Button>
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />
    </Drawer>
  )
}
