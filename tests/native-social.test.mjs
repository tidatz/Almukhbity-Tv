import {test} from 'node:test';import assert from 'node:assert/strict';import worker from '../src/worker.mjs';import {createEnv} from './adapter.mjs';
const origin='https://almukhbity.test';
test('Native sessions, origin isolation, mutual messaging, message reporting and creator analytics',async()=>{
 const env=createEnv();
 async function call(path,method='GET',b,token='',extra={}){const headers={'X-Almukhbity-Client':'native',...(token?{Authorization:'Bearer '+token}:{}),...extra};if(b!==undefined)headers['Content-Type']='application/json';const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body:b===undefined?undefined:JSON.stringify(b)}),env);return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')}}
 const reg=async(n)=>(await call('/auth/register','POST',{email:n+'@example.test',name:n,username:n,password:'secret12345'})).data;
 const a=await reg('first'),b=await reg('second'),c=await reg('third'),admin=await reg('owner');assert.match(a.token,/^[0-9a-f]{64}$/);assert.equal((await call('/me','GET',undefined,a.token)).data.user.id,a.user.id);
 assert.equal((await call('/me','GET',undefined,a.token,{Origin:'https://evil.example'})).data.user,null);
 assert.equal((await call('/me','PATCH',{name:'forged'},a.token,{Cookie:'alm_session='+a.token})).status,403);
 assert.equal((await call('/auth/login','POST',{email:'first@example.test',password:'secret12345'},'',{Origin:'https://evil.example'})).status,403);
 assert.equal((await call('/messages/'+b.user.id,'POST',{body:'hello'},a.token)).status,403);
 for(const [x,y] of [[a,b],[b,a]])assert.equal((await call('/users/'+y.user.id+'/follow','PUT',undefined,x.token)).status,200);
 const sent=await call('/messages/'+b.user.id,'POST',{body:'Salaam'},a.token);assert.equal(sent.status,201);
 assert.equal((await call('/messages/'+a.user.id,'GET',undefined,b.token)).data.items[0].body,'Salaam');
 assert.equal((await call('/messages','GET',undefined,b.token)).data.items[0].unread,1);
 assert.equal((await call('/messages/'+a.user.id,'GET',undefined,c.token)).data.items.length,0);
 assert.equal((await call('/messages/report','POST',{id:sent.data.id,reason:'Review'},c.token)).status,404);
 assert.equal((await call('/messages/report','POST',{id:sent.data.id,reason:'Review'},b.token)).status,201);
 assert.equal((await call('/admin/message-reports','GET',undefined,b.token)).status,403);
 env.sql.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(admin.user.id);
 assert.equal((await call('/admin/message-reports','GET',undefined,admin.token)).data.items[0].body,'Salaam');
 await call('/messages/'+a.user.id,'PATCH',{},b.token);assert.equal((await call('/messages','GET',undefined,b.token)).data.items[0].unread,0);
 await call('/users/'+a.user.id+'/block','PUT',undefined,b.token);assert.equal((await call('/messages/'+b.user.id,'GET',undefined,a.token)).status,403);
 assert.equal((await call('/creator/analytics','GET',undefined,a.token)).data.totals.videos,0);
 await call('/auth/logout','POST',{},a.token);assert.equal((await call('/me','GET',undefined,a.token)).data.user,null);
});
