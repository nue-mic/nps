import { useEffect, useRef, useState } from 'react'
import {
  PageContainer,
  ProTable,
  DrawerForm,
  ProFormSelect,
  ProFormDigit,
  ProFormText,
  ProFormTextArea,
  ProFormSwitch,
  ProFormDateTimePicker,
  ProFormDependency,
  type ActionType,
  type ProColumns,
} from '@ant-design/pro-components'
import { Tag, Button, App as AntApp, Popconfirm, Space, Collapse, Alert } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import {
  fetchTunnels,
  createTunnel,
  updateTunnel,
  deleteTunnel,
  startTunnel,
  stopTunnel,
  TUNNEL_MODES,
  TUNNEL_MODE_TIPS,
  TARGET_TYPES,
  ACL_MODES,
  PROXY_PROTOCOLS,
  bytesToMB,
  mbToBytes,
  bpsToKB,
  kbToBps,
  type Tunnel,
  type TunnelInput,
} from '@/services/tunnel'
import { fetchClients } from '@/services/auth'
import type { NpsClient } from '@/services/types'
import { DRAWER_WIDTH } from '@/constants/ui'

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

// 表单值类型(含 UI 专用的 MB / KB·s⁻¹ / dayjs 字段)
type TunnelFormValues = Record<string, unknown>

