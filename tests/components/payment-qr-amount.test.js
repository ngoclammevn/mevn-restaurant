import { afterEach, expect, test, vi } from 'vitest'
import { nextTick } from 'vue'
import { mountHost, hostFind, hostText } from '../helpers/vue-host.js'
vi.mock('@clerk/vue', async () => { const { ref } = await import('vue'); return { useUser: () => ({ user: ref({ id: 'me', fullName: 'Me' }) }) } })
const profile = await vi.hoisted(async () => (await import('vue')).ref(null))
vi.mock('../../src/composables/useProfile', () => ({ useProfile: () => ({ currentProfile: profile }) }))
vi.mock('../../src/components/ui/AppButton.vue', async () => { const { h } = await import('vue'); return { default: () => h('button') } })
vi.mock('../../src/components/ui/liquid/GlassInput.vue', async () => { const { h } = await import('vue'); return { default: () => h('input') } })
import PaymentQRModal from '../../src/components/ui/PaymentQRModal.vue'
const menu = price => ({ id: 'm', payment_mode: 'self', is_closed: false, note: JSON.stringify({ dishes: [{ name: 'Cơm gà', price }] }) })
let host
afterEach(() => { host?.unmount(); profile.value = null })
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

const memo = () => new URL(hostFind(host.root, node => node.tag === 'img').props.src).searchParams.get('addInfo')
test.each([
  ['tên tự đặt được dùng trước tên tài khoản', 'Đặng Lâm Ơn', 'Dang Lam On chuyen tien com 26/12'],
  ['chưa có tên trong hồ sơ thì dùng tên tài khoản', null, 'Me chuyen tien com 26/12'],
  ['bỏ emoji, chữ Nhật và ký tự đặc biệt', 'An 🍚 (田中) ・ O\'Neil', 'An O Neil chuyen tien com 26/12'],
  ['chữ kiểu và chữ toàn chiều về chữ thường', 'Ａｎ 𝓑ì𝓷𝓱', 'An Binh chuyen tien com 26/12'],
  ['tên chỉ có ký tự lạ thì dùng tên tài khoản', '田中🍚 2', 'Me chuyen tien com 26/12'],
  ['tên dài giữ phần cuối, không mất ngày', 'Nguyễn Hoàng Thị Phương Thảo Nguyên', 'Phuong Thao Nguyen chuyen tien com 26/12'],
  ['một từ rất dài thì cắt', 'A'.repeat(60), `${'A'.repeat(18)} chuyen tien com 26/12`],
])('nội dung chuyển khoản: %s', (_name, full_name, expected) => {
  profile.value = { id: 'me', full_name }
  host = mountHost(PaymentQRModal, { ...base, order: order('o'), menu: menu(35000) })
  expect(memo()).toBe(expected)
  expect(memo().length).toBeLessThanOrEqual(40)
})
test('nội dung trả gộp: ghi từng ngày khi vừa 40 ký tự, nhiều ngày hơn thì ghi ngày đầu và cuối', async () => {
  const batch = days => { const dates = Array.from({ length: days }, (_, index) => `2026-12-${String(index + 1).padStart(2, '0')}`); return { total: 35000 * days, count: days, from: dates[0], to: dates.at(-1), dates } }
  profile.value = { id: 'me', full_name: 'Nguyễn Văn An' }
  host = mountHost(PaymentQRModal, { ...base, order: order('batch-a'), menu: menu(35000), batch: batch(3) })
  expect(memo()).toBe('Nguyen Van An tra com 0112 0212 0312')
  host.updateProps({ batch: batch(12) }); await nextTick()
  expect(memo()).toBe('Nguyen Van An tra com 0112 den 1212')
  profile.value = { id: 'me', full_name: 'An' }; host.updateProps({ batch: batch(5) }); await nextTick()
  expect(memo()).toBe('An tra com 0112 0212 0312 0412 0512')
})
