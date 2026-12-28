import { admin } from './client.js'

// Insert profiles for test users via service role (bypasses RLS)
export async function seedProfiles(users) {
  await admin.from('profiles').upsert(users, { onConflict: 'id' })
}

// Clean up the user_test_* rows between tests
export async function cleanAll() {
  await admin.from('orders').delete().like('user_id', 'user_test_%')
  await admin.from('menus').delete().like('poster_id', 'user_test_%')
  await admin.from('profiles').delete().like('id', 'user_test_%')
}
