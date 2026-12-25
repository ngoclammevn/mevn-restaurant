import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mountHost, hostFind, hostText } from '../helpers/vue-host.js'
const server = vi.hoisted(() => ({ orders: [], dropReply: false, orderLookup: true, menuReload: true, menuChanged: null }))
const lost = { data: null, error: { message: 'TypeError: Failed to fetch' } }
vi.mock('@clerk/vue', async () => { const { ref } = await import('vue'); return { useUser: () => ({ user: ref({ id: 'me', fullName: 'Me' }) }) } })
vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/menu/m', params: { id: 'm' }, query: {} }), useRouter: () => ({ replace: async () => {} }) }))
vi.mock('../../src/lib/supabase', () => ({ useSupabaseClient: () => ({ from: table => {
  let row, id
  const chain = {
    insert: value => { row = value; return chain }, select: () => chain, retry: () => chain, order: async () => ({ data: [], error: null }), eq: (_column, value) => { id = value; return chain },
    single: async () => {
      if (server.orders.some(order => order.id === row.id)) return { data: null, error: { code: '23505' } }
      const saved = { ...row, placed_by: 'me', order_items: [] }
      server.orders.push(saved)
      return server.dropReply ? lost : { data: saved, error: null }
    },
    maybeSingle: async () => server.orderLookup ? { data: server.orders.find(order => order.id === id) ?? null, error: null } : lost,
  }
  return chain
} }) }))
vi.mock('../../src/composables/useMenus', () => ({ useMenus: () => ({ getMenu: async () => server.menuReload
  ? { data: { id: 'm', poster_id: 'an', menu_date: '2026-12-26', payment_mode: 'self', note: JSON.stringify({ dishes: [{ id: 'd1', name: 'Cơm gà', price: 35000 }, { id: 'd2', name: 'Bún chả', price: 40000 }] }), orders: [...server.orders] }, error: null }
  : lost }) }))
vi.mock('../../src/composables/useCatalog', () => ({ useCatalog: () => ({}) }))
vi.mock('../../src/composables/useReviews', () => ({ useReviews: () => ({}) }))
vi.mock('../../src/composables/useMascotEggUnlockPulse', () => ({ useMascotEggUnlockPulse: () => false }))
vi.mock('../../src/composables/useAppPresence', () => ({ useAppPresence: () => ({ viewers: { value: [] }, setMenuDraft() {}, clearMenuDraft() {}, notifyOrderChanged() {}, onOrderChanged: callback => { server.menuChanged = callback; return () => {} } }) }))
const stub = vi.hoisted(() => (name, exposed) => async () => { const { h } = await import('vue'); return { default: { inheritAttrs: false, setup: (_props, { attrs, slots, expose }) => { expose(exposed ?? {}); return () => h(name, attrs, slots.pickup?.()) } } } })
vi.mock('../../src/components/ui/liquid/GlassSelect.vue', stub('glass-select'))
vi.mock('../../src/components/ui/AsciiSkeleton.vue', stub('skeleton'))
vi.mock('../../src/components/ui/AppIcon.vue', stub('app-icon'))
vi.mock('../../src/components/OrderConfirmDialog.vue', stub('confirm-dialog'))
vi.mock('../../src/components/DishFeedbackDialog.vue', stub('feedback-dialog'))
vi.mock('../../src/components/MenuCoordination.vue', stub('coordination'))
vi.mock('../../src/components/MenuCommunity.vue', stub('community'))
vi.mock('../../src/components/PickupPreferenceForm.vue', stub('pickup-form', { validate: () => true, save: async () => true }))
vi.mock('../../src/components/ui', async () => {
  const { h } = await import('vue')
  const plain = tag => (_props, { attrs, slots }) => h(tag, attrs, slots.default?.())
  return { AppButton: plain('button'), PageHeader: plain('header'), Spinner: plain('spinner'), EmptyState: plain('empty'), MenuBoard: plain('menu-board'), OrderSummaryPanel: plain('summary-panel'), SignInModal: plain('sign-in'), AppDialog: plain('dialog') }
})
import MenuPage from '../../src/pages/MenuPage.vue'

let host
const tag = name => hostFind(host.root, node => node.tag === name)
const byClass = name => hostFind(host.root, node => String(node.props?.class ?? '').split(' ').includes(name))
const settle = async (ms = 0) => { for (let i = 0; i < 6; i++) await new Promise(resolve => setTimeout(resolve, ms)) }
const pick = async name => { const board = tag('menu-board').props; board.onToggleDish(JSON.parse(board.note).dishes.find(dish => dish.name === name)); await settle() }
const review = async () => { tag('form').props.onSubmit({ preventDefault() {} }); await settle() }
const confirm = async () => { tag('confirm-dialog').props.onConfirm(); await settle() }
const addMore = async () => { byClass('menu-add-order').props.onClick(); await settle() }
const menuReloaded = async () => { server.menuChanged('m'); await settle(60) }
const message = () => { const node = byClass('success-message'); return node ? hostText(node) : '' }
const dialog = () => tag('confirm-dialog').props
beforeEach(async () => {
  Object.assign(server, { orders: [], dropReply: true, orderLookup: false, menuReload: true })
  const store = new Map()
  vi.stubGlobal('sessionStorage', { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) })
  vi.stubGlobal('document', { getElementById: () => null, activeElement: null })
  host = mountHost(MenuPage); await settle()
  await pick('Cơm gà'); await review()
})
afterEach(() => { host.unmount(); vi.unstubAllGlobals() })
async function orderSameAgain() {
  Object.assign(server, { dropReply: false, orderLookup: true, menuReload: true })
  await addMore(); await pick('Cơm gà'); await review(); await confirm()
}

test('menu tải lại đã có đơn: báo đã đặt, đặt thêm đơn y hệt thì có 2 đơn', async () => {
  await confirm()
  expect(message()).toContain('Đã đặt món')
  expect(dialog().open).toBe(false)
  await orderSameAgain()
  expect(server.orders).toHaveLength(2)
})
test('mất mạng hẳn, sau đó menu tự tải lại: báo đã đặt, đặt thêm đơn y hệt thì có 2 đơn', async () => {
  server.menuReload = false
  await confirm()
  expect(dialog().error).toContain('Chưa lưu được đơn')
  server.menuReload = true
  await menuReloaded()
  expect(message()).toContain('Đã đặt món')
  expect(dialog()).toMatchObject({ open: false, error: '' })
  await orderSameAgain()
  expect(server.orders).toHaveLength(2)
})
test('đã đổi món trước khi menu tải lại: báo đơn trước đã lưu, giữ món đang chọn', async () => {
  server.menuReload = false
  await confirm(); await pick('Cơm gà'); await pick('Bún chả')
  server.menuReload = true
  await menuReloaded()
  expect(message()).toContain('Đơn bạn gửi trước đó đã được lưu')
  expect(dialog().dishes.map(dish => dish.name)).toEqual(['Bún chả'])
})
test('mất mạng hẳn rồi bấm gửi lại ngay: vẫn chỉ có 1 đơn', async () => {
  server.menuReload = false
  await confirm()
  Object.assign(server, { dropReply: false, orderLookup: true, menuReload: true })
  await confirm()
  expect(server.orders).toHaveLength(1)
  expect(message()).toContain('Đã đặt món')
})
