import { afterEach, expect, test, vi } from 'vitest'
import { nextTick } from 'vue'
import { mountHost, hostFind, hostText } from '../helpers/vue-host.js'
vi.mock('@clerk/vue', async () => { const { ref } = await import('vue'); return { useUser: () => ({ user: ref({ id: 'me', fullName: 'Me' }) }) } })
vi.mock('../../src/components/ui/AppButton.vue', async () => { const { h } = await import('vue'); return { default: () => h('button') } })
vi.mock('../../src/components/ui/liquid/GlassInput.vue', async () => { const { h } = await import('vue'); return { default: () => h('input') } })
import PaymentQRModal from '../../src/components/ui/PaymentQRModal.vue'
const menu = price => ({ id: 'm', payment_mode: 'self', is_closed: false, note: JSON.stringify({ dishes: [{ name: 'Cơm gà', price }] }) })
let host
afterEach(() => host?.unmount())
const base = { inline: true, poster: { full_name: 'An', payment_info: 'NH: VCB\nSTK: 000\nCTK: AN' }, menuDate: '2026-12-26' }
const order = id => ({ id, user_id: 'me', item_text: 'Cơm gà', is_paid: false })
const shown = () => [hostText(hostFind(host.root, node => node.props?.class === 'payment-amount')), new URL(hostFind(host.root, node => node.tag === 'img').props.src).searchParams.get('amount')]
const notice = () => { const node = hostFind(host.root, item => item.props?.class === 'alert'); return node && hostText(node) }

test('người đăng đổi giá khi QR đang mở thì số tiền, mã QR đổi theo và có báo', async () => {
  host = mountHost(PaymentQRModal, { ...base, order: order('o'), menu: menu(35000) })
  expect(shown()).toEqual(['35.000 đ', '35000'])
  expect(notice()).toBeNull()
  host.updateProps({ menu: menu(45000) }); await nextTick()
  expect(shown()).toEqual(['45.000 đ', '45000'])
  expect(notice()).toContain('35.000 đ → 45.000 đ')
})
test('tải lại menu mà giá không đổi thì không báo', async () => {
  host = mountHost(PaymentQRModal, { ...base, order: order('o'), menu: menu(35000) })
  host.updateProps({ menu: menu(35000) }); await nextTick()
  expect(notice()).toBeNull()
})
test('chuyển sang đơn khác thì hiện số của đơn đó, không báo đổi giá', async () => {
  host = mountHost(PaymentQRModal, { ...base, order: order('o'), menu: menu(35000) })
  host.updateProps({ order: order('p'), menu: menu(50000) }); await nextTick()
  expect(shown()).toEqual(['50.000 đ', '50000'])
  expect(notice()).toBeNull()
})
test('trả gộp: bỏ chọn một đơn thì không báo, giá của đơn đang chọn đổi thì báo', async () => {
  const batch = (total, count) => ({ total, count, from: '2026-12-25', to: '2026-12-26', dates: ['2026-12-25', '2026-12-26'] })
  host = mountHost(PaymentQRModal, { ...base, order: order('batch-a'), menu: menu(35000), batch: batch(80000, 2) })
  host.updateProps({ batch: batch(45000, 1) }); await nextTick()
  expect(shown()).toEqual(['45.000 đ', '45000'])
  expect(notice()).toBeNull()
  host.updateProps({ batch: batch(50000, 1) }); await nextTick()
  expect(notice()).toContain('45.000 đ → 50.000 đ')
})
