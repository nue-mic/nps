import { useEffect, useState } from 'react'
import { Drawer, Descriptions, Tag, Typography, Spin, Alert, Input } from 'antd'
import dayjs from 'dayjs'
import { fetchClientDetail } from '@/services/auth'
import type { NpsClient } from '@/services/types'
import { DRAWER_WIDTH } from '@/constants/ui'

const { Paragraph, Text } = Typography

export default function InstanceModal({
  instance,
  open,
  onClose,
}: {
  instance: NpsClient | null
  open: boolean
  onClose: () => void
}) {
  const [detail, setDetail] = useState<NpsClient | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open && instance) {
      setLoading(true)
      fetchClientDetail(instance.id)
        .then(setDetail)
        .catch(() => setDetail(instance))
        .finally(() => setLoading(false))
    }
  }, [open, instance])

  if (!instance) return null
  const c = detail || instance
  const vkey = (c.verify_key as string) || '（无权限查看）'
  const serverHost = typeof window !== 'undefined' ? window.location.hostname : '你的服务器IP'
  const linuxCmd = `./npc -server=${serverHost}:8024 -vkey=${vkey} -type=tcp`
  const winCmd = `npc.exe -server=${serverHost}:8024 -vkey=${vkey} -type=tcp`

  return (
    <Drawer title={`实例详情 - ${c.remark || '未命名实例'}`} open={open} onClose={onClose} width={DRAWER_WIDTH}>
      {loading ? (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <Spin />
        </div>
      ) : (
        <>
          <Descriptions bordered column={2} size="small" style={{ marginBottom: 16 }}>
            <Descriptions.Item label="实例ID">{c.id}</Descriptions.Item>
            <Descriptions.Item label="状态">
              {c.is_connect ? <Tag color="success">在线</Tag> : <Tag>离线</Tag>}
            </Descriptions.Item>
            <Descriptions.Item label="VKEY" span={2}>
              <Text copyable code data-testid="vkey">
                {vkey}
              </Text>
            </Descriptions.Item>
            <Descriptions.Item label="到期时间">
              {c.expire_at && c.expire_at > 0 ? dayjs(c.expire_at * 1000).format('YYYY-MM-DD HH:mm') : '永久'}
            </Descriptions.Item>
            <Descriptions.Item label="隧道数上限">{c.max_tunnel_num ?? '-'}</Descriptions.Item>
          </Descriptions>

          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            message="部署客户端 (npc)"
            description="在需要内网穿透的设备上运行以下命令连接本实例（请将服务器IP/端口替换为实际值）。"
          />
          <Paragraph style={{ marginBottom: 6 }}>
            <Text type="secondary">Linux / macOS：</Text>
          </Paragraph>
          <Input.TextArea value={linuxCmd} readOnly autoSize style={{ marginBottom: 12, fontFamily: 'monospace' }} data-testid="deploy-linux" />
          <Paragraph style={{ marginBottom: 6 }}>
            <Text type="secondary">Windows：</Text>
          </Paragraph>
          <Input.TextArea value={winCmd} readOnly autoSize style={{ fontFamily: 'monospace' }} />
        </>
      )}
    </Drawer>
  )
}
