import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.mjs';
import {createEnv} from './adapter.mjs';

test('Optional metadata and 6 MiB chunked publication preserve range playback and free storage',async()=>{
 const env=createEnv({videoProvider:'d1'});delete env.MEDIA;
 const origin='https://chunk.test';
 async function call(path,method='GET',data,token=''){
  const raw=data instanceof Uint8Array;
  const headers={'X-Almukhbity-Client':'native',...(token?{Authorization:'Bearer '+token}:{}),...(data!==undefined?{'Content-Type':raw?'application/octet-stream':'application/json'}:{})};
  return worker.fetch(new Request(origin+'/api'+path,{method,headers,body:data===undefined?undefined:raw?data:JSON.stringify(data)}),env);
 }
 const register=async n=>(await (await call('/auth/register','POST',{name:n,username:n,email:n+'@example.invalid',password:'longpassword5678'})).json()).token;
 const owner=await register('owner'),other=await register('other');
 const initial=await (await call('/config')).json();
 assert.equal(initial.chunkUpload,true);assert.equal(initial.storageRemainingBytes,256*1024*1024);assert.equal(initial.maxUploadBytes,200_000_000);assert.equal(initial.maxUploadMb,200);
 const block=initial.chunkBytes,size=6*block+77;
 const denied=await call('/videos','POST',{size},owner);assert.equal(denied.status,400);
 const intentRes=await call('/videos','POST',{size,rights:true},owner);assert.equal(intentRes.status,201);
 const v=await intentRes.json();assert.equal(v.chunkUpload,true);
 const upload=async(index,bytes,token=owner)=>call('/videos/'+v.id+'/chunk/'+index,'PUT',bytes,token);
 const clip=new Uint8Array(size);clip.set([0,0,0,24,102,116,121,112]);for(let i=8;i<size;i++)clip[i]=i%251;
 assert.equal((await call('/videos/'+v.id+'/complete','POST',{},owner)).status,409);
 assert.equal((await upload(0,clip.slice(0,block),other)).status,404);
 assert.equal((await upload(0,new Uint8Array(block))).status,415);
 assert.equal((await upload(1,new Uint8Array(4))).status,400);
 assert.equal((await upload(7,new Uint8Array(1))).status,400);
 for(let from=0;from<Math.ceil(size/block);from+=3){const indices=Array.from({length:Math.min(3,Math.ceil(size/block)-from)},(_,i)=>from+i).reverse();const results=await Promise.all(indices.map(i=>upload(i,clip.slice(i*block,(i+1)*block))));assert.ok(results.every(r=>r.status===200));}
 assert.equal((await upload(0,clip.slice(0,block))).status,200);
 assert.equal((await call('/videos/'+v.id+'/complete','POST',{},owner)).status,200);
 assert.equal((await call('/videos/'+v.id+'/complete','POST',{},owner)).status,200);
 const feed=await (await call('/feed')).json();assert.equal(feed.items[0].title,'Video mpya');assert.equal(feed.items[0].category_id,'education');
 assert.equal((await call('/feed?mode=liked')).status,401);
 assert.equal((await call('/videos/'+v.id+'/like','PUT',undefined,other)).status,200);
 assert.equal((await (await call('/feed?mode=liked','GET',undefined,other)).json()).items[0].id,v.id);
 assert.equal((await (await call('/feed?mode=liked','GET',undefined,owner)).json()).items.length,0);
 const playback=await (await call('/videos/'+v.id+'/play')).json();assert.equal(playback.provider,'d1');
 const range=await worker.fetch(new Request(origin+playback.url,{headers:{Range:'bytes='+(block-12)+'-'+(block+20)}}),env);
 assert.equal(range.status,206);assert.deepEqual(new Uint8Array(await range.arrayBuffer()),clip.slice(block-12,block+21));
 const full=await worker.fetch(new Request(origin+playback.url),env);assert.deepEqual(new Uint8Array(await full.arrayBuffer()),clip);
 assert.equal((await (await call('/config')).json()).storageRemainingBytes,initial.storageRemainingBytes-size);
 const excess=await call('/videos','POST',{size:200_000_001,rights:true},owner);assert.equal(excess.status,413);
 // Reserve exactly 200 MB without sending hundreds of megabytes of artificial data.
 const boundary=await call('/videos','POST',{size:200_000_000,rights:true},owner);assert.equal(boundary.status,201);
 const boundaryId=(await boundary.json()).id;
 const noRoom=await call('/videos','POST',{size:initial.storageRemainingBytes-size-200_000_000+1,rights:true},other);assert.equal(noRoom.status,507);
 assert.equal((await call('/videos/'+boundaryId,'DELETE',undefined,owner)).status,200);
 assert.equal((await call('/videos/'+v.id,'DELETE',undefined,owner)).status,200);
 assert.equal(env.sql.prepare('SELECT COUNT(*) n FROM media_segments').get().n,0);
 assert.equal((await (await call('/config')).json()).storageRemainingBytes,initial.storageRemainingBytes);
});