export default function TunnelsPage() {
  const actionRef = useRef<ActionType>()
  const { message } = AntApp.useApp()
  const [clients, setClients] = useState<NpsClient[]>([])
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Tunnel | null>(null)
  const [formKey, setFormKey] = useState(0) // 每次打开 +1,强制 DrawerForm 重建以应用新的 initialValues

  useEffect(() => {
    fetchClients({ offset: 0, limit: 100 }).then((r) => setClients(r.list))
  }, [])

  const reload = () => actionRef.current?.reload()

  const openCreate = () => {
    setEditing(null)
    setFormKey((k) => k + 1)
    setOpen(true)
  }
  const openEdit = (row: Tunnel) => {
    setEditing(row)
    setFormKey((k) => k + 1)
    setOpen(true)
  }

  // 新建默认值
  const createDefaults: TunnelFormValues = {
    mode: 'tcp',
    client_id: clients[0]?.id,
    enable_http: true,
    enable_socks5: true,
    target_type: 'all',
    proxy_protocol: 0,
    local_proxy: false,
    entry_acl_mode: 0,
    dest_acl_mode: 0,
  }

  // 隧道 → 表单值(编辑预填,含单位反向换算)
  const toFormValues = (t: Tunnel): TunnelFormValues => ({
    client_id: t.client_id,
    mode: t.mode,
    remark: t.remark,
    server_ip: t.server_ip,
    port: t.port || undefined,
    target: t.target,
    target_type: t.target_type || 'all',
    password: t.password,
    local_path: t.local_path,
    strip_pre: t.strip_pre,
    local_proxy: !!t.local_proxy,
    proxy_protocol: t.proxy_protocol ?? 0,
    auth: t.auth,
    enable_http: t.enable_http ?? true,
    enable_socks5: t.enable_socks5 ?? true,
    entry_acl_mode: t.entry_acl_mode ?? 0,
    entry_acl_rules: t.entry_acl_rules,
    dest_acl_mode: t.dest_acl_mode ?? 0,
    dest_acl_rules: t.dest_acl_rules,
    flow_limit_mb: bytesToMB(t.flow_limit_total_bytes),
    rate_limit_kb: bpsToKB(t.rate_limit_total_bps),
    max_connections: t.max_connections || undefined,
    expire_at: t.expire_at && t.expire_at > 0 ? dayjs.unix(t.expire_at) : undefined,
  })

  // 表单值 → 请求体(含单位换算 + 编辑乐观锁)
  const submit = async (values: TunnelFormValues) => {
    const v = values as Record<string, any>
    const input: TunnelInput = {
      client_id: Number(v.client_id),
      mode: v.mode,
      remark: v.remark,
      server_ip: v.server_ip,
      port: v.port ? Number(v.port) : 0,
      target: v.target,
      target_type: v.target_type,
      password: v.password,
      local_path: v.local_path,
      strip_pre: v.strip_pre,
      local_proxy: !!v.local_proxy,
      proxy_protocol: Number(v.proxy_protocol || 0),
      auth: v.auth,
      enable_http: !!v.enable_http,
      enable_socks5: !!v.enable_socks5,
      entry_acl_mode: Number(v.entry_acl_mode || 0),
      entry_acl_rules: v.entry_acl_rules,
      dest_acl_mode: Number(v.dest_acl_mode || 0),
      dest_acl_rules: v.dest_acl_rules,
      flow_limit_total_bytes: mbToBytes(v.flow_limit_mb),
      rate_limit_total_bps: kbToBps(v.rate_limit_kb),
      max_connections: Number(v.max_connections || 0),
      expire_at: v.expire_at ? dayjs(v.expire_at).format('YYYY-MM-DD HH:mm:ss') : '',
    }
    try {
      if (editing) {
        input.expected_revision = editing.revision
        await updateTunnel(editing.id, input)
        message.success('隧道已更新')
      } else {
        await createTunnel(input)
        message.success('隧道已创建')
      }
      setOpen(false)
      reload()
      return true
    } catch (e) {
      message.error((e as Error).message)
      return false
    }
  }

  // 按类型渲染专属字段(核心修复:不同类型显示不同配置项)
  const renderModeFields = (mode: string) => {
    const portField = (label: string, tip: string) => (
      <ProFormDigit
        name="port"
        label={label}
        min={1}
        max={65535}
        tooltip={tip}
        placeholder="留空则自动分配"
        rules={[{ required: true, message: `请填写${label}` }]}
      />
    )
    const targetField = (required: boolean) => (
      <ProFormTextArea
        name="target"
        label="目标地址"
        rules={required ? [{ required: true, message: '请填写目标地址' }] : []}
        fieldProps={{ autoSize: { minRows: 1, maxRows: 4 } }}
        placeholder="例如 127.0.0.1:8080;多个目标换行可实现负载均衡"
        tooltip="代理到的内网地址 IP:端口;代理到本机可只填端口号"
      />
    )
    switch (mode) {
      case 'tcp':
      case 'udp':
        return (
          <>
            {portField('远程端口', '服务端对外监听的端口,外网访问此端口直达内网')}
            {targetField(true)}
            <ProFormSelect
              name="proxy_protocol"
              label="Proxy Protocol"
              options={PROXY_PROTOCOLS}
              allowClear={false}
              tooltip="向目标传递真实来源 IP,需目标服务支持"
            />
            <ProFormSwitch name="local_proxy" label="代理到服务端本机" />
          </>
        )
      case 'mixProxy':
        return (
          <>
            {portField('监听端口', '服务端开放的代理端口,客户端将其设为 HTTP / SOCKS5 代理')}
            <ProFormSwitch name="enable_http" label="启用 HTTP 代理" />
            <ProFormSwitch name="enable_socks5" label="启用 SOCKS5 代理" />
            <ProFormTextArea
              name="auth"
              label="账号认证(可选)"
              fieldProps={{ autoSize: { minRows: 2, maxRows: 4 } }}
              placeholder="用户名=密码,每行一个;留空则不鉴权"
              tooltip="为代理设置访问账号,格式 user=pass"
            />
          </>
        )
      case 'secret':
      case 'p2p':
        return (
          <>
            <ProFormSelect name="target_type" label="目标类型" options={TARGET_TYPES} allowClear={false} />
            {targetField(true)}
            <ProFormText
              name="password"
              label="唯一密钥"
              rules={[{ required: true, message: '请设置连接密钥' }]}
              placeholder="访问端需使用相同密钥连接"
              tooltip="私密代理 / P2P 的唯一标识,两端必须一致"
            />
            <ProFormSwitch name="local_proxy" label="代理到服务端本机" />
          </>
        )
      case 'file':
        return (
          <>
            {portField('监听端口', '服务端对外提供文件访问的端口')}
            <ProFormText
              name="local_path"
              label="本地路径"
              rules={[{ required: true, message: '请填写本地目录' }]}
              placeholder="例如 /home/www 或 D:\\share"
              tooltip="客户端机器上要共享的目录"
            />
            <ProFormText name="strip_pre" label="访问前缀" placeholder="例如 /static;可留空" tooltip="访问 URL 中需剥离的路径前缀" />
          </>
        )
      default:
        return null
    }
  }

  const columns: ProColumns<Tunnel>[] = [
    { title: 'ID', dataIndex: 'id', width: 64, hideInSearch: true },
    { title: '客户端', dataIndex: 'client_id', width: 80, hideInSearch: true },
    {
      title: '类型',
      dataIndex: 'mode',
      width: 130,
      hideInSearch: true,
      render: (_, r) => <Tag color="cyan">{modeLabel[r.mode] || r.mode}</Tag>,
    },
    {
      title: '端口',
      dataIndex: 'port',
      width: 80,
      hideInSearch: true,
      render: (_, r) => (r.port > 0 ? r.port : '—'),
    },
    {
      title: '目标 / 密钥',
      dataIndex: 'target',
      ellipsis: true,
      hideInSearch: true,
      render: (_, r) => {
        if (r.mode === 'mixProxy') return <span style={{ color: '#999' }}>HTTP/SOCKS5 代理</span>
        if (r.mode === 'file') return r.local_path || '—'
        if (r.mode === 'secret' || r.mode === 'p2p') return r.password ? `密钥 ${r.password}` : r.target || '—'
        return r.target || '—'
      },
    },
    { title: '备注', dataIndex: 'remark', ellipsis: true },
    {
      title: '状态',
      dataIndex: 'status',
      width: 130,
      hideInSearch: true,
      render: (_, r) => (
        <Space size={4}>
          {r.status ? <Tag color="success">已启用</Tag> : <Tag>已停用</Tag>}
          {r.run_status && <Tag color="processing">运行中</Tag>}
        </Space>
      ),
    },
    {
      title: '流量',
      key: 'flow',
      width: 100,
      hideInSearch: true,
      render: (_, r) => fmtBytes(r.service_total_bytes),
    },
    {
      title: '操作',
      key: 'op',
      width: 170,
      hideInSearch: true,
      fixed: 'right',
      render: (_, r) => [
        <Button key="edit" size="small" type="link" onClick={() => openEdit(r)}>
          编辑
        </Button>,
        r.status ? (
          <Button
            key="stop"
            size="small"
            type="link"
            onClick={async () => {
              await stopTunnel(r.id)
              message.success('已停止')
              reload()
            }}
          >
            停止
          </Button>
        ) : (
          <Button
            key="start"
            size="small"
            type="link"
            onClick={async () => {
              await startTunnel(r.id)
              message.success('已启动')
              reload()
            }}
          >
            启动
          </Button>
        ),
        <Popconfirm
          key="del"
          title="确认删除该隧道？"
          onConfirm={async () => {
            await deleteTunnel(r.id)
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
    <PageContainer title="隧道配置" subTitle="在线管理您的内网穿透隧道（TCP / UDP / 混合代理 / 私密 / P2P / 文件）">
      <ProTable<Tunnel>
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        scroll={{ x: 980 }}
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
          <Button key="create" type="primary" icon={<PlusOutlined />} data-testid="new-tunnel" onClick={openCreate}>
            新建隧道
          </Button>,
        ]}
      />

      <DrawerForm<TunnelFormValues>
        key={formKey}
        title={editing ? `编辑隧道 #${editing.id}` : '新建隧道'}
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
        <ProFormSelect
          name="mode"
          label="隧道类型"
          rules={[{ required: true }]}
          options={TUNNEL_MODES as unknown as { value: string; label: string }[]}
          allowClear={false}
        />
        {/* 类型用途说明:让用户一看就懂 */}
        <ProFormDependency name={['mode']}>
          {({ mode }) =>
            TUNNEL_MODE_TIPS[mode] ? (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                message={modeLabel[mode]}
                description={TUNNEL_MODE_TIPS[mode]}
              />
            ) : null
          }
        </ProFormDependency>
        {/* 类型专属字段(核心:随类型变化) */}
        <ProFormDependency name={['mode']}>{({ mode }) => renderModeFields(mode)}</ProFormDependency>
        <ProFormText name="remark" label="备注" placeholder="便于识别此隧道的用途" />

        {/* 高级选项:默认折叠,forceRender 保证字段始终注册 */}
        <Collapse
          ghost
          items={[
            {
              key: 'adv',
              label: '高级选项（限流 / 限速 / 访问控制 / 到期）',
              forceRender: true,
              children: (
                <>
                  <ProFormText name="server_ip" label="服务端 IP" placeholder="默认 0.0.0.0（全部网卡）" tooltip="多 IP 服务器可指定监听 IP" />
                  <ProFormDigit name="flow_limit_mb" label="流量上限 (MB)" min={0} placeholder="0 或留空 = 不限" />
                  <ProFormDigit name="rate_limit_kb" label="带宽限制 (KB/s)" min={0} placeholder="0 或留空 = 不限" />
                  <ProFormDigit name="max_connections" label="最大连接数" min={0} placeholder="0 或留空 = 不限" />
                  <ProFormDateTimePicker
                    name="expire_at"
                    label="到期时间"
                    placeholder="留空 = 永不过期"
                    fieldProps={{ style: { width: '100%' } }}
                  />
                  <ProFormSelect
                    name="entry_acl_mode"
                    label="入口访问控制"
                    options={ACL_MODES}
                    allowClear={false}
                    tooltip="按来源 IP 限制谁能访问此隧道"
                  />
                  <ProFormDependency name={['entry_acl_mode']}>
                    {({ entry_acl_mode }) =>
                      Number(entry_acl_mode) !== 0 ? (
                        <ProFormTextArea
                          name="entry_acl_rules"
                          label="入口规则"
                          fieldProps={{ autoSize: { minRows: 3, maxRows: 6 } }}
                          placeholder="每行一条：IP / CIDR / geoip:国家代码"
                        />
                      ) : null
                    }
                  </ProFormDependency>
                  {/* 目标访问控制:仅混合代理 */}
                  <ProFormDependency name={['mode']}>
                    {({ mode }) =>
                      mode === 'mixProxy' ? (
                        <>
                          <ProFormSelect
                            name="dest_acl_mode"
                            label="目标访问控制"
                            options={ACL_MODES}
                            allowClear={false}
                            tooltip="限制代理可访问的目标地址"
                          />
                          <ProFormDependency name={['dest_acl_mode']}>
                            {({ dest_acl_mode }) =>
                              Number(dest_acl_mode) !== 0 ? (
                                <ProFormTextArea
                                  name="dest_acl_rules"
                                  label="目标规则"
                                  fieldProps={{ autoSize: { minRows: 3, maxRows: 6 } }}
                                  placeholder="每行一条：IP / CIDR / 域名 / 通配符域名"
                                />
                              ) : null
                            }
                          </ProFormDependency>
                        </>
                      ) : null
                    }
                  </ProFormDependency>
                </>
              ),
            },
          ]}
        />
      </DrawerForm>
    </PageContainer>
  )
}
