import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.mjs';
import {createEnv} from './adapter.mjs';
test('Free D1 preview rejects oversize, stores chunks, supports ranges and deletion',async()=>{
 const env=createEnv({videoProvider:'d1'});delete env.MEDIA;
 const origin='https://preview.test';
 async function json(path,method='GET',data,token=''){
  const headers={'X-Almukhbity-Client':'native',...(token?{Authorization:'Bearer '+token}:{}),...(data?{'Content-Type':'application/json'}:{})};
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body:data?JSON.stringify(data):undefined}),env);
  return {status:r.status,data:await r.json()};
 }
 const user=(await json('/auth/register','POST',{name:'Preview creator',username:'previewcreator',email:'preview@example.test',password:'strong-password123'})).data;
 const token=user.token;
 const intent=async()=>(await json('/videos','POST',{title:'Original test video',category:'quran',rights:true},token)).data;
 const upload=(v,bytes)=>worker.fetch(new Request(origin+'/api/videos/'+v.id+'/upload',{method:'PUT',headers:{'X-Almukhbity-Client':'native',Authorization:'Bearer '+token},body:bytes}),env);
 assert.equal((await json('/config')).data.provider,'d1');
 const v=await intent();assert.equal(v.provider,'d1');
 const bytes=new Uint8Array(131072*2+29);bytes.set([0,0,0,24,102,116,121,112],0);for(let i=8;i<bytes.length;i++)bytes[i]=i%251;
 assert.equal((await upload(v,bytes)).status,200);assert.equal(env.sql.prepare('SELECT COUNT(*) n FROM media_chunks').get().n,3);
 const url=origin+'/api/media/'+v.id;
 const head=await worker.fetch(new Request(url,{method:'HEAD'}),env);assert.equal(head.headers.get('Content-Length'),String(bytes.length));
 const full=await worker.fetch(new Request(url),env);assert.deepEqual(new Uint8Array(await full.arrayBuffer()),bytes);
 const range=await worker.fetch(new Request(url,{headers:{Range:'bytes=131065-131085'}}),env);
 assert.equal(range.status,206);assert.deepEqual(new Uint8Array(await range.arrayBuffer()),bytes.slice(131065,131086));
 const oversize=await intent();assert.equal((await upload(oversize,new Uint8Array(4194305))).status,413);
 const large=new Uint8Array(4194304);large.set(bytes.slice(0,8));const max=await intent();assert.equal((await upload(max,large)).status,200);
 assert.equal(env.sql.prepare('SELECT COUNT(*) n FROM media_chunks').get().n,35);
 const maxPlayback=await worker.fetch(new Request(origin+'/api/media/'+max.id,{headers:{Range:'bytes=-12'}}),env);assert.equal(maxPlayback.status,206);assert.equal((await maxPlayback.arrayBuffer()).byteLength,12);
 // Reserve most of the quota directly without allocating unnecessary binary fixtures.
 for(let i=0;i<14;i++)env.sql.prepare('INSERT INTO media_objects(object_key,video_id,size) VALUES(?,?,?)').run('quota-'+i,oversize.id,4194304);
 const limited=await intent();assert.equal((await upload(limited,large)).status,507);
 assert.equal((await json('/videos/'+v.id,'DELETE',undefined,token)).status,200);
 assert.equal(env.sql.prepare('SELECT COUNT(*) n FROM media_chunks').get().n,32);
 assert.equal((await worker.fetch(new Request(url),env)).status,404);
});
