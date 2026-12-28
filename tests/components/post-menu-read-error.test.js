import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mountHost, hostFind, hostText } from '../helpers/vue-host.js'
vi.mock('@clerk/vue', async () => { const { ref } = await import('vue'); return { useUser: () => ({ user: ref({ id: 'me', fullName: 'Me' }) }), useSession: () => ({ session: ref({ getToken: async () => 't' }) }) } })
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }))
vi.mock('../../src/lib/supabase', () => ({ useSupabaseClient: () => ({}) }))
vi.mock('../../src/lib/gemini', async importOriginal => ({ ...await importOriginal(), compressImage: async () => 'data:' }))
vi.mock('../../src/composables/useMenus', () => ({ useMenus: () => ({}) }))
vi.mock('../../src/composables/useCatalog', () => ({ useCatalog: () => ({}) }))
vi.mock('../../src/composables/useSlackNotifications', () => ({ useSlackNotifications: () => ({ states: { value: {} } }) }))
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
  return { AppButton: plain('button'), PageHeader: plain('header'), FileUpload: plain('file-upload'), SignInModal: plain('sign-in'), FormErrorSummary: plain('error-summary') }
})
import PostMenuPage from '../../src/pages/PostMenuPage.vue'

let host
const find = predicate => hostFind(host.root, predicate)
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve)) }
async function readError(reply) {
  vi.stubGlobal('fetch', reply)
  host = mountHost(PostMenuPage); await settle()
  find(node => node.tag === 'file-upload').props['onUpdate:modelValue']({ name: 'menu.jpg' }); await settle()
  find(node => String(node.props?.class).includes('read-image')).props.onClick(); await settle()
  const text = hostText(find(node => node.props?.class === 'alert')); host.unmount()
  return text
}
beforeEach(() => {
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem() {}, removeItem() {} })
  vi.stubGlobal('document', { getElementById: () => null, activeElement: null })
  vi.stubGlobal('FileReader', class { readAsDataURL() {} })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test'); vi.spyOn(URL, 'revokeObjectURL').mockReturnValue()
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

test('đọc ảnh lỗi thì hiện câu báo của server', async () => {
  for (const [status, error] of [[401, 'Nếu đã đăng nhập thì tải lại trang.'], [429, 'Bạn đã hết lượt, thử lại sau.'], [502, 'Dịch vụ đọc ảnh đang lỗi.']]) {
    const text = await readError(async () => Response.json({ error }, { status }))
    expect(text).toContain(error); expect(text).toContain('bỏ chọn đọc ảnh để đăng ảnh')
  }
})
test('không có câu báo từ server thì hiện câu chung', async () => {
  const replies = [
    async () => { throw new TypeError('Failed to fetch') },
    async () => new Response('Request Entity Too Large', { status: 413, statusText: 'Payload Too Large' }),
    async () => Response.json({ error: { code: '500', message: 'A server error has occurred' } }, { status: 500 }),
    async () => Response.json({ dishes: [] }),
  ]
  for (const reply of replies) expect(await readError(reply)).toBe('Chưa đọc được ảnh. Thử lại hoặc bỏ chọn đọc ảnh để đăng ảnh và nội dung chữ.')
})
