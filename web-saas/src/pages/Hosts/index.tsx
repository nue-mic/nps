import { useEffect, useRef, useState } from 'react'
import {
  PageContainer,
  ProTable,
  ModalForm,
  ProFormText,
  ProFormSelect,
  ProFormSwitch,
  type ActionType,
  type ProColumns,
} from '@ant-design/pro-components'
import { Tag, Button, App as AntApp, Popconfirm } from 'antd'
import { PlusOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { fetchHosts, createHost, deleteHost, type Host } from '@/services/host'
import { fetchClients } from '@/services/auth'
import type { NpsClient } from '@/services/types'
import CertModal from '@/components/CertModal'

export default function HostsPage() {
  const actionRef = useRef<ActionType>()
  const { message } = AntApp.useApp()
  const [clients, setClients] = useState<NpsClient[]>([])
  const [certHost, setCertHost] = useState<Host | null>(null)

  useEffect(() => {
    fetchClients({ offset: 0, limit: 100 }).then((r) => setClients(r.list))
  }, [])

  const certTag = (h: Host) => {
    if (h.auto_ssl) return <Tag color="processing" icon={<SafetyCertificateOutlined />}>自动SSL</Tag>
    if (h.cert_hash) return <Tag color="success" icon={<SafetyCertificateOutlined />}>已配置</Tag>
    return <Tag>未配置</Tag>
  }

  const columns: ProColumns<Host>[] = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '域名', dataIndex: 'host', copyable: true, ellipsis: true },
    {
      title: '协议',
      dataIndex: 'scheme',
      width: 90,
      hideInSearch: true,
      render: (_, r) => <Tag>{r.scheme || 'all'}</Tag>,
    },
    { title: '目标地址', dataIndex: 'target', ellipsis: true, hideInSearch: true },
    { title: '证书', key: 'cert', width: 120, hideInSearch: true, render: (_, r) => certTag(r) },
    { title: '备注', dataIndex: 'remark', ellipsis: true, hideInSearch: true },
    {
      title: '状态',
      dataIndex: 'is_close',
      width: 100,
      hideInSearch: true,
      render: (_, r) => (r.is_close ? <Tag>已停用</Tag> : <Tag color="success">已启用</Tag>),
    },
    {
      title: '操作',
      key: 'op',
      width: 150,
      hideInSearch: true,
      render: (_, r) => [
        <Button key="cert" size="small" type="link" onClick={() => setCertHost(r)} data-testid={`cert-${r.id}`}>
          证书
        </Button>,
        <Popconfirm
          key="del"
          title="确认删除该域名？"
          onConfirm={async () => {
            await deleteHost(r.id)
            message.success('已删除')
            actionRef.current?.reload()
          }}
        >
          <Button size="small" danger type="link">删除</Button>
        </Popconfirm>,
      ],
    },
  ]

  return (
    <PageContainer title="域名转发" subTitle="域名解析转发与 SSL 证书（HTTP/HTTPS 反向代理）">
      <ProTable<Host>
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        options={{ reload: true, density: true }}
        search={{ labelWidth: 'auto' }}
        request={async (params) => {
          const offset = ((params.current || 1) - 1) * (params.pageSize || 10)
          const res = await fetchHosts({
            offset,
            limit: params.pageSize || 10,
            search: (params.host as string) || undefined,
          })
          return { data: res.list, success: true, total: res.pagination?.total ?? res.list.length }
        }}
        pagination={{ pageSize: 10 }}
        toolBarRender={() => [
          <ModalForm
            key="create"
            title="新建域名转发"
            trigger={
              <Button type="primary" icon={<PlusOutlined />} data-testid="new-host">
                新建域名
              </Button>
            }
            initialValues={{ scheme: 'http', client_id: clients[0]?.id, auto_https: false }}
            modalProps={{ destroyOnClose: true }}
            onFinish={async (v: Record<string, unknown>) => {
              try {
                await createHost({
                  client_id: Number(v.client_id),
                  host: String(v.host),
                  target: String(v.target || ''),
                  scheme: String(v.scheme || 'http'),
                  remark: String(v.remark || ''),
                  auto_https: !!v.auto_https,
                  auto_ssl: !!v.auto_https,
                })
                message.success('域名已创建')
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
              options={clients.map((c) => ({ value: c.id, label: `${c.remark || '未命名实例'} (ID:${c.id})` }))}
            />
            <ProFormText name="host" label="域名" rules={[{ required: true }]} placeholder="如 app.example.com" />
            <ProFormText name="target" label="目标地址" placeholder="例如 127.0.0.1:8080" />
            <ProFormSelect
              name="scheme"
              label="协议"
              options={[
                { value: 'http', label: 'HTTP' },
                { value: 'https', label: 'HTTPS' },
                { value: 'all', label: 'HTTP + HTTPS' },
              ]}
            />
            <ProFormSwitch name="auto_https" label="自动签发 SSL 证书" tooltip="启用后通过 ACME 自动申请/续期证书" />
            <ProFormText name="remark" label="备注" />
          </ModalForm>,
        ]}
      />
      <CertModal
        host={certHost}
        open={!!certHost}
        onClose={(changed) => {
          setCertHost(null)
          if (changed) actionRef.current?.reload()
        }}
      />
    </PageContainer>
  )
}
