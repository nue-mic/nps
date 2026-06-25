import { useRef } from 'react'
import {
  PageContainer,
  ProTable,
  DrawerForm,
  ProFormText,
  ProFormDigit,
  type ActionType,
  type ProColumns,
} from '@ant-design/pro-components'
import { Button, Tag, App as AntApp, Popconfirm } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import { adminListServers, adminCreateServer, adminDeleteServer, type Server } from '@/services/admin'
import { DRAWER_WIDTH } from '@/constants/ui'

export default function AdminServers() {
  const actionRef = useRef<ActionType>()
  const { message } = AntApp.useApp()
  const columns: ProColumns<Server>[] = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '服务器名称', dataIndex: 'name' },
    { title: '区域', dataIndex: 'region', width: 120 },
    { title: '线路', dataIndex: 'isp', width: 90 },
    { title: '带宽(Mbps)', dataIndex: 'bandwidth_mbps', width: 110 },
    { title: '节点标识', dataIndex: 'node_ref', width: 140, ellipsis: true },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (_, r) => <Tag color={r.status === 'online' ? 'success' : 'default'}>{r.status}</Tag>,
    },
    {
      title: '操作',
      key: 'op',
      width: 80,
      render: (_, r) => (
        <Popconfirm
          title="确认删除？"
          onConfirm={async () => {
            await adminDeleteServer(r.id)
            message.success('已删除')
            actionRef.current?.reload()
          }}
        >
          <Button size="small" danger type="link">删除</Button>
        </Popconfirm>
      ),
    },
  ]
  return (
    <PageContainer title="服务器管理" subTitle="多服务器/区域目录（供选购实例落点）">
      <ProTable<Server>
        actionRef={actionRef}
        rowKey="id"
        search={false}
        options={{ reload: true }}
        columns={columns}
        request={async () => {
          const list = await adminListServers()
          return { data: list, success: true, total: list.length }
        }}
        toolBarRender={() => [
          <DrawerForm
            key="add"
            title="新建服务器"
            trigger={<Button type="primary" icon={<PlusOutlined />} data-testid="new-server">新建服务器</Button>}
            drawerProps={{ destroyOnClose: true }}
            width={DRAWER_WIDTH}
            onFinish={async (v: Record<string, unknown>) => {
              try {
                await adminCreateServer({
                  name: String(v.name),
                  region: String(v.region || ''),
                  isp: String(v.isp || ''),
                  node_ref: String(v.node_ref || ''),
                  bandwidth_mbps: Number(v.bandwidth_mbps) || 0,
                })
                message.success('服务器已创建')
                actionRef.current?.reload()
                return true
              } catch (e) {
                message.error((e as Error).message)
                return false
              }
            }}
          >
            <ProFormText name="name" label="名称" rules={[{ required: true }]} placeholder="如 深圳200M阿里云" />
            <ProFormText name="region" label="区域" placeholder="如 深圳" />
            <ProFormText name="isp" label="线路" placeholder="联通/电信/BGP" />
            <ProFormText name="node_ref" label="节点标识" placeholder="关联的 nps 节点/客户端标识" />
            <ProFormDigit name="bandwidth_mbps" label="带宽(Mbps)" min={0} />
          </DrawerForm>,
        ]}
      />
    </PageContainer>
  )
}
