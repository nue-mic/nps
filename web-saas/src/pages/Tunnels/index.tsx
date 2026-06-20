import { useEffect, useRef, useState } from 'react'
import {
  PageContainer,
  ProTable,
  ModalForm,
  ProFormSelect,
  ProFormDigit,
  ProFormText,
  type ActionType,
  type ProColumns,
} from '@ant-design/pro-components'
import { Tag, Button, App as AntApp, Popconfirm } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import {
  fetchTunnels,
  createTunnel,
  deleteTunnel,
  TUNNEL_MODES,
  type Tunnel,
} from '@/services/tunnel'
import { fetchClients } from '@/services/auth'
import type { NpsClient } from '@/services/types'

const modeLabel = Object.fromEntries(TUNNEL_MODES.map((m) => [m.value, m.label]))

function fmtBytes(n?: number): string {
  if (!n || n <= 0) return '0 B'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let v = n
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(2)} ${u[i]}`
}

export default function TunnelsPage() {
  const actionRef = useRef<ActionType>()
  const { message } = AntApp.useApp()
  const [clients, setClients] = useState<NpsClient[]>([])

  useEffect(() => {
    fetchClients({ offset: 0, limit: 100 }).then((r) => setClients(r.list))
  }, [])

  const columns: ProColumns<Tunnel>[] = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '客户端', dataIndex: 'client_id', width: 90, hideInSearch: true },
    {
      title: '类型',
      dataIndex: 'mode',
      width: 110,
      hideInSearch: true,
      render: (_, r) => <Tag color="cyan">{modeLabel[r.mode] || r.mode}</Tag>,
    },
    { title: '远程端口', dataIndex: 'port', width: 100, hideInSearch: true },
    { title: '目标地址', dataIndex: 'target', ellipsis: true, hideInSearch: true },
    { title: '备注', dataIndex: 'remark', ellipsis: true },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      hideInSearch: true,
      render: (_, r) =>
        r.status ? <Tag color="success">已启用</Tag> : <Tag color="default">已停用</Tag>,
    },
    {
      title: '流量',
      key: 'flow',
      width: 110,
      hideInSearch: true,
      render: (_, r) => fmtBytes(r.service_total_bytes),
    },
    {
      title: '操作',
      key: 'op',
      width: 90,
      hideInSearch: true,
      render: (_, r) => (
        <Popconfirm
          title="确认删除该隧道？"
          onConfirm={async () => {
            await deleteTunnel(r.id)
            message.success('已删除')
            actionRef.current?.reload()
          }}
        >
          <Button size="small" danger type="link">
            删除
          </Button>
        </Popconfirm>
      ),
    },
  ]

  return (
    <PageContainer title="隧道配置" subTitle="在线管理您的内网穿透隧道（TCP/UDP/SOCKS5/私密/P2P）">
      <ProTable<Tunnel>
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        options={{ reload: true, density: true }}
        search={{ labelWidth: 'auto' }}
        request={async (params) => {
          const offset = ((params.current || 1) - 1) * (params.pageSize || 10)
          const res = await fetchTunnels({
            offset,
            limit: params.pageSize || 10,
            search: (params.remark as string) || undefined,
          })
          return { data: res.list, success: true, total: res.pagination?.total ?? res.list.length }
        }}
        pagination={{ pageSize: 10 }}
        toolBarRender={() => [
          <ModalForm<{ client_id: number; mode: string; port: number; target: string; remark: string }>
            key="create"
            title="新建隧道"
            trigger={
              <Button type="primary" icon={<PlusOutlined />} data-testid="new-tunnel">
                新建隧道
              </Button>
            }
            initialValues={{ mode: 'tcp', client_id: clients[0]?.id }}
            modalProps={{ destroyOnClose: true }}
            onFinish={async (values) => {
              try {
                await createTunnel({
                  client_id: Number(values.client_id),
                  mode: values.mode,
                  port: Number(values.port),
                  target: values.target,
                  remark: values.remark,
                })
                message.success('隧道已创建')
                actionRef.current?.reload()
                return true
              } catch (e) {
                message.error((e as Error).message)
                return false
              }
            }}
          >
            <ProFormSelect
              name="client_id"
              label="客户端实例"
              rules={[{ required: true }]}
              options={clients.map((c) => ({
                value: c.id,
                label: `${c.remark || '未命名实例'} (ID:${c.id})`,
              }))}
            />
            <ProFormSelect name="mode" label="隧道类型" rules={[{ required: true }]} options={TUNNEL_MODES} />
            <ProFormDigit
              name="port"
              label="远程端口"
              min={1}
              max={65535}
              rules={[{ required: true }]}
              tooltip="服务端监听的端口，1-65535"
            />
            <ProFormText name="target" label="目标地址" placeholder="例如 127.0.0.1:8080" />
            <ProFormText name="remark" label="备注" />
          </ModalForm>,
        ]}
      />
    </PageContainer>
  )
}
