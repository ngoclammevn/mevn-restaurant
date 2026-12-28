import { beforeEach, expect, test, vi } from 'vitest'
const state=vi.hoisted(()=>({menu:null,html:'',javascript:true,onRequest:null,setContent:null}))
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({from:()=>({select(){return this},eq(){return this},single:async()=>({data:state.menu,error:null})})})}))
vi.mock('@sparticuz/chromium-min',()=>({default:{args:[],executablePath:async()=>'chrome'}}))
vi.mock('puppeteer-core',()=>{
  class TimeoutError extends Error {}
  const page={setViewport:async()=>{},setJavaScriptEnabled:async value=>{state.javascript=value},setRequestInterception:async()=>{},on:(event,listener)=>{if(event==='request')state.onRequest=listener},
    setContent:async(html,options)=>{state.html=html;await state.setContent?.(options,TimeoutError)},screenshot:async()=>'png'}
  return {TimeoutError,default:{launch:async()=>({close:async()=>{},newPage:async()=>page})}}
})
import ogImage from '../../api/og-image.js'
import share from '../../api/share.js'
const BUCKET='https://db.example.test/storage/v1/object/public/menus/'
const menu=patch=>({id:'m1',title:'Cơm trưa',menu_date:'2026-12-26',image_url:null,note:null,poster:{full_name:'An',avatar_url:null},orders:[],...patch})
async function call(handler){
  const result={}
  await handler({query:{id:'m1'},headers:{host:'app.example.test'}},{status(code){result.status=code;return this},setHeader(){},send(body){result.body=body},redirect(code,url){result.redirect=url}})
  return result
}
beforeEach(()=>{vi.stubEnv('VITE_SUPABASE_URL','https://db.example.test');state.html='';state.javascript=true;state.onRequest=null;state.setContent=null})
test('menu text with special characters is shown as typed',async()=>{
  const text='Cơm "gà" <b>& rau</b>'
  state.menu=menu({note:JSON.stringify({dishes:[{name:text,price:1000,category:text}]}),poster:{full_name:text,avatar_url:'https://img.clerk.com/'+text}})
  expect((await call(ogImage)).body).toBe('png')
  expect(state.javascript).toBe(false)
  expect(state.html).not.toMatch(/<b>& rau/i)
  expect(state.html).toContain('&lt;b&gt;&amp; rau&lt;/b&gt;')
})
const dish={name:'Cơm gà',price:35000}
const structured=(dishes,avatar_url=null)=>menu({note:JSON.stringify({dishes}),poster:{full_name:'Nguyễn An',avatar_url}})
test('the Clerk photo is drawn over the initials',async()=>{
  for(const avatar_url of ['https://other.example.test/a.png','http://img.clerk.com/a.png','https://img.clerk.com.example.test/a.png','https://img.clerk.com@example.test/a.png','https://img.clerk.com:8443/a.png','not a url']){
    state.menu=structured([dish],avatar_url);await call(ogImage)
    expect(state.html).not.toContain('a.png');expect(state.html).toContain('>NA</div>')
  }
  state.menu=structured([dish],'https://img.clerk.com/a.png');await call(ogImage)
  expect(state.html).toContain('https://img.clerk.com/a.png');expect(state.html).toContain('>NA</div>')
})
test('the page loads Clerk photos and Google fonts',async()=>{
  state.menu=structured([dish]);await call(ogImage)
  const outcome=url=>{let result;state.onRequest({url:()=>url,continue:()=>{result='continue'},abort:()=>{result='abort'}});return result}
  for(const url of ['https://img.clerk.com/a.png','https://fonts.googleapis.com/css2?family=x','https://fonts.gstatic.com/s/x.woff2'])expect(outcome(url)).toBe('continue')
  for(const url of ['http://example.test/','http://img.clerk.com/a.png','https://example.test/','file:///a.png'])expect(outcome(url)).toBe('abort')
})
test('a photo or font that never answers still produces the image quickly',async()=>{
  let timeout
  state.menu=structured([dish]);state.setContent=async(options,TimeoutError)=>{timeout=options.timeout;throw new TimeoutError('Navigation timeout')}
  expect((await call(ogImage)).body).toBe('png');expect(timeout).toBeLessThanOrEqual(8000)
  state.setContent=async()=>{throw new Error('Target closed')}
  await expect(call(ogImage)).rejects.toThrow('Target closed')
})
test('category names are shown as typed',async()=>{
  for(const category of ['__proto__','constructor','toString']){
    state.menu=structured([{...dish,category}]);expect((await call(ogImage)).body).toBe('png');expect(state.html).toContain(category.toUpperCase())
  }
})
test('incomplete dishes still give an image and a share page',async()=>{
  const odd={toString:1,valueOf:1}
  for(const dishes of [[null],[dish,null],{length:3},'abc',[{name:null}],[{name:odd}],[{...dish,category:odd}],[{...dish,price:odd}]]){
    state.menu=structured(dishes)
    expect((await call(ogImage)).body).toBe('png');expect((await call(share)).status).toBe(200)
  }
  state.menu=structured({length:3});expect((await call(share)).body).not.toContain('có 3 món')
  state.menu={...structured({length:3}),image_url:BUCKET+'a.jpg'};expect((await call(ogImage)).redirect).toBe(BUCKET+'a.jpg')
})
test('a dish without a name is left out and the others stay',async()=>{
  for(const nameless of [{name:'',price:1000},{name:'  '},{price:1000},null]){
    state.menu={...structured([dish,nameless,{name:'Canh chua',price:20000}]),image_url:BUCKET+'a.jpg'}
    expect((await call(ogImage)).body).toBe('png');expect(state.html).toContain('Cơm gà');expect(state.html).toContain('Canh chua')
    expect((await call(share)).body).toContain('có 2 món ngon nè! Cơm gà, Canh chua...')
  }
})
test('a menu without dishes uses its photo',async()=>{
  state.menu=menu({image_url:BUCKET+'a.jpg'});expect((await call(ogImage)).redirect).toBe(BUCKET+'a.jpg')
  for(const image_url of ['https://other.example.test/storage/v1/object/public/menus/a.jpg','https://db.example.test/storage/v1/object/public/other/a.jpg',BUCKET+'../other/a.jpg','a.jpg']){
    state.menu=menu({image_url});const result=await call(ogImage)
    expect(result.redirect).toBeUndefined();expect(result.body).toBe('png')
  }
})
test('a title with special characters is shown as typed on the share page',async()=>{
  state.menu=menu({title:"Cơm $' $& <b>"})
  const {body}=await call(share)
  expect(body).toContain('Cơm $&#39; $&amp; &lt;b&gt;');expect(body.match(/<\/head>/g)).toHaveLength(1)
})
