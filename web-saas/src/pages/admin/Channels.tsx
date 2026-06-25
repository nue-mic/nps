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
import { Button, App as AntApp, Popconfirm } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import { adminListChannels, adminCreateChannel, adminDeleteChannel, type Channel } from '@/services/admin'
import { DRAWER_WIDTH } from '@/constants/ui'

export default function AdminChannels() {
  const actionRef = useRef<ActionType>()
  const { message } = AntApp.useApp()
  const columns: ProColumns<Channel>[] = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '渠道名称', dataIndex: 'name' },
    { title: '渠道码', dataIndex: 'code', copyable: true, width: 180 },
    { title: '佣金率(‱)', dataIndex: 'commission_rate', width: 110 },
    { title: '余额', dataIndex: 'balance_cents', width: 100, render: (_, r) => `¥${(r.balance_cents / 100).toFixed(2)}` },
    {
      title: '操作',
      key: 'op',
      width: 80,
      render: (_, r) => (
        <Popconfirm
          title="确认删除？"
          onConfirm={async () => {
            await adminDeleteChannel(r.id)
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
    <PageContainer title="渠道管理" subTitle="经销商/渠道分销与佣金">
      <ProTable<Channel>
        actionRef={actionRef}
        rowKey="id"
        search={false}
        options={{ reload: true }}
        columns={columns}
        request={async () => {
          const list = await adminListChannels()
          return { data: list, success: true, total: list.length }
        }}
        toolBarRender={() => [
          <DrawerForm
            key="add"
            title="新建渠道"
            trigger={<Button type="primary" icon={<PlusOutlined />} data-testid="new-channel">新建渠道</Button>}
            drawerProps={{ destroyOnClose: true }}
            width={DRAWER_WIDTH}
            onFinish={async (v: Record<string, unknown>) => {
              try {
                await adminCreateChannel({
                  name: String(v.name),
                  commission_rate: Number(v.commission_rate) || 0,
                  remark: String(v.remark || ''),
                })
                message.success('渠道已创建')
                actionRef.current?.reload()
                return true
              } catch (e) {
                message.error((e as Error).message)
                return false
              }
            }}
          >
            <ProFormText name="name" label="渠道名称" rules={[{ required: true }]} />
            <ProFormDigit name="commission_rate" label="佣金率(万分比 ‱)" min={0} max={10000} initialValue={1000} />
            <ProFormText name="remark" label="备注" />
          </DrawerForm>,
        ]}
      />
    </PageContainer>
  )
}
