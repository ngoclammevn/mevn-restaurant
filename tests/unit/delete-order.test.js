import { describe, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({ rows: [] }))
vi.mock('@clerk/vue', () => ({ useUser: () => ({ user: { value: { id: 'me' } } }) }))
vi.mock('../../src/lib/supabase.js', () => ({ useSupabaseClient: () => ({ from: () => { const chain = { delete: () => chain, eq: () => chain, select: async () => ({ data: state.rows, error: null }) }; return chain } }) }))
import { useOrders } from '../../src/composables/useOrders.js'

describe('deleteOrder', () => {
  it('xóa được đơn chưa chốt', async () => {
    state.rows = [{ id: 'o1' }]
    expect((await useOrders().deleteOrder('o1')).error).toBeNull()
  })
  it('bị từ chối khi RLS không xóa dòng nào (menu đã chốt)', async () => {
    state.rows = []
    expect((await useOrders().deleteOrder('o1')).error).toBeTruthy()
  })
})
