import { useEffect, useRef, useState } from 'react'
import {
  PageContainer,
  ProTable,
  DrawerForm,
  ProFormText,
  ProFormTextArea,
  ProFormSelect,
  ProFormSwitch,
  ProFormDigit,
  ProFormDateTimePicker,
  ProFormDependency,
  type ActionType,
  type ProColumns,
} from '@ant-design/pro-components'
import { Tag, Button, App as AntApp, Popconfirm, Space, Collapse, Alert } from 'antd'
import { PlusOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import {
  fetchHosts,
  createHost,
  updateHost,
  deleteHost,
  startHost,
  stopHost,
  HOST_SCHEMES,
  bytesToMB,
  mbToBytes,
  bpsToKB,
  kbToBps,
  type Host,
  type HostInput,
} from '@/services/host'
import { ACL_MODES, PROXY_PROTOCOLS } from '@/services/tunnel'
import { fetchClients } from '@/services/auth'
import type { NpsClient } from '@/services/types'
import CertModal from '@/components/CertModal'
import { DRAWER_WIDTH } from '@/constants/ui'

type HostFormValues = Record<string, unknown>

export default function HostsPage() {
  const actionRef = useRef<ActionType>()
  const { message } = AntApp.useApp()
  const [clients, setClients] = useState<NpsClient[]>([])
  const [certHost, setCertHost] = useState<Host | null>(null)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Host | null>(null)
  const [formKey, setFormKey] = useState(0)

  useEffect(() => {
    fetchClients({ offset: 0, limit: 100 }).then((r) => setClients(r.list))
  }, [])

  const reload = () => actionRef.current?.reload()
  const openCreate = () => {
    setEditing(null)
    setFormKey((k) => k + 1)
    setOpen(true)
  }
  const openEdit = (row: Host) => {
    setEditing(row)
    setFormKey((k) => k + 1)
    setOpen(true)
  }

  const createDefaults: HostFormValues = {
    scheme: 'http',
    client_id: clients[0]?.id,
    entry_acl_mode: 0,
    proxy_protocol: 0,
    auto_https: false,
    https_just_proxy: false,
    auto_ssl: false,
    auto_cors: false,
    compat_mode: false,
    tls_offload: false,
    target_is_https: false,
    local_proxy: false,
  }

  const toFormValues = (h: Host): HostFormValues => ({
    client_id: h.client_id,
    host: h.host,
    target: h.target,
    scheme: h.scheme || 'http',
    remark: h.remark,
    https_just_proxy: !!h.https_just_proxy,
    tls_offload: !!h.tls_offload,
    auto_ssl: !!h.auto_ssl,
    auto_https: !!h.auto_https,
    auto_cors: !!h.auto_cors,
    compat_mode: !!h.compat_mode,
    target_is_https: !!h.target_is_https,
    cert_file: h.cert_file,
    key_file: h.key_file,
    location: h.location,
    path_rewrite: h.path_rewrite,
    redirect_url: h.redirect_url,
    host_change: h.host_change,
    header: h.header,
    resp_header: h.resp_header,
    auth: h.auth,
    proxy_protocol: h.proxy_protocol ?? 0,
    local_proxy: !!h.local_proxy,
    entry_acl_mode: h.entry_acl_mode ?? 0,
    entry_acl_rules: h.entry_acl_rules,
    flow_limit_mb: bytesToMB(h.flow_limit_total_bytes),
    rate_limit_kb: bpsToKB(h.rate_limit_total_bps),
    max_connections: h.max_connections || undefined,
    expire_at: h.expire_at && h.expire_at > 0 ? dayjs.unix(h.expire_at) : undefined,
  })

  const submit = async (values: HostFormValues) => {
    const v = values as Record<string, any>
    const input: HostInput = {
      client_id: Number(v.client_id),
      host: String(v.host || ''),
      target: v.target,
      scheme: v.scheme || 'http',
      remark: v.remark,
      https_just_proxy: !!v.https_just_proxy,
      tls_offload: !!v.tls_offload,
      auto_ssl: !!v.auto_ssl,
      auto_https: !!v.auto_https,
      auto_cors: !!v.auto_cors,
      compat_mode: !!v.compat_mode,
      target_is_https: !!v.target_is_https,
      cert_file: v.cert_file,
      key_file: v.key_file,
      location: v.location,
      path_rewrite: v.path_rewrite,
      redirect_url: v.redirect_url,
      host_change: v.host_change,
      header: v.header,
      resp_header: v.resp_header,
      auth: v.auth,
      proxy_protocol: Number(v.proxy_protocol || 0),
      local_proxy: !!v.local_proxy,
      entry_acl_mode: Number(v.entry_acl_mode || 0),
      entry_acl_rules: v.entry_acl_rules,
      flow_limit_total_bytes: mbToBytes(v.flow_limit_mb),
      rate_limit_total_bps: kbToBps(v.rate_limit_kb),
      max_connections: Number(v.max_connections || 0),
      expire_at: v.expire_at ? dayjs(v.expire_at).format('YYYY-MM-DD HH:mm:ss') : '',
    }
    try {
      if (editing) {
        input.expected_revision = editing.revision
        await updateHost(editing.id, input)
        message.success('域名已更新')
      } else {
        await createHost(input)
        message.success('域名已创建')
      }
      setOpen(false)
      reload()
      return true
    } catch (e) {
      message.error((e as Error).message)
      return false
    }
  }

  const certTag = (h: Host) => {
    if (h.auto_ssl) return <Tag color="processing" icon={<SafetyCertificateOutlined />}>自动SSL</Tag>
    if (h.cert_hash) return <Tag color="success" icon={<SafetyCertificateOutlined />}>已配置</Tag>
    return <Tag>未配置</Tag>
  }

  const columns: ProColumns<Host>[] = [
    { title: 'ID', dataIndex: 'id', width: 64, hideInSearch: true },
    { title: '域名', dataIndex: 'host', copyable: true, ellipsis: true },
    {
      title: '协议',
      dataIndex: 'scheme',
      width: 110,
      hideInSearch: true,
      render: (_, r) => <Tag>{HOST_SCHEMES.find((s) => s.value === (r.scheme || 'http'))?.label || r.scheme}</Tag>,
    },
    { title: '目标地址', dataIndex: 'target', ellipsis: true, hideInSearch: true },
    { title: '证书', key: 'cert', width: 110, hideInSearch: true, render: (_, r) => certTag(r) },
    { title: '备注', dataIndex: 'remark', ellipsis: true, hideInSearch: true },
    {
      title: '状态',
      dataIndex: 'is_close',
      width: 90,
      hideInSearch: true,
      render: (_, r) => (r.is_close ? <Tag>已停用</Tag> : <Tag color="success">已启用</Tag>),
    },
    {
      title: '操作',
      key: 'op',
      width: 220,
      hideInSearch: true,
      fixed: 'right',
      render: (_, r) => [
        <Button key="edit" size="small" type="link" onClick={() => openEdit(r)}>
          编辑
        </Button>,
        r.is_close ? (
          <Button
            key="start"
            size="small"
            type="link"
            onClick={async () => {
              await startHost(r.id)
              message.success('已启动')
              reload()
            }}
          >
            启动
          </Button>
        ) : (
          <Button
            key="stop"
            size="small"
            type="link"
            onClick={async () => {
              await stopHost(r.id)
              message.success('已停止')
              reload()
            }}
          >
            停止
          </Button>
        ),
        <Button key="cert" size="small" type="link" onClick={() => setCertHost(r)} data-testid={`cert-${r.id}`}>
          证书
        </Button>,
        <Popconfirm
          key="del"
          title="确认删除该域名？"
          onConfirm={async () => {
            await deleteHost(r.id)
            message.success('已删除')
            reload()
          }}
        >
          <Button size="small" danger type="link">
            删除
          </Button>
        </Popconfirm>,
      ],
    },
  ]

  return (
    <PageContainer title="域名转发" subTitle="域名解析转发与 SSL 证书（HTTP / HTTPS 反向代理）">
      <ProTable<Host>
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        scroll={{ x: 1080 }}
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
          <Button key="create" type="primary" icon={<PlusOutlined />} data-testid="new-host" onClick={openCreate}>
            新建域名
          </Button>,
        ]}
      />

      <DrawerForm<HostFormValues>
        key={formKey}
        title={editing ? `编辑域名 #${editing.id}` : '新建域名转发'}
        open={open}
        onOpenChange={setOpen}
        width={DRAWER_WIDTH}
        drawerProps={{ destroyOnClose: true }}
        initialValues={editing ? toFormValues(editing) : createDefaults}
        onFinish={submit}
        submitter={{ searchConfig: { submitText: editing ? '保存' : '创建' } }}
      >
        <ProFormSelect
          name="client_id"
          label="客户端实例"
          rules={[{ required: true, message: '请选择客户端实例' }]}
          options={clients.map((c) => ({ value: c.id, label: `${c.remark || '未命名实例'} (ID:${c.id})` }))}
        />
        <ProFormText name="host" label="域名" rules={[{ required: true, message: '请填写域名' }]} placeholder="如 app.example.com" />
        <ProFormTextArea
          name="target"
          label="目标地址"
          fieldProps={{ autoSize: { minRows: 1, maxRows: 4 } }}
          placeholder="例如 127.0.0.1:8080;多个目标换行可实现负载均衡"
          tooltip="内网服务地址 IP:端口"
        />
        <ProFormSelect name="scheme" label="协议" options={HOST_SCHEMES} allowClear={false} />

        {/* scheme / TLS 三级联动:协议 → 是否显示 TLS 选项 → 是否显示证书 */}
        <ProFormDependency name={['scheme', 'https_just_proxy', 'auto_ssl']}>
          {({ scheme, https_just_proxy, auto_ssl }) => {
            const allowTLS = scheme === 'https' || scheme === 'all'
            if (!allowTLS) return null
            const showCert = !https_just_proxy
            return (
              <>
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 16 }}
                  message="HTTPS 已启用"
                  description="可开启自动跳转、TLS 透传,或配置 SSL 证书(自动申请 / 手动 PEM,亦可用列表「证书」按钮管理)。"
                />
                <ProFormSwitch name="auto_https" label="HTTP 自动跳转 HTTPS" tooltip="HTTP 访问自动 301 跳转到 HTTPS" />
                <ProFormSwitch name="https_just_proxy" label="仅透传 HTTPS（不卸载 TLS）" tooltip="开启后直接转发加密流量,服务端不解密,无需证书" />
                {showCert && (
                  <>
                    <ProFormSwitch name="auto_ssl" label="自动申请 SSL 证书（ACME）" />
                    {!auto_ssl && (
                      <>
                        <ProFormTextArea
                          name="cert_file"
                          label="证书 PEM（cert）"
                          fieldProps={{ autoSize: { minRows: 3, maxRows: 8 } }}
                          placeholder="粘贴证书内容;留空可用列表「证书」按钮管理"
                        />
                        <ProFormTextArea
                          name="key_file"
                          label="私钥 PEM（key）"
                          fieldProps={{ autoSize: { minRows: 3, maxRows: 8 } }}
                          placeholder="粘贴私钥内容;留空可用列表「证书」按钮管理"
                        />
                      </>
                    )}
                  </>
                )}
              </>
            )
          }}
        </ProFormDependency>

        <ProFormText name="remark" label="备注" placeholder="便于识别此域名的用途" />

        {/* 高级选项 */}
        <Collapse
          ghost
          items={[
            {
              key: 'adv',
              label: '高级选项（转发 / 重写 / 限流 / 访问控制）',
              forceRender: true,
              children: (
                <>
                  <ProFormSwitch name="target_is_https" label="目标为 HTTPS" tooltip="后端服务本身是 HTTPS 时开启" />
                  <ProFormSelect name="proxy_protocol" label="Proxy Protocol" options={PROXY_PROTOCOLS} allowClear={false} />
                  <ProFormSwitch name="local_proxy" label="代理到服务端本机" />
                  <ProFormSwitch name="auto_cors" label="自动 CORS 跨域" />
                  <ProFormSwitch name="compat_mode" label="兼容模式" />
                  <ProFormText name="location" label="URL 路由" placeholder="例如 /api;按路径分流,可留空" />
                  <ProFormText name="path_rewrite" label="路径重写" placeholder="例如 /api/=/;可留空" />
                  <ProFormText name="redirect_url" label="重定向 URL" placeholder="整站 301 跳转地址;可留空" />
                  <ProFormText name="host_change" label="请求 Host 改写" placeholder="转发时改写的 Host 头;可留空" />
                  <ProFormTextArea name="header" label="请求头注入" fieldProps={{ autoSize: { minRows: 2, maxRows: 4 } }} placeholder="key=value,每行一个" />
                  <ProFormTextArea name="resp_header" label="响应头注入" fieldProps={{ autoSize: { minRows: 2, maxRows: 4 } }} placeholder="key=value,每行一个" />
                  <ProFormTextArea name="auth" label="访问账号认证" fieldProps={{ autoSize: { minRows: 2, maxRows: 4 } }} placeholder="用户名=密码,每行一个;留空不鉴权" />
                  <ProFormDigit name="flow_limit_mb" label="流量上限 (MB)" min={0} placeholder="0 或留空 = 不限" />
                  <ProFormDigit name="rate_limit_kb" label="带宽限制 (KB/s)" min={0} placeholder="0 或留空 = 不限" />
                  <ProFormDigit name="max_connections" label="最大连接数" min={0} placeholder="0 或留空 = 不限" />
                  <ProFormDateTimePicker name="expire_at" label="到期时间" placeholder="留空 = 永不过期" fieldProps={{ style: { width: '100%' } }} />
                  <ProFormSelect name="entry_acl_mode" label="访问控制" options={ACL_MODES} allowClear={false} tooltip="按来源 IP 限制谁能访问" />
                  <ProFormDependency name={['entry_acl_mode']}>
                    {({ entry_acl_mode }) =>
                      Number(entry_acl_mode) !== 0 ? (
                        <ProFormTextArea
                          name="entry_acl_rules"
                          label="访问规则"
                          fieldProps={{ autoSize: { minRows: 3, maxRows: 6 } }}
                          placeholder="每行一条：IP / CIDR / geoip:国家代码"
                        />
                      ) : null
                    }
                  </ProFormDependency>
                </>
              ),
            },
          ]}
        />
      </DrawerForm>

      <CertModal
        host={certHost}
        open={!!certHost}
        onClose={(changed) => {
          setCertHost(null)
          if (changed) reload()
        }}
      />
    </PageContainer>
  )
}
