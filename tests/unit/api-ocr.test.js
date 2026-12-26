import { afterEach, beforeEach, expect, test, vi } from 'vitest'
const db=vi.hoisted(()=>({profiles:new Set(),verified:new Set(),down:null}))
vi.mock('@supabase/supabase-js',()=>({createClient:(_url,_key,{accessToken})=>({from:()=>({select(){return this},eq(_key,id){this.id=id;return this},abortSignal(){return this},
  async maybeSingle(){
    if(db.down)return db.down()
    return db.verified.has(await accessToken()) ? {data:db.profiles.has(this.id)?{id:this.id}:null,error:null,status:200} : {data:null,error:{message:'invalid JWT'},status:401}
  }})})}))
import handler from '../../api/ocr.js'
const token=claims=>['e30',Buffer.from(JSON.stringify(claims)).toString('base64url'),'sig'].join('.')
const member=token({sub:'user_a'}),IMAGE='data:image/jpeg;base64,AAAA'
const provider=vi.fn()
async function call(authorization,image=IMAGE){
  const result={status:200}
  await handler({method:'POST',headers:{authorization},body:{image}},{status(code){result.status=code;return this},json(body){result.body=body}})
  return result
}
beforeEach(()=>{
  vi.stubEnv('GEMINI_API_KEY','local-fake');vi.stubGlobal('fetch',provider);vi.spyOn(console,'error').mockImplementation(()=>{})
  provider.mockReset().mockImplementation(async()=>Response.json({candidates:[{content:{parts:[{text:'{"dishes":[{"name":"CƠM GÀ","price":35000}]}'}]}}]}))
  db.down=null;db.profiles=new Set(['user_a','user_b','user_c']);db.verified=new Set([member,token({sub:'user_b'}),token({sub:'user_c'}),token({role:'anon'}),token({sub:'user_x'})])
})
afterEach(()=>vi.unstubAllGlobals())
test('a signed-in member gets dishes',async()=>{
  const result=await call(`Bearer ${member}`)
  expect(result.status).toBe(200);expect(result.body.dishes[0]).toMatchObject({name:'Cơm gà',price:35000})
  expect(provider.mock.calls[0][0]).not.toContain('local-fake');expect(provider.mock.calls[0][1].headers['x-goog-api-key']).toBe('local-fake')
})
test('reading a photo needs a signed-in member',async()=>{
  const other=token({sub:'user_a',v:2})
  for(const authorization of [undefined,'','Bearer ','Bearer undefined',`Basic ${member}`,`Bearer ${token({role:'anon'})}`,`Bearer ${token({sub:'user_x'})}`,`Bearer ${other}`])expect((await call(authorization)).status).toBe(401)
  expect(provider).not.toHaveBeenCalled()
})
test('a signed-out answer suggests reloading the page',async()=>{
  expect((await call('Bearer null')).body.error).toContain('tải lại trang')
})
test('a missing image is a 400 and a provider error has a short message',async()=>{
  for(const image of [123,{},'',null])expect((await call(`Bearer ${member}`,image)).status).toBe(400)
  provider.mockResolvedValue(new Response('provider text 1234',{status:429}))
  const result=await call(`Bearer ${member}`)
  expect(result.status).toBe(502);expect(JSON.stringify(result.body)).not.toContain('1234')
})
test('a database outage has its own message',async()=>{
  for(const down of [()=>({data:null,error:{message:'fetch failed'},status:0}),()=>({data:null,error:{message:'upstream'},status:503}),()=>{throw new Error('boom')}]){
    db.down=down;const result=await call(`Bearer ${member}`)
    expect(result.status).toBe(503);expect(result.body.error).not.toContain('đăng nhập để')
  }
  expect(provider).not.toHaveBeenCalled()
})
test('each member has an hourly allowance',async()=>{
  vi.useFakeTimers({now:new Date('2026-12-26T03:00:00Z')})
  try{
    const [b,c]=['user_b','user_c'].map(sub=>`Bearer ${token({sub})}`)
    expect((await call(b,123)).status).toBe(400)
    for(let count=0;count<10;count++)expect((await call(b)).status).toBe(200)
    expect((await call(b)).status).toBe(429);expect(provider).toHaveBeenCalledTimes(10)
    expect((await call(c)).status).toBe(200)
    vi.advanceTimersByTime(3600001);expect((await call(b)).status).toBe(200)
  }finally{vi.useRealTimers()}
})
test('a provider error gives the allowance back, a timeout or a refused photo does not',async()=>{
  const repeat=async(sub,reply)=>{
    const authorization=`Bearer ${token({sub})}`,statuses=[]
    db.profiles.add(sub);db.verified.add(token({sub}));provider.mockImplementation(reply)
    for(let count=0;count<11;count++)statuses.push((await call(authorization)).status)
    return statuses
  }
  for(const status of [503,500,429])expect(new Set(await repeat(`user_${status}`,async()=>new Response('',{status})))).toEqual(new Set([502]))
  expect((await repeat('user_slow',async()=>{throw new DOMException('aborted','AbortError')})).slice(-2)).toEqual([504,429])
  expect((await repeat('user_refused',async()=>new Response('',{status:400}))).slice(-2)).toEqual([502,429])
  expect((await repeat('user_503',async()=>Response.json({candidates:[{content:{parts:[{text:'{"dishes":[]}'}]}}]}))).slice(-2)).toEqual([200,429])
})
