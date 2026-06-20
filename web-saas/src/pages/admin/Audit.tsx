import { PageContainer, ProTable, type ProColumns } from '@ant-design/pro-components'
import { Tag } from 'antd'
import dayjs from 'dayjs'
import { adminAuditLogs, type AuditLog } from '@/services/admin'

export default function AdminAudit() {
  const columns: ProColumns<AuditLog>[] = [
    { title: '时间', dataIndex: 'created_at', width: 170, render: (_, r) => dayjs(r.created_at).format('YYYY-MM-DD HH:mm:ss') },
    { title: '操作者', dataIndex: 'actor', width: 120 },
    { title: '角色', dataIndex: 'role', width: 80, render: (_, r) => <Tag>{r.role}</Tag> },
    { title: '动作', dataIndex: 'action', width: 160, render: (_, r) => <Tag color="cyan">{r.action}</Tag> },
    { title: '对象', dataIndex: 'target_type', width: 120 },
    { title: '对象ID', dataIndex: 'target_id', width: 140, ellipsis: true },
    { title: '详情', dataIndex: 'detail', ellipsis: true },
    { title: 'IP', dataIndex: 'ip', width: 130 },
  ]
  return (
    <PageContainer title="审计日志" subTitle="关键操作审计记录">
      <ProTable<AuditLog>
        rowKey="id"
        search={false}
        options={{ reload: true }}
        columns={columns}
        request={async () => {
          const list = await adminAuditLogs()
          return { data: list, success: true, total: list.length }
        }}
      />
    </PageContainer>
  )
}
