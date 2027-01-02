import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const origin=process.env.LIVE_URL||'https://almukhbity-tv.tidatzacademy.workers.dev';
let token='',videoId='';
const username='smoke_'+crypto.randomUUID().replaceAll('-','').slice(0,16),password=crypto.randomUUID();
async function call(path,method='GET',data,authenticated=true){
 const headers={'X-Almukhbity-Client':'native',...(token&&authenticated?{Authorization:'Bearer '+token}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})};
 const response=await fetch(origin+'/api'+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data),redirect:'error'});
 if(!response.ok)throw Error(method+' '+path+' failed: '+response.status+' '+(await response.text()).slice(0,300));
 return response.json();
}
try{
 assert.equal((await call('/health')).database,true);
 let config;for(let attempt=0;attempt<12;attempt++){try{config=await call('/config');if(config.chunkUpload===true&&config.avatarUpload===true&&config.posterUpload===true&&config.appRelease==='1.2.3'&&config.maxUploadBytes===200_000_000)break}catch(e){if(attempt===11)throw e}if(attempt<11)await new Promise(r=>setTimeout(r,5000))}
 assert.equal(config?.provider,'d1');assert.equal(config?.avatarUpload,true,'Profile photo revision did not propagate');assert.equal(config?.chunkUpload,true,'New Worker revision did not propagate in time');
 assert.equal(config.maxUploadBytes,200_000_000,'200 MB upload cap must be live');
 assert.equal(config.appRelease,'1.2.3','Exact release marker must be live');
 assert.equal(config.posterUpload,true,'WebP poster route must be live');
 assert.ok(Array.isArray((await call('/programmes')).items),'Programme guide must be live');
 const guestClaim=await fetch(origin+'/api/owner-claim',{headers:{'X-Almukhbity-Client':'native'},redirect:'error'});
 assert.equal(guestClaim.status,401);
 const guestAdmin=await fetch(origin+'/api/admin/users',{headers:{'X-Almukhbity-Client':'native'},redirect:'error'});
 assert.equal(guestAdmin.status,401);
 assert.ok(config.storageRemainingBytes>=2*1024*1024,'Need 2 MiB free to verify live chunked media');
 const registration=await call('/auth/register','POST',{username,email:username+'@example.invalid',name:'Temporary system test',password},false);
 token=registration.token;assert.ok(token);
 token=(await call('/auth/login','POST',{email:username+'@example.invalid',password},false)).token;
 const oversize=await fetch(origin+'/api/videos',{method:'POST',headers:{'X-Almukhbity-Client':'native','Authorization':'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({size:200_000_001,rights:true})});
 assert.equal(oversize.status,413,'Oversized upload should be rejected by the live server');
 console.log('Live per-video cap confirmed: 200 MB');

 const deniedAdmin=await fetch(origin+'/api/admin/users',{headers:{'X-Almukhbity-Client':'native',Authorization:'Bearer '+token},redirect:'error'});assert.equal(deniedAdmin.status,403);
 const photo=Buffer.from('UklGRiwAAABXRUJQVlA4ICAAAABQAQCdASoMAAwAAgA2JQBOgC6gAP7wUtNFri5shvAAAA==','base64');
 const photoResponse=await fetch(origin+'/api/me/avatar',{method:'PUT',headers:{'X-Almukhbity-Client':'native',Authorization:'Bearer '+token,'Content-Type':'image/webp'},body:photo,redirect:'error'});
 assert.equal(photoResponse.status,200);const savedPhoto=(await photoResponse.json()).user.avatar;assert.match(savedPhoto,/^\/api\/avatars\//);
 const avatar=await fetch(origin+savedPhoto);assert.equal(avatar.status,200);assert.deepEqual(Buffer.from(await avatar.arrayBuffer()),photo);
 console.log('Live verified: profile photo save and retrieval.');
 // Original silent short clip, padded with a valid ISO-BMFF free box for cross-segment and size verification.
 const source=Buffer.from('AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAOBbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAAfQAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAqx0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAAfQAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAEAAAABgAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAH0AAAIAAABAAAAAAIkbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAwAAAAGABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABz21pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAY9zdGJsAAAAv3N0c2QAAAAAAAAAAQAAAK9hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAEAAYABIAAAASAAAAAAAAAABFUxhdmM2MS4xOS4xMDEgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANWF2Y0MBZAAK/+EAGGdkAAqs2UQ2wEQAAAMABAAAAwBgPEiWWAEABmjr48siwP34+AAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAAyIAAAAAAAAAAYc3R0cwAAAAAAAAABAAAABgAABAAAAAAUc3RzcwAAAAAAAAABAAAAAQAAAEBjdHRzAAAAAAAAAAYAAAABAAAIAAAAAAEAABQAAAAAAQAACAAAAAABAAAAAAAAAAEAAAQAAAAAAQAACAAAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAYAAAABAAAALHN0c3oAAAAAAAAAAAAAAAYAAALbAAAADwAAAAwAAAAMAAAADAAAABQAAAAUc3RjbwAAAAAAAAABAAADsQAAAGF1ZHRhAAAAWW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALGlsc3QAAAAkqXRvbwAAABxkYXRhAAAAAQAAAABMYXZmNjEuNy4xMDMAAAAIZnJlZQAAAyptZGF0AAACrgYF//+q3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NCByMzEwOCAzMWUxOWY5IC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyMyAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTEgcmVmPTMgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MzoweDExMyBtZT1oZXggc3VibWU9NyBwc3k9MSBwc3lfcmQ9MS4wMDowLjAwIG1peGVkX3JlZj0xIG1lX3JhbmdlPTE2IGNocm9tYV9tZT0xIHRyZWxsaXM9MSA4eDhkY3Q9MSBjcW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0tMiB0aHJlYWRzPTMgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0zIGJfcHlyYW1pZD0yIGJfYWRhcHQ9MSBiX2JpYXM9MCBkaXJlY3Q9MSB3ZWlnaHRiPTEgb3Blbl9nb3A9MCB3ZWlnaHRwPTIga2V5aW50PTI1MCBrZXlpbnRfbWluPTEyIHNjZW5lY3V0PTQwIGludHJhX3JlZnJlc2g9MCByY19sb29rYWhlYWQ9NDAgcmM9Y3JmIG1idHJlZT0xIGNyZj0yMy4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTE6MS4wMACAAAAAJWWIhAA///73aJ8Cm15hqoDklcUjrO6CviqTy2WCsRWgiEDAIdEAAAALQZokbEN//qeEqYAAAAAIQZ5CeIb/Au8AAAAIAZ5hdEM/A1YAAAAIAZ5jakM/A1cAAAAQQZplSahBaJlMCGf//p4R+w==','base64'),padding=Buffer.alloc(1024*1024+128);
 padding.writeUInt32BE(padding.length,0);padding.write('free',4);const bytes=Buffer.concat([source,padding]);
 const intent=await call('/videos','POST',{size:bytes.length,rights:true,title:'Temporary system QA — removed automatically'});videoId=intent.id;
 assert.equal(intent.chunkUpload,true);
 const poster=await fetch(origin+'/api/videos/'+videoId+'/poster',{method:'PUT',headers:{'X-Almukhbity-Client':'native',Authorization:'Bearer '+token,'Content-Type':'image/webp'},body:photo,redirect:'error'});assert.equal(poster.status,200);

 const block=intent.chunkBytes;
 const total=Math.ceil(bytes.length/block);
 for(let first=0;first<total;first+=3){await Promise.all(Array.from({length:Math.min(3,total-first)},async(_,j)=>{
  const index=first+j,offset=index*block;const upload=await fetch(origin+intent.uploadUrl+'/'+index,{method:'PUT',headers:{'X-Almukhbity-Client':'native',Authorization:'Bearer '+token,'Content-Type':'application/octet-stream'},body:bytes.subarray(offset,offset+block),redirect:'error'});
  if(!upload.ok)throw Error('Chunk '+index+': '+upload.status+' '+(await upload.text()).slice(0,300));
 }))}
 const duplicate=await fetch(origin+intent.uploadUrl+'/0',{method:'PUT',headers:{'X-Almukhbity-Client':'native',Authorization:'Bearer '+token,'Content-Type':'application/octet-stream'},body:bytes.subarray(0,block),redirect:'error'});assert.equal(duplicate.status,200);
 const altered=Buffer.from(bytes.subarray(0,block));altered[altered.length-1]^=1;
 const conflict=await fetch(origin+intent.uploadUrl+'/0',{method:'PUT',headers:{'X-Almukhbity-Client':'native',Authorization:'Bearer '+token,'Content-Type':'application/octet-stream'},body:altered,redirect:'error'});assert.equal(conflict.status,409);
 assert.equal((await call('/videos/'+videoId+'/complete','POST',{})).status,'published');
 const image=await fetch(origin+'/api/posters/'+videoId);assert.equal(image.status,200);assert.equal(image.headers.get('Content-Type'),'image/webp');assert.deepEqual(Buffer.from(await image.arrayBuffer()),photo);

 const playback=await call('/videos/'+videoId+'/play');assert.equal(playback.provider,'d1');
 const response=await fetch(origin+playback.url,{headers:{Range:'bytes='+(block-12)+'-'+(block+31)}});
 assert.equal(response.status,206);assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes.subarray(block-12,block+32));
 const full=await fetch(origin+playback.url);assert.equal(full.status,200);assert.deepEqual(Buffer.from(await full.arrayBuffer()),bytes);
 console.log('Live verified: registration, login, admin denial for ordinary account, release marker, programme guide, WebP poster, >1 MiB chunked video, duplicate conflict, full and cross-segment range playback.');
}finally{
 if(token){
  if(videoId)await call('/videos/'+videoId,'DELETE').catch(e=>console.warn('Video cleanup: '+e.message));
  await call('/me','DELETE',{password});if(videoId){const check=await fetch(origin+'/api/videos/'+videoId);assert.equal(check.status,404,'Synthetic video must be cleaned up')}console.log('Temporary test account and temporary media cleaned up.');
 }
}
