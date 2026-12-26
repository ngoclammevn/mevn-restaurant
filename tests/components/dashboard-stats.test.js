import { afterEach, expect, test, vi } from 'vitest'
import { nextTick } from 'vue'
import { mountHost, hostFind, hostText } from '../helpers/vue-host.js'
const calls=vi.hoisted(()=>[])
vi.mock('@clerk/vue',async()=>{const {ref}=await import('vue');return {useUser:()=>({user:ref({id:'user_a'}),isSignedIn:ref(true)})}})
vi.mock('../../src/composables/useDashboard',()=>({useDashboard:()=>({unpaidByPersonForMyMenus:async()=>({data:[]}),fetchStatistics:()=>new Promise(resolve=>calls.push(resolve))})}))
vi.mock('../../src/components/ui/AppDatePicker.vue',()=>({default:{render:()=>null}}))
vi.mock('../../src/components/ui',async()=>{const {h}=await import('vue'),slot={setup:(_props,{slots})=>()=>h('div',slots.default?.())};return {PageHeader:slot,AppCard:slot,AppButton:slot,Avatar:slot,Spinner:slot,EmptyState:slot,SignInModal:slot}})
import DashboardPage from '../../src/pages/DashboardPage.vue'
let host
afterEach(()=>{host?.unmount();calls.length=0})
const stats=(summary,byMenu=[])=>({data:{summary:{totalMenus:1,totalOrders:0,paidOrders:0,unpaidOrders:0,vendorAmount:0,...summary},byMember:[],topDishes:[],byMenu}})
const button=label=>hostFind(host.root,node=>node.tag==='button' && hostText(node).includes(label))
const openStats=async()=>{button('Thống kê').props.onClick();await nextTick()}
const settle=async()=>{for(let step=0;step<4;step++)await nextTick()}
test('an older statistics response never replaces the newer filter',async()=>{
  host=mountHost(DashboardPage);await openStats();button('Cả nhóm').props.onClick();await nextTick()
  expect(calls).toHaveLength(2)
  calls[1](stats({vendorAmount:222000}));await settle()
  calls[0](stats({vendorAmount:111000}));await settle()
  expect(hostText(host.root)).toContain('222.000đ');expect(hostText(host.root)).not.toContain('111.000đ')
})
test('a sponsored menu is labelled instead of showing nobody paid',async()=>{
  host=mountHost(DashboardPage);await openStats()
  calls[0](stats({totalOrders:3,paidOrders:1,unpaidOrders:1,unknownPriceCount:2},[{id:'m1',title:'Mời',menu_date:'2026-11-01',totalOrders:1,paidOrders:0,unpaidOrders:0,vendorAmount:35000}]));await settle()
  const text=hostText(host.root)
  expect(text).toContain('Được mời');expect(text).toContain('1/2 đơn');expect(text).toContain('chưa tính 2 suất chưa có giá')
})
test('both collection figures say when unpaid orders still have no price',async()=>{
  host=mountHost(DashboardPage);await openStats()
  calls[0](stats({totalOrders:3,paidOrders:1,unpaidOrders:2,paidAmount:35000,totalAmount:35000,amountCollectedRate:100,unpaidUnpricedCount:2}));await settle()
  const text=hostText(host.root).replace(/\s+/g,' ')
  expect(text).toMatch(/\(100%\) · chưa tính 2 đơn chưa có giá/)
  expect(text).toMatch(/Còn 2 đơn chưa chuyển khoản · chưa tính 2 đơn chưa có giá/)
})
