import { useEffect, useState } from 'react'
import { Button, Card, Form, Input, Typography, App as AntApp, Space } from 'antd'
import { UserOutlined, LockOutlined, SafetyOutlined, CloudServerOutlined } from '@ant-design/icons'
import { Link, useNavigate } from 'react-router-dom'
import { login, newCaptcha } from '@/services/auth'
import { useApp } from '@/store/app'

const { Title, Text } = Typography

export default function LoginPage() {
  const navigate = useNavigate()
  const { message } = AntApp.useApp()
  const { discovery, refresh } = useApp()
  const [loading, setLoading] = useState(false)
  const [captcha, setCaptcha] = useState<{ id: string; url: string }>({ id: '', url: '' })

  const captchaEnabled = !!discovery?.features?.open_captcha
  const registerEnabled = !!discovery?.features?.allow_user_register

  const loadCaptcha = async () => {
    try {
      setCaptcha(await newCaptcha())
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    if (captchaEnabled) loadCaptcha()
  }, [captchaEnabled])

  const onFinish = async (values: { username: string; password: string; captcha_answer?: string }) => {
    setLoading(true)
    try {
      await login({
        username: values.username,
        password: values.password,
        captcha_id: captchaEnabled ? captcha.id : undefined,
        captcha_answer: captchaEnabled ? values.captcha_answer : undefined,
      })
      await refresh()
      message.success('登录成功')
      navigate('/dashboard')
    } catch (e) {
      message.error((e as Error).message || '登录失败')
      if (captchaEnabled) loadCaptcha()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="nps-login-bg">
      <Card className="nps-login-card" variant="borderless" data-testid="login-card">
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div className="nps-brand-row">
            <CloudServerOutlined style={{ fontSize: 28, color: '#2dd4bf' }} />
            <Title level={3} style={{ margin: 0 }}>
              NPS 综合管理系统
            </Title>
          </div>
          <Text type="secondary">欢迎使用内网穿透 SaaS 管理平台</Text>
        </div>
        <Form layout="vertical" onFinish={onFinish} requiredMark={false} size="large">
          <Form.Item name="username" rules={[{ required: true, message: '请输入用户名' }]}>
            <Input prefix={<UserOutlined />} placeholder="用户名" autoComplete="username" />
          </Form.Item>
          <Form.Item name="password" rules={[{ required: true, message: '请输入密码' }]}>
            <Input.Password prefix={<LockOutlined />} placeholder="密码" autoComplete="current-password" />
          </Form.Item>
          {captchaEnabled && (
            <Form.Item name="captcha_answer" rules={[{ required: true, message: '请输入验证码' }]}>
              <Space.Compact style={{ width: '100%' }}>
                <Input prefix={<SafetyOutlined />} placeholder="验证码" />
                <img
                  src={captcha.url}
                  alt="captcha"
                  onClick={loadCaptcha}
                  style={{ height: 40, cursor: 'pointer', borderRadius: 6, border: '1px solid #2a323c' }}
                />
              </Space.Compact>
            </Form.Item>
          )}
          <Form.Item>
            <Button type="primary" htmlType="submit" block loading={loading} data-testid="login-submit">
              登录
            </Button>
          </Form.Item>
        </Form>
        {registerEnabled && (
          <div style={{ textAlign: 'center' }}>
            <Text type="secondary">没有账户？</Text> <Link to="/register">立即注册</Link>
          </div>
        )}
      </Card>
    </div>
  )
}
