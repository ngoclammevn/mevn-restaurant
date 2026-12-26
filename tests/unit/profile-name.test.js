import { beforeEach, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({ user: { value: null }, row: null, readError: null }))
vi.mock('@clerk/vue', () => ({ useUser: () => ({ user: state.user }) }))
vi.mock('../../src/lib/supabase.js', () => ({ useSupabaseClient: () => ({
  rpc: async () => ({ error: null }),
  from: () => {
    const read = async () => ({ data: state.readError ? null : state.row, error: state.readError })
    const chain = { select: () => chain, eq: () => chain, single: read, maybeSingle: read,
      upsert: async fields => { state.row = { ...state.row, ...fields }; return { error: null } } }
    return chain
  },
}) }))
import { useProfile } from '../../src/composables/useProfile.js'
beforeEach(() => Object.assign(state, { user: { value: { id: 'me', fullName: 'Tên Google', imageUrl: 'moi.jpg' } }, row: null, readError: null }))

it('lần đầu đăng nhập lấy tên từ tài khoản đăng nhập', async () => {
  expect((await useProfile().ensureProfile()).data.full_name).toBe('Tên Google')
})
it('mở lại app giữ tên đã tự sửa, ảnh đại diện vẫn cập nhật', async () => {
  state.row = { id: 'me', full_name: 'Tên tự đặt', avatar_url: 'cu.jpg' }
  expect((await useProfile().ensureProfile()).data).toMatchObject({ full_name: 'Tên tự đặt', avatar_url: 'moi.jpg' })
})
it('chưa có tên thì lấy từ tài khoản đăng nhập', async () => {
  state.row = { id: 'me', full_name: null }
  expect((await useProfile().ensureProfile()).data.full_name).toBe('Tên Google')
})
it('không đọc được hồ sơ thì không ghi đè', async () => {
  Object.assign(state, { row: { id: 'me', full_name: 'Tên tự đặt' }, readError: { message: 'Failed to fetch' } })
  expect((await useProfile().ensureProfile()).error).toBe(state.readError)
  expect(state.row.full_name).toBe('Tên tự đặt')
})
