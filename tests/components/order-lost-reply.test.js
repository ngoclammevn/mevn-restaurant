import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mountHost, hostFind, hostText } from '../helpers/vue-host.js'
const server = vi.hoisted(() => ({ orders: [], dropReply: false, orderLookup: true, menuReload: true, menuChanged: null }))
const lost = { data: null, error: { message: 'TypeError: Failed to fetch' } }
vi.mock('@clerk/vue', async () => { const { ref } = await import('vue'); return { useUser: () => ({ user: ref({ id: 'me', fullName: 'Me' }), isSignedIn: ref(true) }) } })
vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/menu/m', params: { id: 'm' }, query: {} }), useRouter: () => ({ replace: async () => {} }) }))
vi.mock('../../src/lib/supabase', () => ({ useSupabaseClient: () => ({ from: table => {
  let row, id
  const chain = {
    insert: value => { row = value; return chain }, select: () => chain, retry: () => chain, order: async () => ({ data: [{ id: 'binh', full_name: 'Bình' }, { id: 'chi', full_name: 'Chi' }], error: null }), eq: (_column, value) => { id = value; return chain },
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
vi.mock('../../src/composables/useMenus', () => { const getMenu = async () => server.menuReload
  ? { data: { id: 'm', title: 'Quán cơm', poster_id: 'me', menu_date: '2026-12-26', payment_mode: 'self', note: JSON.stringify({ dishes: [{ id: 'd1', name: 'Cơm gà', price: 35000 }, { id: 'd2', name: 'Bún chả', price: 40000 }] }), orders: [...server.orders] }, error: null }
  : lost
  return { useMenus: () => ({ getMenu, listPostedMenus: async () => ({ data: [(await getMenu()).data], count: 1, error: null }) }) } })
vi.mock('../../src/composables/useCatalog', () => ({ useCatalog: () => ({}) }))
vi.mock('../../src/composables/useReviews', () => ({ useReviews: () => ({}) }))
vi.mock('../../src/composables/useMascotEggUnlockPulse', () => ({ useMascotEggUnlockPulse: () => false }))
vi.mock('../../src/composables/useAppPresence', () => ({ useAppPresence: () => ({ viewers: { value: [] }, setMenuDraft() {}, clearMenuDraft() {}, notifyOrderChanged() {}, onOrderChanged: callback => { server.menuChanged = callback; return () => {} } }) }))
const stub = vi.hoisted(() => (name, exposed) => async () => { const { h } = await import('vue'); return { default: { inheritAttrs: false, setup: (_props, { attrs, slots, expose }) => { expose(exposed ?? {}); return () => h(name, attrs, [slots.recipient?.(), slots.pickup?.()]) } } } })
vi.mock('../../src/components/ui/liquid/GlassSelect.vue', stub('glass-select'))
vi.mock('../../src/components/ui/AsciiSkeleton.vue', stub('skeleton'))
vi.mock('../../src/components/ui/AppIcon.vue', stub('app-icon'))
vi.mock('../../src/components/OrderConfirmDialog.vue', stub('confirm-dialog'))
vi.mock('../../src/components/DishFeedbackDialog.vue', stub('feedback-dialog'))
vi.mock('../../src/components/MenuCoordination.vue', stub('coordination'))
vi.mock('../../src/components/MenuCommunity.vue', stub('community'))
vi.mock('../../src/components/PickupPreferenceForm.vue', stub('pickup-form', { validate: () => true, save: async () => true }))
vi.mock('../../src/components/ui/liquid/GlassActionMenu.vue', stub('action-menu'))
vi.mock('../../src/components/ui/liquid/GlassSegmented.vue', stub('segmented'))
vi.mock('../../src/components/ui/liquid/GlassInput.vue', stub('glass-input'))
vi.mock('../../src/components/ui/AppDatePicker.vue', stub('date-picker'))
vi.mock('../../src/components/MenuEditor.vue', stub('menu-editor'))
vi.mock('../../src/components/ManageDishTable.vue', stub('dish-table'))
vi.mock('../../src/components/ManagePayments.vue', stub('payments'))
vi.mock('../../src/components/OutstandingLedger.vue', stub('ledger'))
vi.mock('../../src/components/LunchExportDialog.vue', stub('export-dialog'))
vi.mock('../../src/components/ui', async () => {
  const { h } = await import('vue')
  const plain = tag => (_props, { attrs, slots }) => h(tag, attrs, [slots.default?.(), slots.footer?.()])
  return { AppButton: plain('button'), PageHeader: plain('header'), Spinner: plain('spinner'), EmptyState: plain('empty'), MenuBoard: plain('menu-board'), OrderSummaryPanel: plain('summary-panel'), SignInModal: plain('sign-in'), AppDialog: plain('dialog'), FormErrorSummary: plain('form-errors') }
})
import MenuPage from '../../src/pages/MenuPage.vue'
import ManagePage from '../../src/pages/ManagePage.vue'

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
beforeEach(() => {
  Object.assign(server, { orders: [], dropReply: true, orderLookup: false, menuReload: true })
  const store = new Map()
  vi.stubGlobal('sessionStorage', { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) })
  vi.stubGlobal('document', { getElementById: () => null, activeElement: null })
})
afterEach(() => { host.unmount(); vi.unstubAllGlobals() })

describe('trang menu', () => {
  beforeEach(async () => { host = mountHost(MenuPage); await settle(); await pick('Cơm gà'); await review() })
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
  test('đặt hộ cũng vậy: báo đã đặt, đặt hộ thêm đơn y hệt cho cùng người thì có 2 đơn', async () => {
    const forBinh = async () => { tag('glass-select').props['onUpdate:modelValue']('binh'); await settle() }
    await forBinh(); await confirm()
    expect(message()).toContain('Đã đặt món')
    Object.assign(server, { dropReply: false, orderLookup: true })
    await pick('Cơm gà'); await review(); await forBinh(); await confirm()
    expect(server.orders.map(order => order.user_id)).toEqual(['binh', 'binh'])
  })
})

describe('trang quản lý, đặt hộ', () => {
  const box = () => hostFind(host.root, node => node.tag === 'dialog' && node.props.title === 'Đặt hộ')
  const button = (root, label) => hostFind(root, node => node.tag === 'button' && hostText(node).trim() === label)
  const click = async (root, label) => { button(root, label).props.onClick(); await settle() }
  const field = (name, id) => hostFind(box(), node => node.tag === name && (!id || node.props.id === id)).props
  const alert = () => { const node = hostFind(box(), node => node.props?.role === 'alert'); return node ? hostText(node) : '' }
  const people = () => field('glass-select').options.map(option => option.value)
  const choose = async person => { field('glass-select')['onUpdate:modelValue'](person); field('input')['onUpdate:modelValue'](['d1']); await settle() }
  const send = async () => { await click(box(), 'Xem lại đơn'); await click(box(), 'Đặt hộ') }
  beforeEach(async () => { host = mountHost(ManagePage); await settle(); await click(host.root, 'Đặt hộ'); await choose('binh') })

  test('menu tải lại đã có đơn: đóng form, không đặt lại được cho người đã có đơn', async () => {
    await send()
    expect(box().props.open).toBe(false)
    expect(alert()).toBe('')
    await click(host.root, 'Đặt hộ')
    expect(people()).toEqual(['', 'chi'])
    expect(server.orders).toHaveLength(1)
  })
  test('mất mạng hẳn, sau đó menu tự tải lại: đóng form', async () => {
    server.menuReload = false
    await send()
    expect(alert()).toContain('Chưa đặt được')
    server.menuReload = true
    await menuReloaded()
    expect(box().props.open).toBe(false)
    expect(alert()).toBe('')
  })
  test('đã đổi sang người khác trước khi menu tải lại: báo đơn trước đã lưu, giữ đơn đang nhập', async () => {
    server.menuReload = false
    await send(); await click(box(), 'Quay lại sửa'); await choose('chi')
    server.menuReload = true
    await menuReloaded()
    expect(box().props.open).toBe(true)
    expect(alert()).toContain('Đơn bạn gửi trước đó đã được lưu')
    expect(field('glass-select').modelValue).toBe('chi')
    Object.assign(server, { dropReply: false, orderLookup: true })
    await send()
    expect(server.orders.map(order => order.user_id)).toEqual(['binh', 'chi'])
  })
  test('mất mạng hẳn rồi bấm gửi lại ngay: vẫn chỉ có 1 đơn', async () => {
    server.menuReload = false
    await send()
    Object.assign(server, { dropReply: false, orderLookup: true, menuReload: true })
    await click(box(), 'Đặt hộ')
    expect(server.orders).toHaveLength(1)
    expect(box().props.open).toBe(false)
  })
})
