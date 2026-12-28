import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mountHost, hostFind, hostText } from '../helpers/vue-host.js'
const state = vi.hoisted(() => ({ parsed: [], created: [], query: {}, old: null }))
vi.mock('@clerk/vue', async () => { const { ref } = await import('vue'); return { useUser: () => ({ user: ref({ id: 'me', fullName: 'Me' }) }), useSession: () => ({ session: ref({ getToken: async () => 't' }) }) } })
vi.mock('vue-router', () => ({ useRoute: () => ({ query: state.query }) }))
vi.mock('../../src/lib/supabase', () => ({ useSupabaseClient: () => ({}) }))
vi.mock('../../src/lib/gemini', () => ({ compressImage: async () => 'data:', extractStructuredMenu: async () => state.parsed }))
vi.mock('../../src/composables/useMenus', () => ({ useMenus: () => ({ createMenu: async menu => { state.created.push(menu); return { data: null, error: new Error('dừng ở form') } }, getMenu: async () => ({ data: state.old }) }) }))
vi.mock('../../src/composables/useCatalog', () => ({ useCatalog: () => ({ listDishes: async () => ({ data: [] }) }) }))
vi.mock('../../src/composables/useSlackNotifications', () => ({ useSlackNotifications: () => ({ states: { value: {} }, publishMenu: async () => {} }) }))
const stub = vi.hoisted(() => name => async () => { const { h } = await import('vue'); return { default: (_props, { attrs }) => h(name, attrs) } })
vi.mock('../../src/components/ui/AppDatePicker.vue', stub('date-picker'))
vi.mock('../../src/components/ui/liquid/GlassSelect.vue', stub('glass-select'))
vi.mock('../../src/components/ui/liquid/GlassSwitch.vue', stub('glass-switch'))
vi.mock('../../src/components/ui/liquid/GlassInput.vue', stub('glass-input'))
vi.mock('../../src/components/ui/liquid/GlassSegmented.vue', stub('glass-segmented'))
vi.mock('../../src/components/RestaurantPicker.vue', stub('restaurant-picker'))
vi.mock('../../src/components/PostMenuPreviewDialog.vue', stub('preview-dialog'))
vi.mock('../../src/components/SponsorshipField.vue', stub('sponsorship-field'))
vi.mock('../../src/components/MenuReminderField.vue', stub('reminder-field'))
vi.mock('../../src/components/SlackDeliveryStatus.vue', stub('slack-status'))
vi.mock('../../src/components/ui', async () => {
  const { h } = await import('vue')
  const plain = tag => (_props, { attrs, slots }) => h(tag, attrs, slots.default?.())
  return { AppButton: plain('button'), PageHeader: plain('header'), FileUpload: plain('file-upload'), SignInModal: plain('sign-in'),
    FormErrorSummary: { props: ['errors'], setup: (props, { expose }) => { expose({ focus() {} }); return () => h('error-summary', props.errors.map(entry => `${entry.fieldId}: ${entry.message}`).join('\n')) } } }
})
import PostMenuPage from '../../src/pages/PostMenuPage.vue'

let host
const find = predicate => hostFind(host.root, predicate)
const tag = name => find(node => node.tag === name)
const price = index => find(node => node.props?.id === `post-dish-price-${index}`)
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve)) }
const submit = async () => { tag('form').props.onSubmit({ preventDefault() {} }); await settle() }
async function readImage(parsed) {
  state.parsed = parsed
  host = mountHost(PostMenuPage); await settle()
  tag('file-upload').props['onUpdate:modelValue']({ name: 'menu.jpg' }); await settle()
  find(node => String(node.props?.class).includes('read-image')).props.onClick(); await settle()
}
beforeEach(() => {
  state.created.length = 0; state.query = {}
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem() {}, removeItem() {} })
  vi.stubGlobal('document', { getElementById: () => null, activeElement: null })
  vi.stubGlobal('FileReader', class { readAsDataURL() {} })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test'); vi.spyOn(URL, 'revokeObjectURL').mockReturnValue()
})
afterEach(() => { host?.unmount(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const publish = async () => {
  await submit()
  expect(tag('preview-dialog').props.open).toBe(true)
  tag('preview-dialog').props.onPublish(); await settle()
  return JSON.parse(state.created[0].note).dishes
}
const warned = () => [0, 1, 2].filter(index => find(node => node.props?.id === `post-dish-price-warning-${index}`))
const parsed = [{ name: 'Cơm gà', price: 45000 }, { name: 'Canh', price: 0 }, { name: 'Cá theo thời giá', price: null }]

test('món ảnh không rõ giá: cảnh báo cạnh món, vẫn đăng được và lưu giá trống', async () => {
  await readImage(parsed)
  expect(price(1).props['model-value']).toBe('')
  expect(warned()).toEqual([1, 2])
  expect(await publish()).toEqual([
    { name: 'Cơm gà', price: 45000, available: true }, { name: 'Canh', price: null, available: true }, { name: 'Cá theo thời giá', price: null, available: true },
  ])
})
test('bữa được mời cũng đăng được khi món chưa rõ giá', async () => {
  await readImage(parsed)
  tag('sponsorship-field').props['onUpdate:modelValue']('sponsored'); await settle()
  expect((await publish()).map(dish => dish.price)).toEqual([45000, null, null])
  expect(state.created[0].payment_mode).toBe('sponsored')
})
test('nhập giá thì hết cảnh báo, 0đ nhập tay được giữ', async () => {
  await readImage(parsed)
  price(1).props['onUpdate:modelValue']('0'); price(2).props['onUpdate:modelValue']('30000'); await settle()
  expect(warned()).toEqual([])
  expect((await publish()).map(dish => dish.price)).toEqual([45000, 0, 30000])
})
test('món tự thêm bằng tay vẫn được để trống giá', async () => {
  await readImage([{ name: 'Cơm gà', price: 45000 }])
  find(node => node.props?.id === 'post-add-row').props.onClick(); await settle()
  find(node => node.props?.id === 'post-dish-name-1').props['onUpdate:modelValue']('Trà đá'); await settle()
  expect(warned()).toEqual([])
  expect((await publish()).at(-1)).toEqual({ name: 'Trà đá', price: null, available: true })
})
test('dùng lại menu cũ có món 0đ: để trống và cảnh báo, vẫn đăng được; nhập lại 0 cho món miễn phí', async () => {
  state.query = { reuse: 'old' }
  state.old = { id: 'old', restaurant_id: null, note: JSON.stringify({ notes: '', dishes: [{ name: 'Cơm gà', price: 45000 }, { name: 'Canh', price: 0 }, { name: 'Cá', price: null }] }) }
  host = mountHost(PostMenuPage); await settle()
  expect([0, 1, 2].map(index => price(index).props['model-value'])).toEqual(['45.000', '', ''])
  expect(warned()).toEqual([1])
  expect((await publish()).map(dish => dish.price)).toEqual([45000, null, null])
  price(1).props['onUpdate:modelValue']('0'); await settle()
  expect(warned()).toEqual([])
  tag('preview-dialog').props.onPublish(); await settle()
  expect(JSON.parse(state.created[1].note).dishes).toEqual([
    { name: 'Cơm gà', price: 45000, available: true }, { name: 'Canh', price: 0, available: true }, { name: 'Cá', price: null, available: true },
  ])
})
