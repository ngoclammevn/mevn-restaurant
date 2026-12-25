import { PROFILE_AVATAR_FIELDS } from '../lib/avatar'
import { MENU_CLOSURE_SELECT } from '../lib/menu-select'
import { useUser } from '@clerk/vue'
import { useSupabaseClient } from '../lib/supabase'
import { normalizeMenu } from '../lib/menu'

const ORDER_SELECT = '*,order_items:order_items!order_items_order_id_menu_id_fkey(*,review:dish_reviews!dish_reviews_order_item_id_fkey(*))'
const HISTORY_SELECT = ORDER_SELECT+',user:profiles!orders_user_id_fkey('+PROFILE_AVATAR_FIELDS+'),menu:menus!orders_menu_id_fkey!inner(*,restaurant:restaurants!menus_restaurant_id_fkey(id,name,branch),poster:profiles!menus_poster_id_fkey('+PROFILE_AVATAR_FIELDS+',payment_info),menu_items:menu_items!menu_items_menu_id_fkey(*,dish:restaurant_dishes!menu_items_restaurant_dish_id_fkey(id,restaurant_id,name,variant)),'+MENU_CLOSURE_SELECT+')'
const signedOut = () => ({ data: null, error: new Error('Vui lòng đăng nhập.') })

function orderResult(result) {
  if (result.error) return result
  const normalize = order => order && {
    ...order,
    ...(order.menu ? { menu: normalizeMenu(order.menu) } : {}),
    order_items: [...(order.order_items ?? [])].sort((a, b) => a.position - b.position),
  }
  return { ...result, data: Array.isArray(result.data) ? result.data.map(normalize) : normalize(result.data) }
}

export function useOrders() {
  const { user } = useUser()
  const sb = useSupabaseClient()

  let pendingOrder = null

  // user_id optional: pass another person's id to order on their behalf.
  // RLS orders_insert is relaxed to allow this (trusted group <25).
  // Gửi lại cùng nội dung dùng lại id cũ, nên mất phản hồi mạng không tạo ra hai đơn.
  async function createOrder({ menu_id, item_text, note = null, user_id = null, menu_item_ids }) {
    if (!user.value?.id) return signedOut()
    const uid = user_id ?? user.value.id
    const row = { menu_id, user_id: uid, item_text, note, ...(menu_item_ids !== undefined ? { menu_item_ids } : {}) }
    const key = JSON.stringify([user.value.id, row])
    if (pendingOrder?.key !== key) pendingOrder = { key, id: crypto.randomUUID() }
    const { id } = pendingOrder
    let result = await sb.from('orders').insert({ id, ...row }).select(ORDER_SELECT).single()
    if (result.error) {
      const saved = await sb.from('orders').select(ORDER_SELECT).eq('id', id).retry(false).maybeSingle()
      if (saved.data) result = saved
    }
    if (!result.error) pendingOrder = null
    return orderResult(result)
  }

  // Menu tải lại đã có đơn đang chờ thì đơn đó xong; bỏ id để lần đặt sau là đơn mới.
  function settlePendingOrder(orders) {
    if (!pendingOrder || !orders?.some(order => order.id === pendingOrder.id && order.placed_by === user.value?.id)) return false
    pendingOrder = null
    return true
  }

  async function listProfiles() {
    if (!user.value?.id) return signedOut()
    return sb.from('profiles').select(PROFILE_AVATAR_FIELDS).order('full_name')
  }

  // Only the order owner can update is_paid (enforced by RLS orders_update).
  async function togglePaid(orderId, isPaid) {
    const uid = user.value?.id
    if (!uid) return signedOut()
    const result = await sb.from('orders')
      .update({ is_paid: isPaid, paid_at: isPaid ? new Date().toISOString() : null })
      .eq('id', orderId).eq('user_id', uid)
      .select(ORDER_SELECT)
      .single()
    if (user.value?.id !== uid) return signedOut()
    return orderResult(result)
  }

  async function updateOrder({ id, item_text, note = null, menu_item_ids }) {
    const uid = user.value?.id
    if (!uid) return signedOut()
    return orderResult(await sb.from('orders')
      .update({ item_text, note, ...(menu_item_ids !== undefined ? { menu_item_ids } : {}) })
      .eq('id', id).eq('user_id', uid)
      .select(ORDER_SELECT)
      .single())
  }

  // RLS orders_delete chỉ cho chủ đơn xóa khi menu chưa chốt; ngược lại 0 dòng bị xóa → báo lỗi.
  async function deleteOrder(orderId) {
    const uid = user.value?.id
    if (!uid) return signedOut()
    const { data, error } = await sb.from('orders').delete().eq('id', orderId).eq('user_id', uid).select('id')
    if (user.value?.id !== uid) return signedOut()
    if (error) return { data: null, error: new Error('Chưa xóa được đơn. Thử lại.') }
    return data?.length ? { data: data[0], error: null } : { data: null, error: new Error('Đơn đã chốt hoặc không còn tồn tại, không thể xóa.') }
  }

  async function listMyOrders({ from, to, unpaidOnly = false, offset, limit } = {}) {
    const uid = user.value?.id
    if (!uid) return signedOut()
    if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) || (from && to && from > to)) {
      return { data: null, error: new Error('Khoảng ngày không hợp lệ.') }
    }
    const paginated = offset !== undefined || limit !== undefined
    const start = offset ?? 0, pageSize = limit ?? 100
    if (paginated && (!Number.isInteger(start) || start < 0 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000)) {
      return { data: null, error: new Error('Khoảng tải đơn không hợp lệ.') }
    }
    let query = sb.from('orders')
      .select(HISTORY_SELECT, paginated ? { count: 'exact' } : undefined)
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
    if (from) query = query.gte('menu.menu_date', from)
    if (to) query = query.lte('menu.menu_date', to)
    if (unpaidOnly) query = query.eq('is_paid', false).eq('menu.payment_mode','self')
    if (paginated) query = query.range(start, start + pageSize - 1)
    const result = await query
    if (user.value?.id !== uid) return signedOut()
    return orderResult(result)
  }

  async function listMyUnpaidOrders(range = {}) {
    return listMyOrders({ ...range, unpaidOnly: true })
  }

  return { createOrder, settlePendingOrder, updateOrder, deleteOrder, togglePaid, listMyOrders, listMyUnpaidOrders, listProfiles }
}
