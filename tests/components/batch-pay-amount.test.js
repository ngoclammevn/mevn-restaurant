import { afterEach, expect, test, vi } from 'vitest'
import { nextTick } from 'vue'
import { mountHost, hostFind, hostText } from '../helpers/vue-host.js'
const failIds = new Set()
vi.mock('@clerk/vue', async () => { const { ref } = await import('vue'); return { useUser: () => ({ user: ref({ id: 'me', fullName: 'Me' }) }) } })
vi.mock('../../src/composables/useProfile', async () => { const { ref } = await import('vue'); return { useProfile: () => ({ currentProfile: ref(null) }) } })
vi.mock('../../src/composables/useOrders', () => ({ useOrders: () => ({ togglePaid: async id => failIds.has(id) ? { error: new Error('rls') } : { data: { is_paid: true } } }) }))
vi.mock('../../src/composables/useAppPresence', () => ({ useAppPresence: () => ({ notifyOrderChanged: () => {} }) }))
vi.mock('../../src/components/ui/AppButton.vue', async () => { const { h } = await import('vue'); return { default: (_props, { attrs, slots }) => h('button', attrs, slots.default?.()) } })
vi.mock('../../src/components/ui/liquid/GlassInput.vue', async () => { const { h } = await import('vue'); return { default: () => h('span') } })
vi.mock('../../src/components/ui', async () => {
  const { h } = await import('vue')
  return { AppDialog: (_props, { slots }) => h('dialog', slots.default?.()), PaymentQRModal: (await import('../../src/components/ui/PaymentQRModal.vue')).default }
})
import BatchPayDialog from '../../src/components/BatchPayDialog.vue'
import { batchGroups } from '../../src/lib/batch-pay'
const poster = { full_name: 'Cầm', payment_info: 'NH: VCB\nSTK: 000\nCTK: CAM' }
const order = (id, price) => ({ id, user_id: 'me', is_paid: false, item_text: 'Cơm gà', menu: { id: 'm' + id, poster_id: 'p', poster, menu_date: '2026-12-2' + id, payment_mode: 'self', is_closed: false, note: JSON.stringify({ dishes: [{ name: 'Cơm gà', price }] }) } })
const group = orders => batchGroups(orders)[0]
let host
afterEach(() => { host?.unmount(); failIds.clear() })
const amount = () => hostText(hostFind(host.root, node => node.props?.class === 'payment-amount'))
const notice = () => { const node = hostFind(host.root, item => item.props?.class === 'alert' && hostText(item).startsWith('Số tiền vừa đổi')); return node && hostText(node) }

test('một món bị xoá giá khi đang mở trả gộp thì số tiền giảm và có báo', async () => {
  host = mountHost(BatchPayDialog, { group: group([order('1', 45000), order('2', 40000)]) })
  expect(amount()).toBe('85.000 đ')
  host.updateProps({ group: group([order('1', 45000), order('2', null)]) }); await nextTick()
  expect(amount()).toBe('45.000 đ')
  expect(notice()).toContain('85.000 đ → 45.000 đ')
})
test('người dùng tự bỏ chọn một đơn thì không báo; sau đó giá đổi thì báo', async () => {
  host = mountHost(BatchPayDialog, { group: group([order('1', 45000), order('2', 40000)]) })
  hostFind(host.root, node => node.props?.type === 'checkbox').props.onChange(); await nextTick()
  expect(amount()).toBe('40.000 đ')
  expect(notice()).toBeNull()
  host.updateProps({ group: group([order('1', 45000), order('2', 50000)]) }); await nextTick()
  expect(notice()).toContain('40.000 đ → 50.000 đ')
})
test('đánh dấu được một phần thì chỉ còn đơn lỗi, không báo đổi giá', async () => {
  const orders = [order('1', 45000), order('2', 40000)]
  failIds.add('2')
  host = mountHost(BatchPayDialog, { group: group(orders), onChanged: () => host.updateProps({ group: group(orders.filter(entry => !entry.is_paid)) }) })
  hostFind(host.root, node => node.tag === 'button' && hostText(node) === 'Tôi đã chuyển tiền').props.onClick()
  await new Promise(resolve => setTimeout(resolve))
  expect(amount()).toBe('40.000 đ')
  expect(hostText(host.root)).toContain('Đã cập nhật 1/2 đơn')
  expect(notice()).toBeNull()
})
