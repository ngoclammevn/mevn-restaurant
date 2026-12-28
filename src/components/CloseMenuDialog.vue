<script setup>
import GlassSwitch from './ui/liquid/GlassSwitch.vue'
import GlassSelect from './ui/liquid/GlassSelect.vue'
import { ref, computed, watch, onUnmounted } from 'vue'
import { useUser } from '@clerk/vue'
import { usePickup } from '../composables/usePickup'
import { choosePickupCandidate } from '../../shared/pickup.js'
import { orderSettlement } from '../../shared/lunch-finance.js'
import { menuDishes } from '../lib/menu'
import PickupPreferenceForm from './PickupPreferenceForm.vue'
import { AppDialog, AppButton } from './ui'
const props=defineProps({open:Boolean,menu:Object,busy:Boolean,error:String})
const emit=defineEmits(['close','confirm'])
const {user}=useUser(), api=usePickup()
const candidates=ref([]),primary=ref(''),backup=ref(''),loading=ref(false),loadError=ref(''),registerSelf=ref(false),preferences=ref(null)
const completedPickup=ref(null),manualDelivery=ref(false)
const eligible=computed(()=>candidates.value.filter(row=>row.available && row.phone_e164))
const selectedCandidate=computed(()=>eligible.value.find(row=>row.user_id===primary.value) || null)
// Menu chữ không có chỗ điền giá nên không nhắc.
const unpricedCount=computed(()=>menuDishes(props.menu).length ? (props.menu.orders || []).filter(order=>orderSettlement(props.menu,order).vendorAmount==null).length : 0)
let generation=0
async function load(){
  const current=++generation,uid=user.value?.id
  candidates.value=[];primary.value='';backup.value='';loadError.value='';registerSelf.value=false;completedPickup.value=null;manualDelivery.value=false
  if(!props.open || !props.menu || !uid)return
  loading.value=true
  try{
    const [result,previous]=await Promise.all([api.listCandidates(props.menu.id),api.getPickup(props.menu.id)])
    if(current!==generation || user.value?.id!==uid)return
    if(result.error)throw result.error
    candidates.value=result.data || []
    if(previous.data?.status==='received'){completedPickup.value=previous.data;primary.value=previous.data.primary_user_id;backup.value=''}
    if(!completedPickup.value && eligible.value.some(row=>row.user_id===previous.data?.primary_user_id))primary.value=previous.data.primary_user_id
    if(!completedPickup.value && eligible.value.some(row=>row.user_id===previous.data?.backup_user_id))backup.value=previous.data.backup_user_id
  }catch{if(current===generation)loadError.value='Chưa tải được danh sách người lấy cơm. Thử lại.'}
  finally{if(current===generation)loading.value=false}
}
watch([()=>props.open,()=>props.menu?.id],load,{immediate:true})
onUnmounted(()=>generation++)
function draw(){const selected=choosePickupCandidate(eligible.value);primary.value=selected?.user_id || '';if(backup.value===primary.value)backup.value=''}
async function saveSelf(){if(await preferences.value?.save()){await load();if(eligible.value.some(row=>row.user_id===user.value?.id))primary.value=user.value.id}}
watch(primary,value=>{if(value && backup.value===value)backup.value=''})
function confirm(){if((!primary.value && !manualDelivery.value) || (primary.value && primary.value===backup.value))return;emit('confirm',{primaryUserId:manualDelivery.value?null:primary.value,backupUserId:manualDelivery.value?null:backup.value || null,allowUnassigned:manualDelivery.value,expectedRevision:props.menu.current_closure?.revision || 0})}
</script>
<template>
  <AppDialog :open="open" title="Chốt đơn" @close="!busy && emit('close')">
    <div class="stack"><p>Chốt đơn và chọn người sẽ đến lấy cơm nhé.</p>
      <p v-if="unpricedCount" class="alert">Còn {{ unpricedCount }} đơn chưa có giá. Điền giá trước khi chốt, vì chốt rồi thì phải mở lại menu mới sửa được giá.</p>
      <p v-if="loading" role="status" class="meta">Đang xem ai lấy cơm được…</p>
      <p v-if="loadError" class="alert" role="alert">{{ loadError }} <button type="button" @click="load">Thử lại</button></p>
      <template v-if="!loading && !loadError">
        <p v-if="completedPickup" class="meta">{{ completedPickup.primary?.full_name || 'Người lấy cơm' }} đã lấy cơm. Lần chốt này vẫn giữ người lấy cũ.</p><p v-if="!eligible.length && !completedPickup" class="meta">Chưa ai đăng ký lấy cơm. Bạn có thể tự nhận hoặc tự thu xếp.</p>
        <AppButton v-if="eligible.length && !completedPickup" variant="ghost" :disabled="busy" @click="draw">Bốc thăm người lấy</AppButton>
        <div v-if="eligible.length && !completedPickup" class="field"><GlassSelect label="Người lấy cơm" v-model="primary" :disabled="busy" :options="[{value:'',label:'Chọn một người'},...eligible.map(p=>({value:p.user_id,label:p.full_name+' · '+p.received_count+' lần/30 ngày'}))]" /></div><div v-if="selectedCandidate && !completedPickup" class="pickup-picked-preview"><strong>{{ selectedCandidate.full_name }}</strong><span>Số điện thoại: <a :href="'tel:'+selectedCandidate.phone_e164">{{ selectedCandidate.phone_e164 }}</a></span><p class="meta">Thông tin này sẽ hiện ở Quản lý để bạn gửi quán.</p></div>
        <div v-if="eligible.length > 1 && !completedPickup" class="field"><GlassSelect label="Dự phòng · không bắt buộc" v-model="backup" :disabled="busy" :options="[{value:'',label:'Không chọn'},...eligible.filter(p=>p.user_id!==primary).map(p=>({value:p.user_id,label:p.full_name}))]" /></div>
        <AppButton v-if="!completedPickup && !eligible.some(row=>row.user_id===user?.id)" variant="ghost" :disabled="busy" @click="registerSelf=!registerSelf">Mình lấy được</AppButton>
        <PickupPreferenceForm v-if="registerSelf" ref="preferences" :date="menu.menu_date" :disabled="busy"><template #actions><AppButton variant="ghost" @click="saveSelf">Lưu lựa chọn</AppButton></template></PickupPreferenceForm>
        <div v-if="!eligible.length && !completedPickup" class="manual-delivery"><div><strong>Mình tự thu xếp lấy cơm</strong><p class="meta">Chưa cần chọn người lấy. Bấm Chốt đơn để xác nhận.</p></div><GlassSwitch v-model="manualDelivery" :disabled="busy" aria-label="Mình tự thu xếp lấy cơm" /></div>
      </template><p v-if="error" class="alert" role="alert">{{ error }}</p>
    </div>
    <template #footer><AppButton variant="ghost" :disabled="busy" @click="emit('close')">Quay lại</AppButton><AppButton :loading="busy" :disabled="loading || (!primary && !manualDelivery) || (!!primary && primary===backup)" @click="confirm">Chốt đơn</AppButton></template>
  </AppDialog>
</template>

<style scoped>.pickup-picked-preview{display:grid;gap:6px;padding:14px 16px;border:1px solid var(--line);border-radius:16px;background:var(--bg-tint)}.pickup-picked-preview>strong{font-size:16px}.pickup-picked-preview a{font-weight:650;color:var(--primary-ink)}.pickup-picked-preview .meta{margin:0;font-size:14px;line-height:1.5}.manual-delivery{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:16px;border-radius:20px;background:var(--bg-tint)}.manual-delivery>div{min-width:0}.manual-delivery strong{font-size:16px}.manual-delivery .meta{font-size:14px;line-height:1.6;margin:6px 0 0}.manual-delivery :deep(.glass-switch-host){flex:none}</style>
