import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.mjs';
import {createEnv} from './adapter.mjs';
import {optimizedVideoBudget,mp4FastStart} from '../public/media.js';

test('optimized web upload policy and MP4 box order',()=>{
 assert.equal(optimizedVideoBudget(60),12_665_537); // cap derived from duration, not allocation
 assert.equal(optimizedVideoBudget(600,2_000_000),2_000_000);
 const box=(kind,size=8)=>{const b=new Uint8Array(size);new DataView(b.buffer).setUint32(0,size);for(let i=0;i<4;i++)b[i+4]=kind.charCodeAt(i);return b};
 const head=Uint8Array.from([...box('ftyp'),...box('moov',12),...box('mdat',12)]);
 assert.equal(mp4FastStart(head),true);
 assert.equal(mp4FastStart(Uint8Array.from([...box('ftyp'),...box('mdat'),...box('moov')])),false);
 assert.equal(mp4FastStart(head.subarray(0,17)),false);
});
test('guide, poster lifecycle and view analytics are role- and visibility-scoped',async()=>{
 const env=createEnv({videoProvider:'d1'}),origin='https://qa.test';delete env.MEDIA;
 async function call(path,method='GET',data,token='',mime='application/json'){
  const raw=data instanceof Uint8Array;return worker.fetch(new Request(origin+'/api'+path,{method,headers:{'X-Almukhbity-Client':'native',...(token?{Authorization:'Bearer '+token}:{}),...(data!==undefined?{'Content-Type':mime}:{})},body:data===undefined?undefined:raw?data:JSON.stringify(data)}),env)
 }
 async function reg(username,role='user'){
  const res=await call('/auth/register','POST',{name:username,username,email:username+'@example.test',password:'qa_password123456'});assert.equal(res.status,200);const u=await res.json();env.sql.prepare('UPDATE users SET role=? WHERE id=?').run(role,u.user.id);return u;
 }
 const creator=await reg('creator'),viewer=await reg('viewer'),manager=await reg('manager','content_manager'),moderator=await reg('moderator','moderator'),analyst=await reg('analyst','analyst'),support=await reg('support','support'),admin=await reg('admin','admin'),founder=await reg('founder','super_admin');
 const vr=await call('/videos','POST',{title:'Programme',size:20,rights:true},creator.token);assert.equal(vr.status,201);const {id:vid}=await vr.json();
 // Real encoded WebP fixture is generated from Pillow below, do not use artificial image content for UI.
 const pic=Uint8Array.from(Buffer.from('UklGRi4AAABXRUJQVlA4ICIAAABwAQCdASoEAAQAAgA2JZgCdAF1AAD+8ZTAB/G/1a+TIcAA','base64'));
 assert.equal((await call('/videos/'+vid+'/poster','PUT',pic,viewer.token,'image/webp')).status,404);
 assert.equal((await call('/videos/'+vid+'/poster','PUT',pic,creator.token,'image/jpeg')).status,415);
 assert.equal((await call('/videos/'+vid+'/poster','PUT',new Uint8Array(96*1024+1),creator.token,'image/webp')).status,413);
 assert.equal((await call('/videos/'+vid+'/poster','PUT',pic,creator.token,'image/webp')).status,200);
 assert.equal((await call('/posters/'+vid)).status,404);
 let bytes=new Uint8Array(20);bytes.set([0,0,0,12,102,116,121,112]);
 assert.equal((await call('/videos/'+vid+'/chunk/0','PUT',bytes,creator.token,'application/octet-stream')).status,200);
 assert.equal((await call('/videos/'+vid+'/chunk/0','PUT',bytes,creator.token,'application/octet-stream')).status,200);
 const conflict=bytes.slice();conflict[15]=2;assert.equal((await call('/videos/'+vid+'/chunk/0','PUT',conflict,creator.token,'application/octet-stream')).status,409);
 assert.equal((await call('/videos/'+vid+'/complete','POST',{},creator.token)).status,200);
 const cover=await call('/posters/'+vid);assert.equal(cover.status,200);assert.equal(cover.headers.get('content-type'),'image/webp');assert.deepEqual(new Uint8Array(await cover.arrayBuffer()),pic);
 assert.equal((await call('/posters/'+vid,'HEAD')).headers.get('content-length'),String(pic.length));
 assert.equal((await (await call('/feed')).json()).items[0].has_poster,1);
 const now=Math.floor(Date.now()/1000),entry={videoId:vid,title:'Morning lesson',startsAt:now+3600,endsAt:now+5400};
 for(const u of [viewer,moderator,analyst,support])assert.equal((await call('/admin/programmes','POST',entry,u.token)).status,403);
 for(const u of [manager,admin,founder])assert.equal((await call('/admin/programmes','GET',undefined,u.token)).status,200);
 for(const u of [manager,admin,founder,moderator,analyst,support])assert.equal((await call('/admin/overview','GET',undefined,u.token)).status,200);
 const created=await call('/admin/programmes','POST',entry,manager.token);assert.equal(created.status,201);const {id:pid}=await created.json();
 assert.equal((await call('/admin/programmes','POST',{...entry,startsAt:entry.startsAt+1},admin.token)).status,409);
 assert.equal((await call('/admin/programmes','POST',{...entry,startsAt:now-200},admin.token)).status,400);
 assert.equal((await call('/admin/programmes','POST',{...entry,videoId:'not-found'},admin.token)).status,404);
 assert.equal((await (await call('/programmes')).json()).items[0].video_id,vid);
 assert.equal((await call('/videos/'+vid+'/view','POST',{seconds:0},viewer.token)).status,400);
 assert.equal((await call('/videos/'+vid+'/view','POST',{seconds:7},viewer.token)).status,200);
 assert.equal((await call('/videos/'+vid+'/view','POST',{seconds:11},viewer.token)).status,200);
 assert.equal((await (await call('/creator/analytics','GET',undefined,creator.token)).json()).totals.views,1);
 assert.equal((await (await call('/creator/analytics','GET',undefined,creator.token)).json()).totals.watch_seconds,11);
 assert.equal((await call('/users/'+creator.user.id+'/block','PUT',undefined,viewer.token)).status,200);
 assert.equal((await call('/posters/'+vid,'GET',undefined,viewer.token)).status,404);
 assert.equal((await (await call('/programmes','GET',undefined,viewer.token)).json()).items.length,0);
 assert.equal((await call('/admin/videos/'+vid,'PATCH',{action:'hide',reason:'QA'},moderator.token)).status,200);
 assert.equal((await call('/posters/'+vid)).status,404);
 assert.equal((await (await call('/programmes')).json()).items.length,0);
 assert.equal((await call('/admin/videos/'+vid,'PATCH',{action:'restore',reason:'QA'},moderator.token)).status,200);
 assert.equal((await call('/admin/programmes/'+pid,'PATCH',{action:'cancel',reason:'QA'},viewer.token)).status,403);
 assert.equal((await call('/admin/programmes/'+pid,'PATCH',{action:'cancel',reason:'QA'},manager.token)).status,200);
 assert.equal((await (await call('/programmes')).json()).items.length,0);
 assert.equal((await call('/videos/'+vid,'DELETE',undefined,creator.token)).status,200);
 assert.equal(env.sql.prepare('SELECT COUNT(*) n FROM video_posters').get().n,0);
 assert.equal(env.sql.prepare('SELECT COUNT(*) n FROM programmes').get().n,0);
 assert.equal(env.sql.prepare("SELECT COUNT(*) n FROM audit WHERE target_type='programme'").get().n,2);
});
