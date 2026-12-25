import { beforeEach, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({ rows: [], dropReplies: 0, offline: false, reject: null }))
vi.mock('@clerk/vue', () => ({ useUser: () => ({ user: { value: { id: 'me' } } }) }))
vi.mock('../../src/lib/supabase.js', () => ({ useSupabaseClient: () => ({ from: () => {
  let row, id
  const lost = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } }
  const chain = {
    insert: value => { row = value; return chain }, select: () => chain, retry: () => chain, eq: (_column, value) => { id = value; return chain },
    single: async () => {
      if (state.reject) return { data: null, error: state.reject }
      if (row.id && state.rows.some(saved => saved.id === row.id)) return { data: null, error: { code: '23505' } }
      const saved = { id: `server-${state.rows.length}`, ...row }
      state.rows.push(saved)
      return state.dropReplies-- > 0 ? lost : { data: saved, error: null }
    },
    maybeSingle: async () => state.offline ? lost : { data: state.rows.find(saved => saved.id === id) ?? null, error: null },
  }
  return chain
} }) }))
import { useOrders } from '../../src/composables/useOrders.js'
const order = { menu_id: 'm', item_text: 'Cơm gà', menu_item_ids: ['d1'] }
beforeEach(() => Object.assign(state, { rows: [], dropReplies: 0, offline: false, reject: null }))

it('đơn đã lưu nhưng mất phản hồi: báo thành công, không bắt gửi lại', async () => {
  state.dropReplies = 1
  const result = await useOrders().createOrder(order)
  expect(result.error).toBeNull()
  expect(result.data).toMatchObject({ id: state.rows[0].id, item_text: 'Cơm gà' })
})
it('mất mạng hẳn rồi gửi lại cùng nội dung: vẫn chỉ có một đơn', async () => {
  Object.assign(state, { dropReplies: 1, offline: true })
  const { createOrder } = useOrders()
  expect((await createOrder(order)).error).toBeTruthy()
  state.offline = false
  expect((await createOrder(order)).error).toBeNull()
  expect(state.rows).toHaveLength(1)
})
it('đặt thêm một đơn giống hệt sau khi đã đặt xong: vẫn tạo đơn mới', async () => {
  const { createOrder } = useOrders()
  await createOrder(order); await createOrder(order)
  expect(state.rows).toHaveLength(2)
})
it('máy chủ từ chối thì giữ nguyên lỗi', async () => {
  state.reject = { code: 'P0001', message: 'Đơn đã chốt' }
  expect((await useOrders().createOrder(order)).error).toBe(state.reject)
})
it('menu tải lại đã có đơn đang chờ: bỏ id cũ, đặt thêm đơn y hệt thì tạo đơn mới', async () => {
  Object.assign(state, { dropReplies: 1, offline: true })
  const { createOrder, settlePendingOrder } = useOrders()
  await createOrder(order)
  const saved = { ...state.rows[0], placed_by: 'me' }
  expect(settlePendingOrder([])).toBe(false)
  expect(settlePendingOrder([{ ...saved, placed_by: 'other' }])).toBe(false)
  expect(settlePendingOrder([saved])).toBe(true)
  expect(settlePendingOrder([saved])).toBe(false)
  await createOrder(order)
  expect(state.rows).toHaveLength(2)
})
