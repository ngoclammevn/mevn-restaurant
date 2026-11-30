import { afterEach, expect, test, vi } from 'vitest'
import { mountHost, hostFind, hostText } from '../helpers/vue-host.js'
const toggled = [], deleted = []
vi.mock('@clerk/vue', async () => { const { ref } = await import('vue'); return { useUser: () => ({ user: ref({ id: 'me' }) }) } })
vi.mock('../../src/composables/usePickup', () => ({ usePickup: () => ({ getPickup: async () => ({ data: null }) }) }))
vi.mock('../../src/composables/useSlackNotifications', () => ({ useSlackNotifications: () => ({}) }))
vi.mock('../../src/lib/manage-summary', () => ({ managedOrderAmount: (_menu, order) => order.price ?? null }))
vi.mock('../../src/composables/useOrders', () => ({ useOrders: () => ({ deleteOrder: async id => { deleted.push(id); return { data: { id } } }, togglePaid: async (id, value) => { toggled.push([id, value]); return { data: { is_paid: true } } } }) }))
vi.mock('../../src/components/ui/Avatar.vue', async () => { const { h } = await import('vue'); return { default: () => h('span') } })
vi.mock('../../src/components/ui', async () => {
  const { h } = await import('vue')
  return {
    AppButton: (_props, { slots, attrs }) => h('button', attrs, slots.default?.()),
    PaidStamp: () => h('span'),
    PaymentQRModal: { props: ['order'], emits: ['paid'], setup: (props, { emit }) => () => h('button', { id: 'pay', order: props.order.id, onClick: () => emit('paid') }, 'Tôi đã chuyển tiền') },
  }
})
import MenuCommunity from '../../src/components/MenuCommunity.vue'
const order = (id, user_id, is_paid = false) => ({ id, user_id, is_paid, item_text: 'Cơm gà', user: { full_name: user_id } })
let host, changed = 0
afterEach(() => { host?.unmount(); toggled.length = 0; deleted.length = 0; changed = 0; vi.unstubAllGlobals() })
const mount = (orders, payment_mode = 'split', is_closed = false) => { host = mountHost(MenuCommunity, { menu: { id: 'm', menu_date: '2026-11-13', payment_mode, is_closed, orders }, onChanged: () => changed++ }) }
const buttons = () => { const found = []; hostFind(host.root, node => { if (node.tag === 'button' && hostText(node) === 'Chuyển khoản') found.push(node); return false }); return found }
const flush = () => new Promise(resolve => setTimeout(resolve))

test('chỉ đơn chưa trả của chính mình có nút Chuyển khoản; trả xong đánh dấu đúng đơn', async () => {
  mount([order('a', 'other'), order('b', 'me', true), order('c', 'me')])
  expect(buttons().length).toBe(1)
  buttons()[0].props.onClick(); await flush()
  const pay = hostFind(host.root, node => node.props?.id === 'pay')
  expect(pay.props.order).toBe('c')
  pay.props.onClick(); await flush()
  expect(toggled).toEqual([['c', true]])
  expect(changed).toBe(1)
  expect(hostFind(host.root, node => node.props?.id === 'pay')).toBeFalsy()
})

test('dòng tổng đếm đơn đã trả và cộng tiền còn thiếu, đơn chưa có giá đếm riêng', () => {
  mount([order('a', 'other', true), { ...order('b', 'x'), price: 45000 }, { ...order('c', 'y'), price: 40000 }, order('d', 'z')])
  expect(hostText(host.root)).toContain('Đã trả 1/4 đơn · còn thiếu 85.000đ · 1 đơn chưa có giá')
})

test('bữa được mời thì không có nút Chuyển khoản', () => {
  mount([order('c', 'me')], 'sponsored')
  expect(buttons().length).toBe(0)
  expect(hostText(host.root)).not.toContain('Đã trả')
})

const deleteButtons = () => { const found = []; hostFind(host.root, node => { if (node.tag === 'button' && hostText(node) === 'Xóa đơn') found.push(node); return false }); return found }

test('xóa được đơn chưa chốt của chính mình sau khi xác nhận; hủy xác nhận thì không xóa', async () => {
  mount([order('a', 'other'), order('b', 'me')])
  expect(deleteButtons().length).toBe(1)
  vi.stubGlobal('confirm', () => false)
  deleteButtons()[0].props.onClick(); await flush()
  expect(deleted).toEqual([])
  vi.stubGlobal('confirm', () => true)
  deleteButtons()[0].props.onClick(); await flush()
  expect(deleted).toEqual(['b'])
  expect(changed).toBe(1)
})

test('menu đã chốt thì không có nút Xóa đơn', () => {
  mount([order('b', 'me')], 'split', true)
  expect(deleteButtons().length).toBe(0)
})
