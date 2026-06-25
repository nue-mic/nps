import { useEffect, useRef, useState } from 'react'
import {
  PageContainer,
  ProTable,
  DrawerForm,
  ProFormDigit,
  ProFormText,
  ProFormSelect,
  type ActionType,
  type ProColumns,
} from '@ant-design/pro-components'
import { Button, Tag, App as AntApp } from 'antd'
import { PlusOutlined, DownloadOutlined } from '@ant-design/icons'
import {
  adminGenerateCodes,
  adminListBatches,
  adminListCodes,
  adminListProducts,
  type CodeBatch,
} from '@/services/admin'
import type { Product } from '@/services/commerce'
import { DRAWER_WIDTH } from '@/constants/ui'

export default function AdminCodes() {
  const actionRef = useRef<ActionType>()
  const { message } = AntApp.useApp()
  const [products, setProducts] = useState<Product[]>([])

  useEffect(() => {
    adminListProducts().then((r) => setProducts(r.products))
  }, [])

  const exportBatch = async (batchId: number, batchNo: string) => {
    const codes = await adminListCodes(batchId)
    const text = codes.map((c) => c.code).join('\n')
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `codes-${batchNo}.txt`
    a.click()
    message.success(`已导出 ${codes.length} 个卡密`)
  }

  const columns: ProColumns<CodeBatch>[] = [
    { title: '批次号', dataIndex: 'batch_no', copyable: true, width: 180 },
    { title: '商品ID', dataIndex: 'product_id', width: 90 },
    { title: '总数', dataIndex: 'total', width: 80 },
    { title: '已用', dataIndex: 'used', width: 80, render: (_, r) => <Tag color={r.used > 0 ? 'orange' : 'default'}>{r.used}</Tag> },
    { title: '前缀', dataIndex: 'prefix', width: 100 },
    {
      title: '操作',
      key: 'op',
      width: 110,
      render: (_, r) => (
        <Button size="small" type="link" icon={<DownloadOutlined />} onClick={() => exportBatch(r.id, r.batch_no)}>
          导出卡密
        </Button>
      ),
    },
  ]

  return (
    <PageContainer title="激活码管理" subTitle="生成激活码批次、导出卡密">
      <ProTable<CodeBatch>
        actionRef={actionRef}
        rowKey="id"
        search={false}
        options={{ reload: true }}
        columns={columns}
        request={async () => {
          const list = await adminListBatches()
          return { data: list, success: true, total: list.length }
        }}
        toolBarRender={() => [
          <DrawerForm
            key="gen"
            title="生成激活码批次"
            trigger={
              <Button type="primary" icon={<PlusOutlined />} data-testid="gen-codes">
                生成批次
              </Button>
            }
            drawerProps={{ destroyOnClose: true }}
            width={DRAWER_WIDTH}
            onFinish={async (v: Record<string, unknown>) => {
              try {
                await adminGenerateCodes(Number(v.product_id), Number(v.count), String(v.prefix || ''))
                message.success('批次已生成')
                actionRef.current?.reload()
                return true
              } catch (e) {
                message.error((e as Error).message)
                return false
              }
            }}
          >
            <ProFormSelect
              name="product_id"
              label="关联商品"
              rules={[{ required: true }]}
              options={products.map((p) => ({ value: p.id, label: `${p.name} (ID:${p.id})` }))}
            />
            <ProFormDigit name="count" label="生成数量" min={1} max={10000} rules={[{ required: true }]} initialValue={10} />
            <ProFormText name="prefix" label="前缀(可选)" placeholder="如 NPS" />
          </DrawerForm>,
        ]}
      />
    </PageContainer>
  )
}
