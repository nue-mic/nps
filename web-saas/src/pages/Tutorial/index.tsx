import { PageContainer } from '@ant-design/pro-components'
import { Card, Collapse, Typography, Tag } from 'antd'

const { Paragraph, Text } = Typography

const items = [
  {
    key: '1',
    label: '1. 购买套餐并获取实例',
    children: (
      <Paragraph>
        进入「购买套餐」选择合适的方案完成支付，系统将自动为您开通一个 NPS 客户端实例。
        也可在「激活码激活」中输入卡密直接开通。
      </Paragraph>
    ),
  },
  {
    key: '2',
    label: '2. 下载并部署客户端 (npc)',
    children: (
      <Paragraph>
        在「实例管理」中查看实例的 VKEY 与连接信息。Linux 一键部署：
        <pre style={{ background: '#0e1116', padding: 12, borderRadius: 8 }}>
          <code>./npc -server=你的服务器:8024 -vkey=你的VKEY -type=tcp</code>
        </pre>
        Windows / OpenWrt / Docker 部署方式见官方文档。
      </Paragraph>
    ),
  },
  {
    key: '3',
    label: '3. 配置隧道（TCP/UDP/SOCKS5/HTTP/P2P）',
    children: (
      <Paragraph>
        在「隧道配置」中点击「新建隧道」，选择隧道类型、填写远程端口与目标地址即可。
        例如把内网 <Text code>127.0.0.1:8080</Text> 通过远程端口 <Text code>12345</Text> 暴露到公网。
      </Paragraph>
    ),
  },
  {
    key: '4',
    label: '4. 续费与到期',
    children: (
      <Paragraph>
        实例到期前可在「购买套餐」或「激活码激活」中续费，到期后实例将自动停止。
        <Tag color="cyan" style={{ marginLeft: 8 }}>建议提前续费</Tag>
      </Paragraph>
    ),
  },
]

export default function TutorialPage() {
  return (
    <PageContainer title="使用教程" subTitle="从购买到部署的完整指引（持续更新）">
      <Card>
        <Collapse items={items} defaultActiveKey={['1']} />
      </Card>
    </PageContainer>
  )
}
