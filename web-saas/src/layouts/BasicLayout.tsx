import { useEffect, useState } from 'react'
import { ProLayout } from '@ant-design/pro-components'
import {
  DashboardOutlined,
  DesktopOutlined,
  CloudServerOutlined,
  LogoutOutlined,
  ShopOutlined,
  ProfileOutlined,
  ApiOutlined,
  GiftOutlined,
  ReadOutlined,
  SettingOutlined,
  UserOutlined,
  GlobalOutlined,
  WalletOutlined,
  CustomerServiceOutlined,
  AppstoreOutlined,
} from '@ant-design/icons'
import { Dropdown, Avatar } from 'antd'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useApp } from '@/store/app'
import { logout } from '@/services/auth'
import { fetchPublicSettings, FEATURE, featureOn, type PublicSettings } from '@/services/admin'

function buildMenu(isAdmin: boolean, pub: PublicSettings) {
  // 商城/激活码/客服随功能开关隐藏；钱包/订单保留（查看类，余额可由后台分配）。
  const base = [
    { path: '/dashboard', name: '仪表盘', icon: <DashboardOutlined /> },
    { path: '/instances', name: '实例管理', icon: <DesktopOutlined /> },
    { path: '/tunnels', name: '隧道配置', icon: <ApiOutlined /> },
    { path: '/hosts', name: '域名转发', icon: <GlobalOutlined /> },
    ...(featureOn(pub, FEATURE.purchase) ? [{ path: '/store', name: '购买套餐', icon: <ShopOutlined /> }] : []),
    { path: '/wallet', name: '我的钱包', icon: <WalletOutlined /> },
    { path: '/orders', name: '我的订单', icon: <ProfileOutlined /> },
    { path: '/packages', name: '我的套餐', icon: <AppstoreOutlined /> },
    ...(featureOn(pub, FEATURE.redeem) ? [{ path: '/redeem', name: '激活码激活', icon: <GiftOutlined /> }] : []),
    ...(featureOn(pub, FEATURE.ticket) ? [{ path: '/tickets', name: '在线客服', icon: <CustomerServiceOutlined /> }] : []),
    { path: '/tutorial', name: '使用教程', icon: <ReadOutlined /> },
    { path: '/account', name: '账户设置', icon: <UserOutlined /> },
  ]
  if (!isAdmin) return base
  return [
    ...base,
    {
      path: '/admin',
      name: '运营管理',
      icon: <SettingOutlined />,
      routes: [
        { path: '/admin/products', name: '商品管理' },
        { path: '/admin/orders', name: '订单管理' },
        { path: '/admin/codes', name: '激活码管理' },
        { path: '/admin/channels', name: '渠道管理' },
        { path: '/admin/servers', name: '服务器管理' },
        { path: '/admin/users', name: '用户管理' },
        { path: '/admin/tickets', name: '工单管理' },
        { path: '/admin/settings', name: '系统设置' },
        { path: '/admin/audit', name: '审计日志' },
      ],
    },
  ]
}

export default function BasicLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const { discovery } = useApp()
  const [pub, setPub] = useState<PublicSettings>({})
  useEffect(() => {
    fetchPublicSettings().then(setPub).catch(() => {})
  }, [])
  const username = discovery?.session?.username || discovery?.actor?.username || '用户'
  const isAdmin = discovery?.session?.is_admin

  return (
    <ProLayout
      title="NPS 综合管理系统"
      logo={<CloudServerOutlined style={{ color: '#2dd4bf', fontSize: 22 }} />}
      layout="mix"
      navTheme="realDark"
      fixedHeader
      fixSiderbar
      token={{
        sider: {
          colorMenuBackground: '#161f29',
          colorTextMenu: '#93a4b7',
          colorTextMenuSelected: '#2dd4bf',
          colorBgMenuItemSelected: 'rgba(45,212,191,.12)',
        },
      }}
      location={{ pathname: location.pathname }}
      route={{ path: '/', routes: buildMenu(!!isAdmin, pub) }}
      menuItemRender={(item, dom) => (
        <a
          onClick={() => {
            if (item.path) navigate(item.path)
          }}
        >
          {dom}
        </a>
      )}
      avatarProps={{
        render: () => (
          <Dropdown
            menu={{
              items: [
                {
                  key: 'account',
                  icon: <UserOutlined />,
                  label: '账户设置',
                  onClick: () => navigate('/account'),
                },
                { type: 'divider' },
                {
                  key: 'logout',
                  icon: <LogoutOutlined />,
                  label: '退出登录',
                  onClick: async () => {
                    await logout()
                    navigate('/login')
                  },
                },
              ],
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Avatar size="small" style={{ backgroundColor: '#14b8a6' }}>
                {username.slice(0, 1).toUpperCase()}
              </Avatar>
              <span>
                {username}
                {isAdmin ? '（管理员）' : ''}
              </span>
            </span>
          </Dropdown>
        ),
      }}
    >
      <Outlet />
    </ProLayout>
  )
}
