import { afterEach, expect, test, vi } from 'vitest'
import { mountHost, hostText } from '../helpers/vue-host.js'
vi.mock('@clerk/vue', async () => { const { ref } = await import('vue'); return { useUser: () => ({ user: ref({ id: 'me' }) }) } })
vi.mock('../../src/composables/usePickup', () => ({ usePickup: () => ({ listCandidates: async () => ({ data: [] }), getPickup: async () => ({ data: null }) }) }))
vi.mock('../../src/components/PickupPreferenceForm.vue', () => ({ default: { render: () => null } }))
vi.mock('../../src/components/ui/liquid/GlassSwitch.vue', () => ({ default: { render: () => null } }))
vi.mock('../../src/components/ui/liquid/GlassSelect.vue', () => ({ default: { render: () => null } }))
vi.mock('../../src/components/ui', async () => { const { h } = await import('vue'), slot = (_props, { slots }) => h('div', slots.default?.()); return { AppDialog: slot, AppButton: slot } })
import CloseMenuDialog from '../../src/components/CloseMenuDialog.vue'
let host
afterEach(() => host?.unmount())
const orders = [{ id: '1', item_text: 'Cơm gà' }, { id: '2', item_text: 'Cá' }]
const shown = note => { host = mountHost(CloseMenuDialog, { open: true, menu: { id: 'm', menu_date: '2026-12-26', is_closed: false, payment_mode: 'self', note, orders } }); return hostText(host.root) }
const note = price => JSON.stringify({ dishes: [{ name: 'Cơm gà', price: 45000 }, { name: 'Cá', price }] })

test('chốt đơn khi còn đơn chưa có giá thì nhắc điền giá trước', () => { expect(shown(note(null))).toContain('1 đơn chưa có giá') })
test('đủ giá, hoặc menu chữ không có chỗ điền giá, thì không nhắc', () => {
  expect(shown(note(0))).not.toContain('chưa có giá'); host.unmount()
  expect(shown('Cơm gà, cá kho')).not.toContain('chưa có giá')
})
