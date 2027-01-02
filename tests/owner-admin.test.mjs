import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.mjs';
import {createEnv} from './adapter.mjs';
const pw='very_strong_test_password';
const operatorGrant=`UPDATE users SET role='super_admin'
 WHERE email=? AND role='user' AND status='active'
 AND NOT EXISTS(SELECT 1 FROM users WHERE role='super_admin')
 AND EXISTS(SELECT 1 FROM owner_bootstrap_claims c JOIN sessions s ON s.token_hash=c.session_hash AND s.user_id=c.user_id
 WHERE c.user_id=users.id AND c.id=? AND c.expires_at>unixepoch() AND s.expires_at>unixepoch())`;
function setup(){
 const env=createEnv({videoProvider:'d1'}),origin='https://qa.test';
 async function call(path,method='GET',data,token='',mime='application/json'){
  const raw=data instanceof Uint8Array;
  return worker.fetch(new Request(origin+'/api'+path,{method,headers:{'X-Almukhbity-Client':'native',...(token?{Authorization:'Bearer '+token}:{}),...(data!==undefined?{'Content-Type':mime}:{})},body:data===undefined?undefined:raw?data:JSON.stringify(data)}),env)
 }
 async function register(username){const r=await call('/auth/register','POST',{name:username,username,email:username+'@example.test',password:pw});assert.equal(r.status,200);return r.json()}
 async function login(username){const r=await call('/auth/login','POST',{email:username+'@example.test',password:pw});assert.equal(r.status,200);return r.json()}
 return {env,call,register,login}
}
test('owner claim requires a live session and independently verified D1 promotion; replay and role escalation rejected',async()=>{
 const {env,call,register,login}=setup();const owner=await register('owner'),other=await register('other');
 assert.equal((await call('/owner-claim','POST',{})).status,401);
 assert.equal((await (await call('/owner-claim','GET',undefined,owner.token)).json()).accountEmail,'owner@example.test');
 const c1=await (await call('/owner-claim','POST',{},owner.token)).json();
 assert.equal((await (await call('/me','GET',undefined,owner.token)).json()).user.role,'user');
 assert.equal((await call('/admin/users','GET',undefined,owner.token)).status,403);
 const attack=await (await call('/owner-claim','POST',{},other.token)).json();
 assert.equal(env.sql.prepare(operatorGrant).run('owner@example.test',attack.reference).changes,0);
 const fresh=await login('owner'),c2=await (await call('/owner-claim','POST',{},fresh.token)).json();
 assert.notEqual(c1.reference,c2.reference);
 assert.equal(env.sql.prepare(operatorGrant).run('owner@example.test',c1.reference).changes,0);
 assert.equal((await call('/auth/logout','POST',{},fresh.token)).status,200);
 assert.equal(env.sql.prepare(operatorGrant).run('owner@example.test',c2.reference).changes,0);
 const c3=await (await call('/owner-claim','POST',{},owner.token)).json();
 env.sql.prepare('UPDATE owner_bootstrap_claims SET expires_at=unixepoch()-1 WHERE id=?').run(c3.reference);
 assert.equal(env.sql.prepare(operatorGrant).run('owner@example.test',c3.reference).changes,0);
 const c4=await (await call('/owner-claim','POST',{},owner.token)).json();
 assert.equal(env.sql.prepare(operatorGrant).run('owner@example.test',c4.reference).changes,1);
 assert.equal(env.sql.prepare(operatorGrant).run('owner@example.test',c4.reference).changes,0);
 assert.equal(env.sql.prepare('SELECT COUNT(*) n FROM owner_bootstrap_claims').get().n,0);
 assert.equal(env.sql.prepare("SELECT COUNT(*) n FROM audit WHERE action='owner_bootstrap'").get().n,1);
 assert.equal((await call('/admin/overview','GET',undefined,owner.token)).status,401);
 const signed=await login('owner');assert.equal(signed.user.role,'super_admin');
 assert.equal((await call('/admin/overview','GET',undefined,signed.token)).status,200);
 assert.equal((await call('/owner-claim','POST',{},other.token)).status,409);
 assert.equal((await call('/admin/users/'+other.user.id,'PATCH',{action:'role',role:'super_admin',reason:'QA'},signed.token)).status,400);
});
test('owner management searches, bans, revokes sessions, removes content, and permits only reauthenticated banned-user deletion',async()=>{
 const {env,call,register}=setup();const owner=await register('owner'),victim=await register('victim'),support=await register('support'),staff=await register('staff'),external=await register('external'),admin=await register('admin');
 env.sql.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(owner.user.id);
 env.sql.prepare("UPDATE users SET role='support' WHERE id=?").run(support.user.id);
 env.sql.prepare("UPDATE users SET role='moderator' WHERE id=?").run(staff.user.id);
 env.sql.prepare("UPDATE users SET role='admin' WHERE id=?").run(admin.user.id);
 const id=victim.user.id,del={action:'delete',reason:'Synthetic QA retention review',confirmUsername:'victim',password:pw};
 const patch=(target,b,token=owner.token)=>call('/admin/users/'+target,'PATCH',b,token);
 assert.equal((await call('/admin/users?q=victim','GET',undefined,victim.token)).status,403);
 assert.equal((await (await call('/admin/users?q=victim&status=active','GET',undefined,owner.token)).json()).items[0].id,id);
 assert.equal((await call('/admin/users','GET',undefined,support.token)).status,200);
 assert.equal((await patch(id,del,support.token)).status,403);
 assert.equal((await patch(id,del,admin.token)).status,403);
 assert.equal((await patch(owner.user.id,{...del,confirmUsername:'owner'})).status,403);
 assert.equal((await patch(id,del)).status,409);
 let bytes=new Uint8Array(20);bytes.set([0,0,0,12,102,116,121,112]);const video=(await (await call('/videos','POST',{size:bytes.length,rights:true,title:'QA removal'},victim.token)).json()).id;
 assert.equal((await call('/videos/'+video+'/chunk/0','PUT',bytes,victim.token,'application/octet-stream')).status,200);
 assert.equal((await call('/videos/'+video+'/complete','POST',{},victim.token)).status,200);
 assert.equal((await call('/admin/videos/'+video,'PATCH',{action:'remove',reason:'QA moderation'},staff.token)).status,200);
 assert.equal((await call('/media/'+video)).status,404);
 assert.equal((await call('/admin/videos/'+video,'PATCH',{action:'restore',reason:'QA restoration'},staff.token)).status,200);
 assert.equal((await call('/media/'+video)).status,200);
 assert.equal((await patch(id,{action:'banned',reason:'Synthetic QA'})).status,200);
 assert.equal((await (await call('/me','GET',undefined,victim.token)).json()).user,null);
 assert.equal((await call('/media/'+video)).status,404);
 assert.equal((await (await call('/admin/users?q=victim&status=banned','GET',undefined,owner.token)).json()).items[0].id,id);
 assert.equal((await patch(id,{...del,password:'wrong'})).status,403);
 assert.equal((await patch(id,{...del,confirmUsername:'wrong'})).status,400);
 assert.equal((await patch(staff.user.id,{action:'banned',reason:'QA'})).status,200);
 assert.equal((await patch(staff.user.id,{...del,confirmUsername:'staff'})).status,409);
 // Simulate external storage metadata only; never call third-party services.
 env.sql.prepare("INSERT INTO videos(id,creator_id,category_id,title,language,provider,provider_id,status) VALUES('ext',?,'education','External QA','en','r2','videos/external-only','published')").run(external.user.id);
 assert.equal((await patch(external.user.id,{action:'banned',reason:'QA'})).status,200);
 assert.equal((await patch(external.user.id,{...del,confirmUsername:'external'})).status,409);
 assert.equal(env.sql.prepare('SELECT COUNT(*) n FROM users WHERE id=?').get(external.user.id).n,1);
 assert.equal((await patch(id,del)).status,200);
 assert.equal(env.sql.prepare('SELECT COUNT(*) n FROM users WHERE id=?').get(id).n,0);
 assert.equal(env.sql.prepare('SELECT COUNT(*) n FROM videos WHERE id=?').get(video).n,0);
 assert.equal(env.sql.prepare('SELECT COUNT(*) n FROM media_uploads WHERE video_id=?').get(video).n,0);
 assert.equal(env.sql.prepare("SELECT COUNT(*) n FROM audit WHERE target_id=? AND action='delete'").get(id).n,1);
 assert.equal((await patch(id,del)).status,404);
});
