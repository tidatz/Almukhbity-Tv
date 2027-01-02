const DAY=86400, encoder=new TextEncoder(), now=()=>Math.floor(Date.now()/1000), id=()=>crypto.randomUUID(), STAFF=['moderator','content_manager','support','analyst','admin','super_admin'];
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const safe=(s,max=200)=>typeof s==='string'?s.trim().slice(0,max):'';
const required=(s,max=200)=>{const v=safe(s,max);if(!v)fail(400,'Required field missing');return v};
const validLanguage=s=>s==='en'?'en':'sw';
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(s)));
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const db=(e,sql,...args)=>e.DB.prepare(sql).bind(...args);
const get=(e,sql,...args)=>db(e,sql,...args).first();
const all=async(e,sql,...args)=>(await db(e,sql,...args).all()).results;
const run=(e,sql,...args)=>db(e,sql,...args).run();
const batch=(e,stmts)=>e.DB.batch(stmts);
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const publicUser=u=>u?{id:u.id,name:u.name,username:u.username,bio:u.bio,avatar:u.avatar,language:u.language,verified:u.verified,role:u.role,status:u.status}:null;
const isStaff=(u,...roles)=>u&&roles.includes(u.role);
const need=u=>{if(!u)fail(401,'Sign in to continue');return u};
const permit=(u,...roles)=>{need(u);if(!isStaff(u,...roles))fail(403,'Permission denied');return u};
const moderators=['moderator','admin','super_admin'], admins=['admin','super_admin'], managers=['content_manager',...admins];
const cookie=(r,token,max)=>'alm_session='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+max+(new URL(r.url).protocol==='https:'?'; Secure':'');
async function body(r){
 if(!r.headers.get('content-type')?.includes('application/json'))fail(415,'Expected JSON');
 const bytes=await bounded(r.body,64*1024);try{const b=JSON.parse(new TextDecoder().decode(bytes));if(!b||Array.isArray(b)||typeof b!=='object')fail(400,'Invalid JSON');return b}catch{fail(400,'Invalid JSON')}
}
async function bounded(stream,max){
 if(!stream)fail(400,'Empty request');const reader=stream.getReader(), chunks=[];let n=0;
 try{while(true){const x=await reader.read();if(x.done)break;n+=x.value.length;if(n>max){await reader.cancel();fail(413,'File too large')}chunks.push(x.value)}}finally{reader.releaseLock()}
 const result=new Uint8Array(n);let pos=0;for(const c of chunks){result.set(c,pos);pos+=c.length}return result;
}
async function password(p,salt=random()){
 const key=await crypto.subtle.importKey('raw',encoder.encode(p),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(salt),iterations:100000},key,256);
 return salt+':'+hex(bits)
}
const equal=(a,b)=>{let diff=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return diff===0};
const nativeRequest=r=>r.headers.get('x-almukhbity-client')==='native'&&!r.headers.get('origin')&&!r.headers.get('cookie');
const bearer=r=>r.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
const sessionToken=r=>nativeRequest(r)?bearer(r):r.headers.get('cookie')?.match(/(?:^|;\s*)alm_session=([a-f0-9]{64})(?:;|$)/)?.[1];
async function auth(r,e){
 const token=sessionToken(r);if(!token)return null;
 const u=await get(e,'SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.status=\'active\'',await hash(token),now());return u||null;
}
async function session(r,e,u){const token=random();await run(e,'INSERT INTO sessions VALUES(?,?,?)',await hash(token),u.id,now()+30*DAY);return nativeRequest(r)?json({user:publicUser(u),token}):json({user:publicUser(u)},200,{'Set-Cookie':cookie(r,token,30*DAY)})}
async function rate(e,key,max=60,seconds=60){const k=await hash(key+':'+seconds);const row=await get(e,'INSERT INTO rate_limits(key,window,hits) VALUES(?,?,1) ON CONFLICT(key,window) DO UPDATE SET hits=hits+1 RETURNING hits',k,Math.floor(now()/seconds)*seconds);if(row.hits>max)fail(429,'Too many requests. Please try again later')}
function csrf(r){if(['GET','HEAD','OPTIONS'].includes(r.method)||nativeRequest(r))return;const origin=r.headers.get('origin');if(origin!==new URL(r.url).origin)fail(403,'Invalid request origin')}
const ip=r=>r.headers.get('CF-Connecting-IP')||'local';
const audit=(e,u,action,kind,target,reason)=>db(e,'INSERT INTO audit(id,actor_id,action,target_type,target_id,reason) VALUES(?,?,?,?,?,?)',id(),u.id,action,kind,target,reason);
const notify=(e,user,actor,type,target,message=null)=>db(e,'INSERT INTO notifications(id,user_id,actor_id,type,target_id,message) VALUES(?,?,?,?,?,?)',id(),user,actor,type,target,message);
const visible='v.status=\'published\' AND u.status=\'active\'';
const blocked='NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=v.creator_id) OR (b.blocker_id=v.creator_id AND b.blocked_id=?))';
const videoCols=`v.id,v.creator_id,v.category_id,v.title,v.description,v.language,v.tags,v.provider,v.duration,v.status,v.review,v.allow_comments,v.featured,v.created_at,v.published_at,EXISTS(SELECT 1 FROM video_posters WHERE video_id=v.id) has_poster,u.name,u.username,u.avatar,u.verified,c.sw category_sw,c.en category_en,
(SELECT COUNT(*) FROM likes WHERE video_id=v.id) likes,(SELECT COUNT(*) FROM comments WHERE video_id=v.id AND hidden=0) comments,(SELECT COUNT(*) FROM views WHERE video_id=v.id) views,
EXISTS(SELECT 1 FROM likes WHERE video_id=v.id AND user_id=?) liked,EXISTS(SELECT 1 FROM bookmarks WHERE video_id=v.id AND user_id=?) saved,EXISTS(SELECT 1 FROM follows WHERE followed_id=v.creator_id AND follower_id=?) following`;
const videoJoin=' FROM videos v JOIN users u ON u.id=v.creator_id JOIN categories c ON c.id=v.category_id ';
async function video(e,vid,u,staff=false){const v=await get(e,`SELECT v.*,u.status owner_status FROM videos v JOIN users u ON u.id=v.creator_id WHERE v.id=?`,vid);if(!v)fail(404,'Video not found');if(!staff&&v.creator_id!==u?.id&&(v.status!=='published'||v.owner_status!=='active'))fail(404,'Video not found');if(!staff&&u&&u.id!==v.creator_id&&await get(e,'SELECT 1 FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)',u.id,v.creator_id,v.creator_id,u.id))fail(404,'Video not found');return v}
async function interactVideo(e,vid,u){const v=await video(e,vid,u);if(v.status!=='published'||v.owner_status!=='active')fail(404,'Video unavailable');return v}
function streamConfigured(e){return Boolean(e.CF_ACCOUNT_ID&&e.CF_STREAM_TOKEN&&/^customer-[a-z0-9]+\.cloudflarestream\.com$/.test(e.CF_STREAM_HOST||''))}
async function streamCall(e,path,options={}){
 if(!streamConfigured(e))fail(503,'Cloudflare Stream is not configured');
 const resp=await fetch('https://api.cloudflare.com/client/v4/accounts/'+e.CF_ACCOUNT_ID+'/stream'+path,{...options,headers:{Authorization:'Bearer '+e.CF_STREAM_TOKEN,'Content-Type':'application/json',...(options.headers||{})}});
 const data=await resp.json();if(!resp.ok||!data.success)fail(502,'Video service temporarily unavailable');return data.result;
}
async function refreshStream(e,v){
 if(v.status!=='processing'||v.provider!=='stream'||!v.provider_id)return v;
 const result=await streamCall(e,'/'+encodeURIComponent(v.provider_id));
 if(result.readyToStream===true){await run(e,"UPDATE videos SET status='published',published_at=unixepoch(),duration=? WHERE id=? AND status='processing'",Number(result.duration)||null,v.id)}
 else if(result.status?.state==='error'){await run(e,"UPDATE videos SET status='failed' WHERE id=? AND status='processing'",v.id)}
 return get(e,'SELECT * FROM videos WHERE id=?',v.id)
}
function mediaMime(bytes){
 if(bytes.length>12&&String.fromCharCode(...bytes.slice(4,8))==='ftyp')return 'video/mp4';
 if(bytes.length>4&&bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3)return 'video/webm';
 return null;
}
// D1 preview mode: hard caps protect the free tier. Each row stays below D1's BLOB limit.
const D1_CHUNK=128*1024,D1_VIDEO_MAX=4*1024*1024,D1_MEDIA_CAP=64*1024*1024;
const SEGMENT_SIZE=1024*1024, MEDIA_BUDGET=256*1024*1024, MAX_VIDEO_BYTES=200_000_000;
const mediaUsage=async e=>Number((await get(e,'SELECT (SELECT COALESCE(SUM(size),0) FROM media_objects)+(SELECT COALESCE(SUM(size),0) FROM media_uploads) used')).used)||0;
const isD1Key=key=>key.startsWith('d1/')||key.startsWith('d1v2/');
function objectStore(e,key){
 if(key.startsWith('d1v2/'))return {
  async head(key){return get(e,'SELECT size FROM media_uploads WHERE object_key=?',key)},
  async get(key,opts={}){
   const row=await get(e,'SELECT size FROM media_uploads WHERE object_key=?',key);if(!row)return null;
   let cursor=opts.range?.offset||0;const end=cursor+(opts.range?.length??row.size);
   return {body:new ReadableStream({async pull(controller){
    if(cursor>=end){controller.close();return}
    try{
     const no=Math.floor(cursor/SEGMENT_SIZE),skip=cursor%SEGMENT_SIZE;
     const part=await get(e,'SELECT data FROM media_segments WHERE object_key=? AND chunk_no=?',key,no);
     if(!part)throw Error('Missing media segment');
     const bytes=new Uint8Array(part.data),take=Math.min(bytes.length-skip,end-cursor);
     if(take<=0)throw Error('Incomplete media segment');
     controller.enqueue(bytes.subarray(skip,skip+take));cursor+=take;
    }catch(err){controller.error(err)}
   }})};
  },
  async delete(key){await run(e,'DELETE FROM media_uploads WHERE object_key=?',key)}
 };
 if(!key.startsWith('d1/')){if(!e.MEDIA)fail(503,'R2 storage is not enabled');return e.MEDIA}
 return {
  async put(key,bytes){
   if(bytes.length<1||bytes.length>D1_VIDEO_MAX)fail(413,'Preview videos must be 4 MB or less');
   const vid=key.split('/')[1];
   const reserve=await run(e,'INSERT INTO media_objects(object_key,video_id,size) SELECT ?,?,? WHERE (SELECT COALESCE(SUM(size),0) FROM media_objects)+(SELECT COALESCE(SUM(size),0) FROM media_uploads)+?<=?',key,vid,bytes.length,bytes.length,D1_MEDIA_CAP);
   if(!reserve.meta.changes)fail(507,'Preview video storage is full');
   try{
    for(let i=0;i<bytes.length;i+=D1_CHUNK){
     const chunk=bytes.slice(i,Math.min(i+D1_CHUNK,bytes.length));
     await run(e,'INSERT INTO media_chunks(object_key,chunk_no,data) VALUES(?,?,?)',key,i/D1_CHUNK,chunk.buffer);
    }
   }catch(err){await run(e,'DELETE FROM media_objects WHERE object_key=?',key);throw err}
  },
  async head(key){return get(e,'SELECT size FROM media_objects WHERE object_key=?',key)},
  async get(key,opts={}){
   const row=await get(e,'SELECT size FROM media_objects WHERE object_key=?',key);if(!row)return null;
   let cursor=opts.range?.offset||0;const end=cursor+(opts.range?.length??row.size);
   return {body:new ReadableStream({async pull(controller){
    if(cursor>=end){controller.close();return}
    try{
     const chunkNo=Math.floor(cursor/D1_CHUNK),skip=cursor%D1_CHUNK;
     const part=await get(e,'SELECT data FROM media_chunks WHERE object_key=? AND chunk_no=?',key,chunkNo);
     if(!part)throw Error('Missing media chunk');
     const bytes=new Uint8Array(part.data),take=Math.min(bytes.length-skip,end-cursor);
     if(take<=0)throw Error('Incomplete media chunk');
     controller.enqueue(bytes.subarray(skip,skip+take));cursor+=take;
    }catch(err){controller.error(err)}
   }})};
  },
  async delete(key){await run(e,'DELETE FROM media_objects WHERE object_key=?',key)}
 };
}
async function media(r,e,u,vid){const v=await video(e,vid,u,isStaff(u,...moderators));if(!['published','hidden','removed'].includes(v.status)||!v.provider_id)fail(404,'Video unavailable');if(v.provider==='stream'){
 const t=await streamCall(e,'/'+encodeURIComponent(v.provider_id)+'/token',{method:'POST',body:JSON.stringify({exp:now()+900})});return json({provider:'stream',url:'https://'+e.CF_STREAM_HOST+'/'+t.token+'/iframe?autoplay=true&muted=true&loop=true',hls:'https://'+e.CF_STREAM_HOST+'/'+t.token+'/manifest/video.m3u8'});
 }
 return json({provider:isD1Key(v.provider_id)?'d1':'r2',url:'/api/media/'+v.id})
}
async function rawMedia(r,e,u,vid){
 const v=await video(e,vid,u,isStaff(u,...moderators));if(v.provider!=='r2'||!v.provider_id||!['published','hidden','removed'].includes(v.status))fail(404,'Video unavailable');
 const store=objectStore(e,v.provider_id),head=await store.head(v.provider_id);if(!head)fail(404,'Media missing');
 const headers={'Content-Type':v.mime||'video/mp4','Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
 let offset=0,length=head.size,partial=false;const range=r.headers.get('range');
 if(range){const m=/^bytes=(\d*)-(\d*)$/.exec(range);if(!m||(!m[1]&&!m[2]))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+head.size}});if(m[1]){offset=Number(m[1]);const end=m[2]?Math.min(Number(m[2]),head.size-1):head.size-1;length=end-offset+1}else{length=Math.min(Number(m[2]),head.size);offset=head.size-length}if(offset>=head.size||length<=0)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+head.size}});partial=true;headers['Content-Range']=`bytes ${offset}-${offset+length-1}/${head.size}`}
 headers['Content-Length']=String(length);if(r.method==='HEAD')return new Response(null,{status:partial?206:200,headers});
 const object=await store.get(v.provider_id,partial?{range:{offset,length}}:{});if(!object)fail(404,'Media missing');return new Response(object.body,{status:partial?206:200,headers});
}
async function route(r,e){
 const url=new URL(r.url),path=url.pathname,method=r.method,parts=path.split('/').filter(Boolean),u=await auth(r,e),uid=u?.id||'';
 csrf(r);
 if(method!=='GET'&&method!=='HEAD'){const chunk=parts[1]==='videos'&&parts[3]==='chunk'&&method==='PUT';await rate(e,(chunk?'segment:':'write:')+(uid||ip(r)),chunk?300:120);}
 if(path==='/api/health'){const status=await get(e,'SELECT COUNT(*) n FROM categories WHERE active=1');return json({ok:true,database:status.n>=0,service:'Almukhbity TV'})}
 if(path==='/api/me'&&method==='GET')return json({user:publicUser(u)});
 if(path==='/api/owner-claim'&&['GET','POST'].includes(method)){
 need(u);const ready=!!await get(e,"SELECT 1 FROM users WHERE role='super_admin'");
 if(method==='GET')return json({eligible:!ready&&u.role==='user',accountEmail:u.email,username:u.username,role:u.role});
 if(ready||u.role!=='user')fail(409,'Owner access is already established or account is ineligible');
 await rate(e,'owner-claim:'+uid,5,900);
 const claim=id();const digest=await hash(sessionToken(r)),expires=now()+900;
 const result=await run(e,"INSERT INTO owner_bootstrap_claims(id,user_id,session_hash,expires_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM sessions WHERE token_hash=? AND user_id=? AND expires_at>unixepoch()) AND NOT EXISTS(SELECT 1 FROM users WHERE role='super_admin') ON CONFLICT(user_id) DO UPDATE SET id=excluded.id,session_hash=excluded.session_hash,created_at=unixepoch(),expires_at=excluded.expires_at",claim,uid,digest,expires,digest,uid);
 if(!result.meta.changes)fail(409,'Claim cannot be created; sign in again');return json({reference:claim,expiresAt:expires},201)
 }

 if(path==='/api/config'&&method==='GET'){const d1=e.VIDEO_PROVIDER==='d1';return json({provider:e.VIDEO_PROVIDER==='stream'?'stream':d1?'d1':'r2',maxUploadMb:d1?200:Math.min(80,Number(e.MAX_UPLOAD_MB)||25),maxUploadBytes:d1?MAX_VIDEO_BYTES:Math.min(MAX_VIDEO_BYTES,Math.min(80,Number(e.MAX_UPLOAD_MB)||25)*1024*1024),legacyMaxUploadBytes:d1?D1_VIDEO_MAX:null,avatarUpload:true,posterUpload:true,appRelease:'1.2.3',uploadConcurrency:3,chunkUpload:d1,chunkBytes:SEGMENT_SIZE,storageRemainingBytes:d1?Math.max(0,MEDIA_BUDGET-await mediaUsage(e)):null,streamConfigured:streamConfigured(e),announcement:(await get(e,"SELECT value FROM settings WHERE key='announcement'"))?.value||''})}
 if(path==='/api/auth/register'&&method==='POST'){
 await rate(e,'signup:'+ip(r),8,3600);const b=await body(r),email=required(b.email,254).toLowerCase(),username=required(b.username,30).toLowerCase(),name=required(b.name,80),p=b.password;
 if(!/^\S+@\S+\.\S+$/.test(email)||!/^[a-z0-9_]{3,30}$/.test(username)||typeof p!=='string'||p.length<10||p.length>128)fail(400,'Use a valid email, username (3–30 letters/numbers/underscore) and password (10–128 characters)');
 if(await get(e,'SELECT 1 FROM users WHERE email=? OR username=?',email,username))fail(409,'Email or username already registered');
 const user={id:id(),email,username,name,bio:'',avatar:null,language:validLanguage(b.language),role:'user',verified:0,status:'active'};
 try{await run(e,'INSERT INTO users(id,email,username,name,password_hash,language) VALUES(?,?,?,?,?,?)',user.id,email,username,name,await password(p),user.language)}catch(err){if(String(err).includes('UNIQUE'))fail(409,'Email or username already registered');throw err}
 return session(r,e,user);
 }
 if(path==='/api/auth/login'&&method==='POST'){
 await rate(e,'login:'+ip(r),12,60);const b=await body(r),email=required(b.email,254).toLowerCase(),p=b.password;if(typeof p!=='string'||p.length>128)fail(400,'Invalid credentials');
 const user=await get(e,'SELECT * FROM users WHERE email=?',email);const stored=user?.password_hash||'0'.repeat(64)+':'+'0'.repeat(64);const calculated=await password(p,stored.split(':')[0]);if(!user||!equal(stored,calculated)||user.status!=='active')fail(401,'Invalid credentials or unavailable account');return session(r,e,user)
 }
 if(path==='/api/auth/logout'&&method==='POST'){const tok=sessionToken(r);if(tok)await run(e,'DELETE FROM sessions WHERE token_hash=?',await hash(tok));return json({ok:true},200,{'Set-Cookie':cookie(r,'',0)})}
 if(path==='/api/me/avatar'&&method==='PUT'){
 need(u);await rate(e,'avatar:'+uid,12,3600);const bytes=await bounded(r.body,512*1024);
 const jpeg=bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 const png=bytes.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n);
 const webp=bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
 const mime=jpeg?'image/jpeg':png?'image/png':webp?'image/webp':null;if(!mime)fail(415,'Choose a JPEG, PNG or WebP profile photo');
 // Cap the aggregate avatar storage separately from the 256 MiB video allocation.
 const saved=await run(e,'INSERT INTO user_avatars(user_id,mime,data,updated_at) SELECT ?,?,?,unixepoch() WHERE (SELECT COALESCE(SUM(length(data)),0) FROM user_avatars WHERE user_id<>?)+?<=? ON CONFLICT(user_id) DO UPDATE SET mime=excluded.mime,data=excluded.data,updated_at=excluded.updated_at',uid,mime,bytes.buffer,uid,bytes.length,32*1024*1024);
 if(!saved.meta.changes)fail(507,'Profile photo storage is full');const url='/api/avatars/'+uid+'?v='+Date.now();await run(e,'UPDATE users SET avatar=? WHERE id=?',url,uid);return json({user:publicUser(await get(e,'SELECT * FROM users WHERE id=?',uid))});
 }
 if(path==='/api/me/avatar'&&method==='DELETE'){need(u);await batch(e,[db(e,'DELETE FROM user_avatars WHERE user_id=?',uid),db(e,'UPDATE users SET avatar=NULL WHERE id=?',uid)]);return json({user:publicUser(await get(e,'SELECT * FROM users WHERE id=?',uid))})}
 if(parts[1]==='avatars'&&parts[2]&&['GET','HEAD'].includes(method)){
 const row=await get(e,"SELECT a.mime,a.data FROM user_avatars a JOIN users u ON u.id=a.user_id WHERE a.user_id=? AND u.status='active' AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=a.user_id) OR (b.blocker_id=a.user_id AND b.blocked_id=?))",parts[2],uid,uid);if(!row)fail(404,'Profile picture unavailable');const photo=new Uint8Array(row.data);return new Response(method==='HEAD'?null:photo,{headers:{'Content-Type':row.mime,'Content-Length':String(photo.byteLength),'Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'}});
 }
 if(path==='/api/me'&&method==='PATCH'){need(u);const b=await body(r);await run(e,'UPDATE users SET name=?,bio=?,language=? WHERE id=?',required(b.name,80),safe(b.bio,300),validLanguage(b.language),uid);return json({user:publicUser(await get(e,'SELECT * FROM users WHERE id=?',uid))})}
 if(path==='/api/me'&&method==='DELETE'){
 need(u);if(u.role==='super_admin')fail(403,'Transfer super admin responsibility first');const b=await body(r);if(typeof b.password!=='string'||b.password.length>128||!equal(u.password_hash,await password(b.password,u.password_hash.split(':')[0])))fail(403,'Invalid password');
 const media=await all(e,'SELECT provider,provider_id FROM videos WHERE creator_id=? AND provider_id IS NOT NULL',uid);for(const v of media){if(v.provider==='r2')await objectStore(e,v.provider_id).delete(v.provider_id);else await streamCall(e,'/'+encodeURIComponent(v.provider_id),{method:'DELETE'})}
 await batch(e,[db(e,'UPDATE reports SET resolved_by=NULL WHERE resolved_by=?',uid),db(e,'DELETE FROM users WHERE id=?',uid)]);return json({ok:true},200,{'Set-Cookie':cookie(r,'',0)})
 }
 if(path==='/api/categories'&&method==='GET')return json({items:await all(e,'SELECT * FROM categories WHERE active=1 ORDER BY position,id')});
 if(path==='/api/programmes'&&method==='GET'){
 const items=await all(e,`SELECT p.id,p.video_id,p.title,p.starts_at,p.ends_at,v.title video_title,u.name,u.username,EXISTS(SELECT 1 FROM video_posters WHERE video_id=v.id) has_poster FROM programmes p JOIN videos v ON v.id=p.video_id JOIN users u ON u.id=v.creator_id WHERE p.cancelled=0 AND p.ends_at>? AND p.starts_at<? AND ${visible} AND ${blocked} ORDER BY p.starts_at LIMIT 100`,now(),now()+14*DAY,uid,uid);
 return json({items,now:now()})
 }
 if(path==='/api/feed'&&method==='GET'){
 const mode=url.searchParams.get('mode')||'for_you',category=safe(url.searchParams.get('category'),60),q=safe(url.searchParams.get('q'),100),creator=safe(url.searchParams.get('creator'),64),limit=10,offset=Math.max(0,Math.min(10000,Number.parseInt(url.searchParams.get('offset')||'0')||0));
 let where=visible+' AND '+blocked,args=[uid,uid,uid,uid,uid];
 if(mode==='for_you'&&uid){where+=' AND NOT EXISTS(SELECT 1 FROM feed_dismissals fd WHERE fd.user_id=? AND fd.video_id=v.id)';args.push(uid)}
 if(mode==='following'||mode==='friends'){where+=' AND EXISTS(SELECT 1 FROM follows WHERE follower_id=? AND followed_id=v.creator_id)';args.push(uid);if(mode==='friends'){where+=' AND EXISTS(SELECT 1 FROM follows WHERE followed_id=? AND follower_id=v.creator_id)';args.push(uid)}}
 if(mode==='liked'){need(u);where+=' AND EXISTS(SELECT 1 FROM likes WHERE user_id=? AND video_id=v.id)';args.push(uid)}
 if(mode==='saved'){need(u);where+=' AND EXISTS(SELECT 1 FROM bookmarks WHERE user_id=? AND video_id=v.id)';args.push(uid)}
 if(mode==='mine'){need(u);where='v.creator_id=?';args=[uid,uid,uid,uid]}
 if(category){where+=' AND v.category_id=?';args.push(category)}
 if(creator){where+=' AND v.creator_id=?';args.push(creator)}
 if(q){where+=" AND (v.title LIKE ? OR v.description LIKE ? OR v.tags LIKE ? OR u.username LIKE ? OR u.name LIKE ?)";args.push(...Array(5).fill('%'+q+'%'))}
 let sort=mode==='trending'?'(views+likes*3+comments*2) DESC,v.published_at DESC,v.id DESC':mode==='for_you'?'v.featured DESC,following DESC,(v.published_at/86400) DESC,(likes*3+comments*2+views) DESC,v.published_at DESC,v.id DESC':'v.created_at DESC,v.id DESC';
 if(mode==='for_you'&&uid){sort="v.featured DESC,following DESC,(EXISTS(SELECT 1 FROM likes l JOIN videos lv ON lv.id=l.video_id WHERE l.user_id=? AND lv.category_id=v.category_id)*4 + EXISTS(SELECT 1 FROM views w JOIN videos wv ON wv.id=w.video_id WHERE w.viewer=? AND w.day>=? AND w.watched_seconds>=8 AND wv.category_id=v.category_id)*2) DESC,(v.published_at/86400) DESC,(likes*3+comments*2+views) DESC,v.published_at DESC,v.id DESC";args.push(uid,uid,Math.floor(now()/DAY)-30)}
 const items=await all(e,'SELECT '+videoCols+videoJoin+'WHERE '+where+' ORDER BY '+sort+' LIMIT ? OFFSET ?',...args,limit+1,offset);
 return json({items:items.slice(0,limit),next:items.length>limit?offset+limit:null})
 }
 if(path==='/api/search/users'&&method==='GET'){const q=safe(url.searchParams.get('q'),100);return json({items:await all(e,"SELECT id,username,name,bio,avatar,verified FROM users WHERE status='active' AND (username LIKE ? OR name LIKE ?) AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=users.id) OR (b.blocker_id=users.id AND b.blocked_id=?)) ORDER BY verified DESC,username LIMIT 30",'%'+q+'%','%'+q+'%',uid,uid)})}
 if(path==='/api/videos'&&method==='POST'){
 need(u);await rate(e,'upload-intent:'+uid,10,3600);if((await get(e,"SELECT value FROM settings WHERE key='uploads_enabled'"))?.value!=='true')fail(403,'Uploads temporarily disabled');
 const b=await body(r),language=validLanguage(b.language||u.language),title=safe(b.title,140)||(language==='en'?'New video':'Video mpya');let category=safe(b.category,64);
 if(!category)category=(await get(e,"SELECT id FROM categories WHERE active=1 ORDER BY CASE WHEN id='education' THEN 0 ELSE 1 END,position,id LIMIT 1"))?.id;
 if(!category||!await get(e,'SELECT 1 FROM categories WHERE id=? AND active=1',category))fail(400,'Choose an active category');if(b.rights!==true)fail(400,'Confirm you have permission to share this video');
 const chunked=e.VIDEO_PROVIDER==='d1'&&b.size!==undefined;
 if(chunked&&(!Number.isSafeInteger(b.size)||b.size<1))fail(400,'Invalid file size');if(chunked&&b.size>MAX_VIDEO_BYTES)fail(413,'Video exceeds the 200 MB per-video limit; compress it before uploading');
 const vid=id(),provider=e.VIDEO_PROVIDER==='stream'?'stream':'r2';let uploadUrl=null,providerId=null;
 if(provider==='stream'){const result=await streamCall(e,'/direct_upload',{method:'POST',body:JSON.stringify({maxDurationSeconds:600,requireSignedURLs:true,meta:{name:title},creator:uid})});uploadUrl=result.uploadURL;providerId=result.uid}
 await run(e,'INSERT INTO videos(id,creator_id,category_id,title,description,language,tags,provider,provider_id,allow_comments) VALUES(?,?,?,?,?,?,?,?,?,?)',vid,uid,category,title,safe(b.description,3000),language,safe(b.tags,250),provider,providerId,b.comments===false?0:1);
 if(chunked){
  const key='d1v2/'+vid;
  try{
   const reserve=await run(e,"INSERT INTO media_uploads(object_key,video_id,size) SELECT ?,?,? WHERE (SELECT COALESCE(SUM(size),0) FROM media_objects)+(SELECT COALESCE(SUM(size),0) FROM media_uploads)+?<=? AND (SELECT COUNT(*) FROM media_uploads m JOIN videos v ON v.id=m.video_id WHERE v.creator_id=? AND v.status='processing')<3",key,vid,b.size,b.size,MEDIA_BUDGET,uid);
   if(!reserve.meta.changes)fail(507,'Not enough free media space or too many pending uploads');
  }catch(err){await run(e,'DELETE FROM videos WHERE id=? AND status=\'processing\'',vid);throw err}
  return json({id:vid,provider:'d1',chunkUpload:true,chunkBytes:SEGMENT_SIZE,uploadUrl:'/api/videos/'+vid+'/chunk',completeUrl:'/api/videos/'+vid+'/complete'},201)
 }
 return json({id:vid,provider:provider==='r2'&&e.VIDEO_PROVIDER==='d1'?'d1':provider,uploadUrl:uploadUrl||'/api/videos/'+vid+'/upload'},201)
 }
 if(parts[1]==='media'&&parts[2]&&['GET','HEAD'].includes(method))return rawMedia(r,e,u,parts[2]);
 if(parts[1]==='posters'&&parts[2]&&['GET','HEAD'].includes(method)){
 await interactVideo(e,parts[2],u);
 const poster=await get(e,'SELECT mime,data FROM video_posters WHERE video_id=?',parts[2]);if(!poster)fail(404,'Poster unavailable');
 const photo=new Uint8Array(poster.data);
 return new Response(method==='HEAD'?null:photo,{headers:{'Content-Type':poster.mime,'Content-Length':String(photo.length),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
 }

 if(parts[1]==='videos'&&parts[2]){
 const vid=parts[2],action=parts[3];
 if(!action&&method==='GET'){await interactVideo(e,vid,u);return json({video:await get(e,'SELECT '+videoCols+videoJoin+'WHERE v.id=?',uid,uid,uid,vid)})}
 if(action==='play'&&method==='GET')return media(r,e,u,vid);
 if(action==='poster'&&method==='PUT'){
 need(u);const v=await video(e,vid,u);if(v.creator_id!==uid||!['processing','published'].includes(v.status))fail(403,'Poster upload not permitted');await rate(e,'poster:'+uid,30,3600);
 const bytes=await bounded(r.body,96*1024);const jpeg=bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 const webp=bytes.length>=20&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'&&new DataView(bytes.buffer).getUint32(4,true)+8===bytes.length&&['VP8 ','VP8L','VP8X'].includes(String.fromCharCode(...bytes.slice(12,16)));
 const mime=webp?'image/webp':jpeg?'image/jpeg':null;if(!mime||r.headers.get('content-type')!==mime)fail(415,'Use a compressed WebP or JPEG picture');
 const result=await run(e,'INSERT INTO video_posters(video_id,mime,data) SELECT ?,?,? WHERE (SELECT COALESCE(SUM(length(data)),0) FROM video_posters WHERE video_id<>?)+?<=? ON CONFLICT(video_id) DO UPDATE SET mime=excluded.mime,data=excluded.data,updated_at=unixepoch()',vid,mime,bytes.buffer,vid,bytes.length,16*1024*1024);
 if(!result.meta.changes)fail(507,'Video poster storage is full');return json({ok:true,bytes:bytes.length,mime})
 }

 if(action==='not-interested'&&method==='PUT'){need(u);await interactVideo(e,vid,u);await run(e,'INSERT OR IGNORE INTO feed_dismissals(user_id,video_id) VALUES(?,?)',uid,vid);return json({ok:true})}
 if(action==='chunk'&&method==='PUT'){
  need(u);const v=await video(e,vid,u);if(v.creator_id!==uid||v.provider!=='r2'||v.status!=='processing')fail(403,'Upload not permitted');
  const m=await get(e,'SELECT * FROM media_uploads WHERE video_id=?',vid);if(!m)fail(404,'Upload session not found');
  const index=Number(parts[4]);if(!/^\d+$/.test(parts[4]||'')||!Number.isSafeInteger(index)||index<0||index>=Math.ceil(m.size/SEGMENT_SIZE))fail(400,'Invalid chunk index');
  const expected=Math.min(SEGMENT_SIZE,m.size-index*SEGMENT_SIZE);
  const bytes=await bounded(r.body,expected);if(bytes.length!==expected)fail(400,'Incomplete chunk');
  if(index===0){const mime=mediaMime(bytes);if(!mime)fail(415,'Use a playable MP4 or WebM video');await run(e,'UPDATE media_uploads SET mime=? WHERE object_key=? AND mime IS NULL',mime,m.object_key)}
  const stored=await run(e,'INSERT OR IGNORE INTO media_segments(object_key,chunk_no,data) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM videos WHERE id=? AND status=\'processing\')',m.object_key,index,bytes.buffer,vid);
  if(!stored.meta.changes){const same=await get(e,'SELECT 1 ok FROM media_segments WHERE object_key=? AND chunk_no=? AND data=?',m.object_key,index,bytes.buffer);if(!same)fail(409,'Conflicting upload segment or upload no longer pending')}
  return json({ok:true,index});
 }
 if(action==='complete'&&method==='POST'){
  need(u);const v=await video(e,vid,u);if(v.creator_id!==uid||v.provider!=='r2')fail(403,'Upload not permitted');if(v.status==='published')return json({ok:true,status:'published'});if(v.status!=='processing')fail(409,'Upload not pending');
  const m=await get(e,'SELECT * FROM media_uploads WHERE video_id=?',vid);if(!m||!m.mime)fail(409,'Video upload incomplete');
  const segments=await get(e,'SELECT COUNT(*) n,COALESCE(SUM(length(data)),0) bytes FROM media_segments WHERE object_key=?',m.object_key);
  if(segments.n!==Math.ceil(m.size/SEGMENT_SIZE)||segments.bytes!==m.size)fail(409,'Video upload incomplete');
  const res=await run(e,"UPDATE videos SET provider_id=?,mime=?,status='published',published_at=unixepoch() WHERE id=? AND creator_id=? AND status='processing'",m.object_key,m.mime,vid,uid);
  if(!res.meta.changes&&!(await get(e,"SELECT 1 FROM videos WHERE id=? AND creator_id=? AND status='published' AND provider_id=?",vid,uid,m.object_key)))fail(409,'Upload status changed');return json({ok:true,status:'published'});
 }
 if(action==='upload'&&method==='PUT'){
 need(u);const v=await video(e,vid,u);if(v.creator_id!==uid||v.provider!=='r2'||v.status!=='processing')fail(403,'Upload not permitted');
 if(await get(e,'SELECT 1 FROM media_uploads WHERE video_id=?',vid))fail(409,'Use the chunked upload session');
 const max=e.VIDEO_PROVIDER==='d1'?D1_VIDEO_MAX:Math.min(80,Number(e.MAX_UPLOAD_MB)||25)*1024*1024;if(Number(r.headers.get('content-length'))>max)fail(413,'File too large');
 const bytes=await bounded(r.body,max),mime=mediaMime(bytes);if(!mime)fail(415,'Use an MP4 or WebM video');
 const key=(e.VIDEO_PROVIDER==='d1'?'d1/':'videos/')+vid+'/'+id();const store=objectStore(e,key);await store.put(key,bytes,{httpMetadata:{contentType:mime}});
 const result=await run(e,"UPDATE videos SET provider_id=?,mime=?,status='published',published_at=unixepoch() WHERE id=? AND status='processing' AND creator_id=?",key,mime,vid,uid);
 if(!result.meta.changes){await store.delete(key);fail(409,'Upload already completed')}return json({ok:true,status:'published'})
 }
 if(action==='status'&&method==='GET'){need(u);let v=await video(e,vid,u);if(v.creator_id!==uid&&!isStaff(u,...moderators))fail(403,'Permission denied');if(v.provider==='stream')v=await refreshStream(e,v);return json({status:v.status,review:v.review})}
 if(action==='view'&&method==='POST'){await interactVideo(e,vid,u);const b=await body(r);const seconds=Math.floor(Number(b.seconds));if(!Number.isFinite(seconds)||seconds<3||seconds>7200)fail(400,'Watch duration must be 3 to 7200 seconds');const viewer=uid||await hash((e.VIEW_SALT||'local')+':'+ip(r)+':'+Math.floor(now()/DAY));await run(e,'INSERT INTO views(video_id,viewer,day,watched_seconds) VALUES(?,?,?,?) ON CONFLICT(video_id,viewer,day) DO UPDATE SET watched_seconds=MAX(watched_seconds,excluded.watched_seconds)',vid,viewer,Math.floor(now()/DAY),seconds);return json({ok:true})}
 if(['like','save'].includes(action)&&['PUT','DELETE'].includes(method)){need(u);const v=await interactVideo(e,vid,u),table=action==='like'?'likes':'bookmarks';if(method==='PUT'){const res=await run(e,'INSERT OR IGNORE INTO '+table+'(user_id,video_id) VALUES(?,?)',uid,vid);if(action==='like'&&res.meta.changes&&v.creator_id!==uid)await batch(e,[notify(e,v.creator_id,uid,'like',vid)])}else await run(e,'DELETE FROM '+table+' WHERE user_id=? AND video_id=?',uid,vid);return json({ok:true,count:(await get(e,'SELECT COUNT(*) n FROM '+table+' WHERE video_id=?',vid)).n})}
 if(action==='comments'&&method==='GET'){await interactVideo(e,vid,u);return json({items:await all(e,'SELECT c.id,c.body,c.parent_id,c.created_at,u.id user_id,u.username,u.name,u.avatar,u.verified FROM comments c JOIN users u ON u.id=c.user_id WHERE c.video_id=? AND c.hidden=0 AND u.status=\'active\' AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?)) ORDER BY c.created_at DESC LIMIT 100',vid,uid,uid)})}
 if(action==='comments'&&method==='POST'){need(u);await rate(e,'comment:'+uid,30);const v=await interactVideo(e,vid,u);if(!v.allow_comments)fail(403,'Comments disabled');const b=await body(r),message=required(b.body,2000),cid=id(),parent=b.parent?required(b.parent,64):null;if(parent&&!await get(e,'SELECT 1 FROM comments WHERE id=? AND video_id=? AND hidden=0',parent,vid))fail(400,'Invalid reply');const stmts=[db(e,'INSERT INTO comments(id,user_id,video_id,parent_id,body) VALUES(?,?,?,?,?)',cid,uid,vid,parent,message)];if(v.creator_id!==uid)stmts.push(notify(e,v.creator_id,uid,'comment',vid));await batch(e,stmts);return json({id:cid},201)}
 if(action==='appeal'&&method==='POST'){need(u);const v=await video(e,vid,u);if(v.creator_id!==uid||!['hidden','removed'].includes(v.status))fail(403,'Appeal unavailable');const b=await body(r);if(await get(e,"SELECT 1 FROM appeals WHERE video_id=? AND status='open'",vid))fail(409,'Appeal already submitted');await run(e,'INSERT INTO appeals(id,user_id,video_id,reason) VALUES(?,?,?,?)',id(),uid,vid,required(b.reason,2000));return json({ok:true},201)}
 if(!action&&method==='PATCH'){need(u);const v=await video(e,vid,u);if(v.creator_id!==uid)fail(403,'Permission denied');const b=await body(r);await run(e,'UPDATE videos SET title=?,description=?,allow_comments=? WHERE id=?',safe(b.title,140)||(u.language==='en'?'New video':'Video mpya'),safe(b.description,3000),b.comments===false?0:1,vid);return json({ok:true})}
 if(!action&&method==='DELETE'){need(u);const v=await video(e,vid,u);if(v.creator_id!==uid)fail(403,'Permission denied');if(v.provider_id){if(v.provider==='r2')await objectStore(e,v.provider_id).delete(v.provider_id);else await streamCall(e,'/'+encodeURIComponent(v.provider_id),{method:'DELETE'})}await run(e,'DELETE FROM videos WHERE id=?',vid);return json({ok:true})}
 }
 if(parts[1]==='comments'&&parts[2]&&method==='DELETE'){need(u);const c=await get(e,'SELECT * FROM comments WHERE id=?',parts[2]);if(!c||c.user_id!==uid)fail(404,'Comment not found');await run(e,'DELETE FROM comments WHERE id=?',c.id);return json({ok:true})}
 if(parts[1]==='users'&&parts[2]){
 const target=parts[2],action=parts[3],person=await get(e,"SELECT id,name,username,bio,avatar,verified,status,created_at FROM users WHERE id=? AND status='active'",target);if(!person)fail(404,'User not found');if(!action&&method==='GET'){
 if(u&&await get(e,'SELECT 1 FROM blocks WHERE blocker_id=? AND blocked_id=?',target,uid))fail(404,'User not found');
 return json({profile:{...person,followers:(await get(e,'SELECT COUNT(*) n FROM follows WHERE followed_id=?',target)).n,following:(await get(e,'SELECT COUNT(*) n FROM follows WHERE follower_id=?',target)).n,likes:(await get(e,"SELECT COUNT(*) n FROM likes l JOIN videos v ON v.id=l.video_id WHERE v.creator_id=? AND v.status='published'",target)).n,isFollowing:!!await get(e,'SELECT 1 FROM follows WHERE follower_id=? AND followed_id=?',uid,target),isBlocked:!!await get(e,'SELECT 1 FROM blocks WHERE blocker_id=? AND blocked_id=?',uid,target)}})
 }
 if(['follow','block'].includes(action)&&['PUT','DELETE'].includes(method)){need(u);if(target===uid)fail(400,'Cannot target your own account');const follow=action==='follow',table=follow?'follows':'blocks',col1=follow?'follower_id':'blocker_id',col2=follow?'followed_id':'blocked_id';if(method==='PUT'){if(follow&&await get(e,'SELECT 1 FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)',uid,target,target,uid))fail(403,'User blocked');const result=await run(e,`INSERT OR IGNORE INTO ${table}(${col1},${col2}) VALUES(?,?)`,uid,target);if(follow&&result.meta.changes)await batch(e,[notify(e,target,uid,'follow',uid)]);if(!follow)await run(e,'DELETE FROM follows WHERE (follower_id=? AND followed_id=?) OR (follower_id=? AND followed_id=?)',uid,target,target,uid)}else await run(e,`DELETE FROM ${table} WHERE ${col1}=? AND ${col2}=?`,uid,target);return json({ok:true})}
 }
 if(path==='/api/reports'&&method==='POST'){need(u);await rate(e,'report:'+uid,20,3600);const b=await body(r),kind=b.type,target=required(b.target,64);if(!['video','user','comment'].includes(kind))fail(400,'Invalid report type');const table={video:'videos',user:'users',comment:'comments'}[kind];if(!await get(e,'SELECT 1 FROM '+table+' WHERE id=?',target))fail(404,'Target not found');await run(e,'INSERT OR IGNORE INTO reports(id,reporter_id,target_type,target_id,reason,details) VALUES(?,?,?,?,?,?)',id(),uid,kind,target,required(b.reason,100),safe(b.details,2000));return json({ok:true},201)}
 if(path==='/api/notifications'&&method==='GET'){need(u);return json({items:await all(e,'SELECT n.*,u.name actor FROM notifications n LEFT JOIN users u ON u.id=n.actor_id WHERE n.user_id=? ORDER BY n.created_at DESC LIMIT 100',uid)})}
 if(path==='/api/notifications/read'&&method==='POST'){need(u);await run(e,'UPDATE notifications SET read_at=unixepoch() WHERE user_id=? AND read_at IS NULL',uid);return json({ok:true})}
 if(path==='/api/creator/analytics'&&method==='GET'){
 need(u);const items=await all(e,`SELECT v.id,v.title,v.status,v.published_at,(SELECT COUNT(*) FROM views WHERE video_id=v.id) views,(SELECT COALESCE(SUM(watched_seconds),0) FROM views WHERE video_id=v.id) watch_seconds,(SELECT COUNT(*) FROM likes WHERE video_id=v.id) likes,(SELECT COUNT(*) FROM comments WHERE video_id=v.id AND hidden=0) comments FROM videos v WHERE v.creator_id=? ORDER BY v.created_at DESC LIMIT 100`,uid);
 const totals=await get(e,`SELECT (SELECT COUNT(*) FROM videos WHERE creator_id=?) videos,(SELECT COUNT(*) FROM follows WHERE followed_id=?) followers,(SELECT COUNT(*) FROM views w JOIN videos v ON v.id=w.video_id WHERE v.creator_id=?) views,(SELECT COALESCE(SUM(w.watched_seconds),0) FROM views w JOIN videos v ON v.id=w.video_id WHERE v.creator_id=?) watch_seconds,(SELECT COUNT(*) FROM likes l JOIN videos v ON v.id=l.video_id WHERE v.creator_id=?) likes`,uid,uid,uid,uid,uid);return json({totals,items})
 }
 if(path==='/api/messages'&&method==='GET'){
 need(u);return json({items:await all(e,`WITH peers AS (SELECT recipient_id peer FROM direct_messages WHERE sender_id=? UNION SELECT sender_id peer FROM direct_messages WHERE recipient_id=?) SELECT u.id,u.name,u.username,(SELECT body FROM direct_messages m WHERE (m.sender_id=? AND m.recipient_id=u.id) OR (m.sender_id=u.id AND m.recipient_id=?) ORDER BY m.created_at DESC,m.id DESC LIMIT 1) last_message,(SELECT MAX(created_at) FROM direct_messages m WHERE (m.sender_id=? AND m.recipient_id=u.id) OR (m.sender_id=u.id AND m.recipient_id=?)) updated_at,(SELECT COUNT(*) FROM direct_messages m WHERE m.sender_id=u.id AND m.recipient_id=? AND m.read_at IS NULL) unread FROM peers p JOIN users u ON u.id=p.peer WHERE u.status='active' AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?)) ORDER BY updated_at DESC LIMIT 100`,uid,uid,uid,uid,uid,uid,uid,uid,uid)})
 }
 if(parts[1]==='messages'&&parts[2]&&parts[2]!=='report'){
 need(u);const peer=parts[2];if(peer===uid||!await get(e,"SELECT 1 FROM users WHERE id=? AND status='active'",peer))fail(404,'User not found');
 if(await get(e,'SELECT 1 FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)',uid,peer,peer,uid))fail(403,'Messaging unavailable');
 if(method==='GET'){const items=await all(e,'SELECT id,sender_id,recipient_id,body,created_at,read_at FROM direct_messages WHERE (sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?) ORDER BY created_at DESC,id DESC LIMIT 100',uid,peer,peer,uid);return json({items:items.reverse()})}
 if(method==='POST'){await rate(e,'dm:'+uid,25,60);if(!await get(e,'SELECT 1 FROM follows f JOIN follows g ON f.follower_id=g.followed_id AND f.followed_id=g.follower_id WHERE f.follower_id=? AND f.followed_id=?',uid,peer))fail(403,'Messages require mutual following');const b=await body(r),mid=id();await run(e,'INSERT INTO direct_messages(id,sender_id,recipient_id,body) VALUES(?,?,?,?)',mid,uid,peer,required(b.body,2000));return json({id:mid},201)}
 if(method==='PATCH'){await run(e,'UPDATE direct_messages SET read_at=unixepoch() WHERE sender_id=? AND recipient_id=? AND read_at IS NULL',peer,uid);return json({ok:true})}
 }
 if(path==='/api/messages/report'&&method==='POST'){
 need(u);await rate(e,'dm-report:'+uid,10,3600);const b=await body(r),mid=required(b.id,64);if(!await get(e,'SELECT 1 FROM direct_messages WHERE id=? AND recipient_id=?',mid,uid))fail(404,'Message not found');await run(e,'INSERT OR IGNORE INTO message_reports(id,reporter_id,message_id,reason) VALUES(?,?,?,?)',id(),uid,mid,required(b.reason,1000));return json({ok:true},201)
 }
 if(path==='/api/verification'&&method==='POST'){need(u);const b=await body(r);if(u.verified||await get(e,"SELECT 1 FROM verification_requests WHERE user_id=? AND status='open'",uid))fail(409,'Already verified or pending');await run(e,'INSERT INTO verification_requests(id,user_id,details) VALUES(?,?,?)',id(),uid,required(b.details,2000));return json({ok:true},201)}
 if(parts[1]==='admin')return admin(r,e,u,parts.slice(2),url);
 fail(404,'Not found')
}
async function admin(r,e,u,parts,url){
 permit(u,...STAFF);const [section,target,action]=parts,method=r.method,offset=Math.max(0,Math.min(100000,Number.parseInt(url.searchParams.get('offset')||'0')||0));
 if(section==='overview'&&method==='GET'){
 const metrics=await get(e,`SELECT (SELECT COUNT(*) FROM users) users,(SELECT COUNT(*) FROM users WHERE status='active') active,(SELECT COUNT(*) FROM videos WHERE status='published') videos,(SELECT COUNT(*) FROM views) views,(SELECT COUNT(*) FROM likes) likes,(SELECT COUNT(*) FROM comments WHERE hidden=0) comments,(SELECT COUNT(*) FROM reports WHERE status='open') reports,(SELECT COUNT(*) FROM videos WHERE status='published' AND review='pending') pending,(SELECT COUNT(*) FROM users WHERE created_at>=unixepoch()-86400) new_users`);
 return json({metrics,days:await all(e,'SELECT day,COUNT(*) views,SUM(watched_seconds) watch FROM views GROUP BY day ORDER BY day DESC LIMIT 14')})
 }
 if(section==='programmes'&&method==='GET'){
 permit(u,...managers);
 return json({items:await all(e,`SELECT p.*,v.title video_title,v.status FROM programmes p JOIN videos v ON v.id=p.video_id ORDER BY p.starts_at DESC LIMIT 51 OFFSET ?`,offset)})
 }
 if(section==='programmes'&&method==='POST'){
 permit(u,...managers);const b=await body(r),videoId=required(b.videoId,64),title=required(b.title,140),start=Number(b.startsAt),end=Number(b.endsAt);
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<now()-60||start>now()+90*DAY||end-start<60||end-start>6*3600)fail(400,'Choose a future programme of 1 minute to 6 hours');
 const v=await get(e,`SELECT v.id FROM videos v JOIN users u ON u.id=v.creator_id WHERE v.id=? AND ${visible}`,videoId);if(!v)fail(404,'Choose a published video');
 const pid=id();const [inserted]=await batch(e,[db(e,"INSERT INTO programmes(id,video_id,title,starts_at,ends_at,created_by) SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM programmes WHERE cancelled=0 AND starts_at<? AND ends_at>?) AND EXISTS(SELECT 1 FROM videos v JOIN users u ON u.id=v.creator_id WHERE v.id=? AND v.status='published' AND u.status='active')",pid,videoId,title,start,end,u.id,end,start,videoId),db(e,'INSERT INTO audit(id,actor_id,action,target_type,target_id,reason) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM programmes WHERE id=?)',id(),u.id,'schedule','programme',pid,'Added published video to guide',pid)]);
 if(!inserted.meta.changes)fail(409,'Programme overlaps an existing slot or video is unavailable');return json({id:pid},201)
 }
 if(section==='programmes'&&target&&method==='PATCH'){
 permit(u,...managers);const b=await body(r);if(b.action!=='cancel')fail(400,'Invalid action');const reason=required(b.reason,1000),p=await get(e,'SELECT id FROM programmes WHERE id=? AND cancelled=0',target);if(!p)fail(404,'Programme not found');
 await batch(e,[db(e,'UPDATE programmes SET cancelled=1 WHERE id=?',target),audit(e,u,'cancel','programme',target,reason)]);return json({ok:true})
 }
 if(section==='videos'&&method==='GET'){permit(u,...moderators,'content_manager');let query="SELECT v.id,v.title,v.status,v.review,v.featured,v.provider,v.creator_id,u.username,v.created_at,v.category_id FROM videos v JOIN users u ON u.id=v.creator_id";let args=[];if(url.searchParams.get('pending')==='1'){query+=" WHERE v.review='pending' AND v.status='published'"}return json({items:await all(e,query+' ORDER BY v.created_at DESC LIMIT 51 OFFSET ?',...args,offset)})}
 if(section==='videos'&&target&&method==='PATCH'){
 const b=await body(r),a=b.action,reason=required(b.reason,1000);
 if(a==='feature'||a==='unfeature')permit(u,...managers);else permit(u,...moderators);
 const v=await video(e,target,u,true);let statement;
 if(a==='approve'&&v.status==='published')statement=db(e,"UPDATE videos SET review='approved' WHERE id=?",target);
 else if(a==='hide'||a==='remove'){if(!['published','hidden','removed'].includes(v.status))fail(400,'Video not processed');statement=db(e,"UPDATE videos SET status=?,review='actioned' WHERE id=?",a==='hide'?'hidden':'removed',target)}
 else if(a==='restore'&&['hidden','removed'].includes(v.status)&&v.provider_id)statement=db(e,"UPDATE videos SET status='published',review='approved' WHERE id=?",target);
 else if(['feature','unfeature'].includes(a))statement=db(e,'UPDATE videos SET featured=? WHERE id=?',a==='feature'?1:0,target);else fail(400,'Invalid action');
 await batch(e,[statement,audit(e,u,a,'video',target,reason),notify(e,v.creator_id,u.id,'moderation',target,a+': '+reason)]);return json({ok:true})
 }
 if(section==='users'&&method==='GET'){
 permit(u,...admins,'support');const q=safe(url.searchParams.get('q'),254),filter=safe(url.searchParams.get('status'),20);let sql='SELECT id,email,username,name,role,status,verified,created_at FROM users WHERE 1=1',args=[];
 if(q){sql+=' AND (instr(lower(email),lower(?))>0 OR instr(lower(username),lower(?))>0 OR instr(lower(name),lower(?))>0)';args.push(q,q,q)}
 if(['active','suspended','banned'].includes(filter)){sql+=' AND status=?';args.push(filter)}
 return json({items:await all(e,sql+' ORDER BY created_at DESC,id DESC LIMIT 51 OFFSET ?',...args,offset)})
 }

 if(section==='users'&&target&&method==='PATCH'){permit(u,...admins);const b=await body(r),person=await get(e,'SELECT * FROM users WHERE id=?',target);if(!person)fail(404,'User not found');if(target===u.id||person.role==='super_admin'||(u.role!=='super_admin'&&person.role!=='user'))fail(403,'Protected account');const reason=required(b.reason,1000),a=b.action;let statement;
 if(a==='delete'){
  permit(u,'super_admin');if(person.role!=='user'||person.status!=='banned')fail(409,'Only a banned ordinary user may be permanently deleted');
  if(b.confirmUsername!==person.username)fail(400,'Type the exact username to confirm deletion');
  await rate(e,'admin-delete-reauth:'+u.id,5,900);
  if(typeof b.password!=='string'||b.password.length>128||!equal(u.password_hash,await password(b.password,u.password_hash.split(':')[0])))fail(403,'Invalid administrator password');
  // D1 rows cascade transactionally; external media require an independently
  // reviewed provider-specific erasure workflow, never partial deletion.
  const external=await get(e,"SELECT 1 FROM videos WHERE creator_id=? AND provider_id IS NOT NULL AND (provider<>'r2' OR (provider_id NOT LIKE 'd1/%' AND provider_id NOT LIKE 'd1v2/%'))",target);
  if(external)fail(409,'External media requires approved storage deletion workflow');
  const guard="EXISTS(SELECT 1 FROM users WHERE id=? AND role='user' AND status='banned') AND NOT EXISTS(SELECT 1 FROM videos WHERE creator_id=? AND provider_id IS NOT NULL AND (provider<>'r2' OR (provider_id NOT LIKE 'd1/%' AND provider_id NOT LIKE 'd1v2/%'))) AND EXISTS(SELECT 1 FROM users a JOIN sessions s ON s.user_id=a.id WHERE a.id=? AND a.role='super_admin' AND a.status='active' AND s.token_hash=? AND s.expires_at>unixepoch())";
  const authGuard=[target,target,u.id,await hash(sessionToken(r))];
  const stmts=[
   db(e,"UPDATE reports SET resolved_by=NULL WHERE resolved_by=? AND "+guard,target,...authGuard),
   db(e,"DELETE FROM views WHERE viewer=? AND "+guard,target,...authGuard),
   db(e,"INSERT INTO audit(id,actor_id,action,target_type,target_id,reason) SELECT ?,?,?,?,?,? WHERE "+guard,id(),u.id,'delete','user',target,reason,...authGuard),
   db(e,"DELETE FROM users WHERE id=? AND "+guard,target,...authGuard)
  ];
  const result=await batch(e,stmts);if(!result.at(-1).meta.changes)fail(409,'Account or storage changed; re-check before deleting');
  return json({ok:true,deleted:true})
 }

 if(['active','suspended','banned'].includes(a))statement=db(e,'UPDATE users SET status=? WHERE id=?',a,target);
 else if(['verify','unverify'].includes(a))statement=db(e,'UPDATE users SET verified=? WHERE id=?',a==='verify'?1:0,target);
 else if(a==='role'){permit(u,'super_admin');if(!['user',...STAFF.filter(r=>r!=='super_admin')].includes(b.role))fail(400,'Invalid role');statement=db(e,'UPDATE users SET role=? WHERE id=?',b.role,target)}else fail(400,'Invalid action');
 const stmts=[statement,audit(e,u,a,'user',target,reason)];if(['suspended','banned','role'].includes(a))stmts.push(db(e,'DELETE FROM sessions WHERE user_id=?',target));await batch(e,stmts);return json({ok:true})
 }
 if(section==='reports'&&method==='GET'){permit(u,...moderators);return json({items:await all(e,'SELECT r.*,u.username reporter FROM reports r JOIN users u ON u.id=r.reporter_id ORDER BY (r.status=\'open\') DESC,r.created_at DESC LIMIT 51 OFFSET ?',offset)})}
 if(section==='reports'&&target&&method==='PATCH'){permit(u,...moderators);const b=await body(r),status=b.status;if(!['resolved','dismissed'].includes(status))fail(400,'Invalid status');const reason=required(b.reason,1000);if(!await get(e,'SELECT 1 FROM reports WHERE id=?',target))fail(404,'Report not found');await batch(e,[db(e,'UPDATE reports SET status=?,resolution=?,resolved_by=?,resolved_at=unixepoch() WHERE id=?',status,reason,u.id,target),audit(e,u,status,'report',target,reason)]);return json({ok:true})}
 if(section==='comments'&&method==='GET'){permit(u,...moderators);return json({items:await all(e,'SELECT c.id,c.body,c.hidden,c.video_id,u.username,c.created_at FROM comments c JOIN users u ON u.id=c.user_id ORDER BY c.created_at DESC LIMIT 51 OFFSET ?',offset)})}
 if(section==='comments'&&target&&method==='PATCH'){permit(u,...moderators);const b=await body(r);if(!await get(e,'SELECT 1 FROM comments WHERE id=?',target))fail(404,'Comment not found');if(!['hide','restore'].includes(b.action))fail(400,'Invalid action');await batch(e,[db(e,'UPDATE comments SET hidden=? WHERE id=?',b.action==='hide'?1:0,target),audit(e,u,b.action,'comment',target,required(b.reason,1000))]);return json({ok:true})}
 if(section==='categories'&&method==='GET'){permit(u,...managers);return json({items:await all(e,'SELECT * FROM categories ORDER BY position,id')})}
 if(section==='categories'&&method==='POST'){permit(u,...managers);const b=await body(r),slug=required(b.id,60).toLowerCase();if(!/^[a-z0-9-]+$/.test(slug))fail(400,'Invalid category ID');await batch(e,[db(e,'INSERT INTO categories(id,sw,en,active,position) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET sw=excluded.sw,en=excluded.en,active=excluded.active,position=excluded.position',slug,required(b.sw,80),required(b.en,80),b.active===false?0:1,Math.max(0,Math.min(10000,Math.floor(Number(b.position)||0)))),audit(e,u,'upsert','category',slug,'Category updated')]);return json({ok:true})}
 if(section==='appeals'&&method==='GET'){permit(u,...moderators);return json({items:await all(e,'SELECT a.*,v.title,u.username FROM appeals a JOIN videos v ON v.id=a.video_id JOIN users u ON u.id=a.user_id ORDER BY (a.status=\'open\') DESC,a.created_at DESC LIMIT 51 OFFSET ?',offset)})}
 if(section==='appeals'&&target&&method==='PATCH'){permit(u,...moderators);const b=await body(r),a=await get(e,"SELECT * FROM appeals WHERE id=? AND status='open'",target);if(!a)fail(404,'Appeal not found');if(!['accepted','rejected'].includes(b.status))fail(400,'Invalid decision');const reason=required(b.reason,1000);const stmts=[db(e,'UPDATE appeals SET status=?,decision=? WHERE id=?',b.status,reason,target),audit(e,u,b.status,'appeal',target,reason),notify(e,a.user_id,u.id,'appeal',a.video_id,b.status+': '+reason)];if(b.status==='accepted')stmts.push(db(e,"UPDATE videos SET status='published',review='approved' WHERE id=? AND status IN ('hidden','removed') AND provider_id IS NOT NULL",a.video_id));await batch(e,stmts);return json({ok:true})}
 if(section==='verifications'&&method==='GET'){permit(u,...admins);return json({items:await all(e,'SELECT v.*,u.username FROM verification_requests v JOIN users u ON u.id=v.user_id ORDER BY (v.status=\'open\') DESC,v.created_at DESC LIMIT 51 OFFSET ?',offset)})}
 if(section==='verifications'&&target&&method==='PATCH'){permit(u,...admins);const b=await body(r),v=await get(e,"SELECT * FROM verification_requests WHERE id=? AND status='open'",target);if(!v)fail(404,'Request not found');if(!['approved','rejected'].includes(b.status))fail(400,'Invalid status');const reason=required(b.reason,1000),stmts=[db(e,'UPDATE verification_requests SET status=? WHERE id=?',b.status,target),audit(e,u,b.status,'verification',target,reason),notify(e,v.user_id,u.id,'verification',null,b.status+': '+reason)];if(b.status==='approved')stmts.push(db(e,'UPDATE users SET verified=1 WHERE id=?',v.user_id));await batch(e,stmts);return json({ok:true})}
 if(section==='message-reports'&&method==='GET'){permit(u,...moderators);return json({items:await all(e,'SELECT r.id,r.reason,r.status,r.created_at,m.body,m.sender_id,u.username sender,r.reporter_id FROM message_reports r JOIN direct_messages m ON m.id=r.message_id JOIN users u ON u.id=m.sender_id ORDER BY (r.status=\'open\') DESC,r.created_at DESC LIMIT 51 OFFSET ?',offset)})}
 if(section==='message-reports'&&target&&method==='PATCH'){permit(u,...moderators);const b=await body(r);if(!['resolved','dismissed'].includes(b.status))fail(400,'Invalid status');if(!await get(e,'SELECT 1 FROM message_reports WHERE id=?',target))fail(404,'Report not found');await batch(e,[db(e,'UPDATE message_reports SET status=? WHERE id=?',b.status,target),audit(e,u,b.status,'message_report',target,required(b.reason,1000))]);return json({ok:true})}
 if(section==='audit'&&method==='GET'){permit(u,...admins);return json({items:await all(e,'SELECT a.*,u.username actor FROM audit a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 51 OFFSET ?',offset)})}
 if(section==='settings'&&method==='GET'){permit(u,...admins);return json({items:await all(e,'SELECT * FROM settings ORDER BY key')})}
 if(section==='settings'&&method==='POST'){permit(u,...admins);const b=await body(r),key=b.key,value=key==='uploads_enabled'?(b.value===true||b.value==='true'?'true':'false'):safe(b.value,500);if(!['uploads_enabled','announcement'].includes(key))fail(400,'Invalid setting');await batch(e,[db(e,'UPDATE settings SET value=? WHERE key=?',value,key),audit(e,u,'update','setting',key,'Setting changed')]);return json({ok:true})}
 fail(404,'Admin route not found')
}
export default {
 async fetch(r,e){try{const url=new URL(r.url);if(url.pathname.startsWith('/api/'))return await route(r,e);const response=await e.ASSETS.fetch(r);const h=new Headers(response.headers);h.set('X-Content-Type-Options','nosniff');h.set('Referrer-Policy','strict-origin-when-cross-origin');h.set('X-Frame-Options','DENY');h.set('Permissions-Policy','camera=(self), microphone=(self), geolocation=()');h.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; frame-src https://*.cloudflarestream.com; connect-src 'self' https://upload.videodelivery.net https://*.cloudflarestream.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");return new Response(response.body,{status:response.status,headers:h})}catch(err){if(!err.status)console.error(err);return json({error:err.status?err.message:'Unexpected server error'},err.status||500)}},
 async scheduled(event,e){await run(e,"DELETE FROM videos WHERE status='processing' AND id IN (SELECT video_id FROM media_uploads WHERE created_at<unixepoch()-86400)");await run(e,"DELETE FROM media_objects WHERE created_at<unixepoch()-3600 AND EXISTS(SELECT 1 FROM videos WHERE videos.id=media_objects.video_id AND status='processing')");await run(e,'DELETE FROM owner_bootstrap_claims WHERE expires_at<?',now());await run(e,'DELETE FROM sessions WHERE expires_at<?',now());await run(e,'DELETE FROM rate_limits WHERE window<?',now()-2*DAY);if(streamConfigured(e)){for(const v of await all(e,"SELECT * FROM videos WHERE provider='stream' AND status='processing' ORDER BY created_at LIMIT 30")){try{await refreshStream(e,v)}catch(err){console.error('Stream sync',v.id,err.message)}}}}
};
