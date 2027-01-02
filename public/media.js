// Device-local conversion. No media is sent to a third-party converter.
export const MAX_VIDEO_BYTES=200_000_000;
export const WEB_VIDEO_BITRATE=1_500_000;
export function optimizedVideoBudget(seconds,remaining=MAX_VIDEO_BYTES){
 return Math.max(0,Math.min(remaining,MAX_VIDEO_BYTES,Math.ceil(seconds*WEB_VIDEO_BITRATE/8*1.12+65536)));
}
// Passthrough only for already compact web-ready clips. MP4 needs its metadata
// before media data, including fragmented MediaRecorder output.
export function mp4FastStart(bytes){
 const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 for(let off=0;off+8<=bytes.length;){
  let size=dv.getUint32(off),header=8;const kind=String.fromCharCode(...bytes.subarray(off+4,off+8));
  if(size===1){if(off+16>bytes.length)return false;const big=dv.getBigUint64(off+8);if(big>BigInt(Number.MAX_SAFE_INTEGER))return false;size=Number(big);header=16;}
  if(size===0||size<header)return false;
  if(kind==='mdat')return false;
  if(kind==='moov')return off+size<=bytes.length;
  if(off+size>bytes.length)return false;off+=size;
 }
 return false;
}
async function canvasImage(canvas,maxBytes){
 for(const mime of ['image/webp','image/jpeg']){
  for(const quality of [.82,.68,.5,.36]){
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,quality));
   if(blob&&blob.type===mime&&blob.size>0&&blob.size<=maxBytes)return blob;
  }
 }
 throw Error('Could not prepare compressed web image');
}
function imageCanvas(w,h,max){
 const ratio=Math.min(1,max/Math.max(w,h)),canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(w*ratio));canvas.height=Math.max(1,Math.round(h*ratio));
 return canvas;
}
export async function preparePhoto(file,{max=384,maxBytes=128*1024}={}){
 if(!file||!file.size)throw Error('Choose a photo first');
 const url=URL.createObjectURL(file),im=new Image();
 try{im.src=url;await im.decode();const c=imageCanvas(im.naturalWidth,im.naturalHeight,max),ctx=c.getContext('2d',{alpha:false});ctx.drawImage(im,0,0,c.width,c.height);return await canvasImage(c,maxBytes)}
 finally{URL.revokeObjectURL(url)}
}
export async function preparePoster(file,lang='sw'){
 const {player,close}=playerFor(file);
 try{await waitForFrame(player,lang);validateFrame({width:player.videoWidth,height:player.videoHeight,duration:player.duration},lang);
 const c=imageCanvas(player.videoWidth,player.videoHeight,480);c.getContext('2d',{alpha:false}).drawImage(player,0,0,c.width,c.height);return await canvasImage(c,96*1024)}
 finally{close()}
}
const message=(lang,sw,en)=>lang==='sw'?sw:en;
const error=(lang,sw,en)=>Error(message(lang,sw,en));
const sizeError=lang=>Object.assign(error(lang,'Video iliyobanwa bado ni kubwa kuliko kikomo.','The compressed video still exceeds the upload limit.'),{code:'VIDEO_SIZE'});

export function uploadBudget(config={}){
 const limit=Math.min(MAX_VIDEO_BYTES,Number(config.maxUploadBytes)||(Number(config.maxUploadMb)||200)*1_000_000);
 return Math.max(0,Math.min(limit,config.chunkUpload?Number(config.storageRemainingBytes)||0:config.provider==='stream'?190_000_000:limit));
}
// Call synchronously from the user's upload gesture; Safari requires this for audio capture.
export function openConversionAudio(){
 try{
  const C=globalThis.AudioContext||globalThis.webkitAudioContext;
  if(!C)return null;
  const context=new C();context.resume().catch(()=>{});return context;
 }catch{return null}
}
function waitForFrame(video,lang,timeout=20000){
 return new Promise((resolve,reject)=>{
  let finished=false;
  const finish=err=>{if(finished)return;finished=true;clearTimeout(timer);video.removeEventListener('loadeddata',loaded);video.removeEventListener('error',failed);err?reject(err):resolve()};
  const loaded=()=>finish(),failed=()=>finish(error(lang,'Kifaa hiki hakiwezi kusoma aina hii ya video. Tumia app ya Android au MP4/H.264.','This device cannot decode this video format. Try the Android app or MP4/H.264.'));
  const timer=setTimeout(()=>finish(error(lang,'Video haijafunguka.','Video could not be opened.')),timeout);
  video.addEventListener('loadeddata',loaded);video.addEventListener('error',failed);if(video.readyState>=2)loaded();else video.load();
 });
}
function playerFor(file){
 const player=document.createElement('video'),url=URL.createObjectURL(file);
 player.preload='auto';player.muted=true;player.playsInline=true;player.src=url;
 return {player,close:()=>{player.pause();player.removeAttribute('src');player.load();URL.revokeObjectURL(url)}};
}
export async function inspectVideo(file,lang='sw'){
 const {player,close}=playerFor(file);
 try{await waitForFrame(player,lang);return {width:player.videoWidth,height:player.videoHeight,duration:player.duration}}
 finally{close()}
}
function validateFrame(v,lang){
 if(v.width<=0||v.height<=0)throw error(lang,'Faili halina picha ya video inayoweza kuchezwa. Chagua video nyingine.','This file has no playable video image. Choose another video.');
 if(!Number.isFinite(v.duration)||v.duration<=0)throw error(lang,'Muda wa video haujulikani.','Video duration is unavailable.');
}
async function format(file){
 const first=await file.slice(0,Math.min(file.size,2*1048576)).arrayBuffer();
 const head=new Uint8Array(first);
 const mp4=head.length>12&&String.fromCharCode(...head.slice(4,8))==='ftyp';
 const webm=head.length>4&&head[0]===0x1a&&head[1]===0x45&&head[2]===0xdf&&head[3]===0xa3;
 if(!mp4)return webm?'video/webm':null;
 // An MP4 container can carry HEVC or AV1, which may not play on other devices.
 const decoder=new TextDecoder('iso-8859-1');
 const markers=decoder.decode(first)+(file.size>head.length?decoder.decode(await file.slice(-2*1048576).arrayBuffer()):'');
 if(/\.mov$/i.test(file.name)||file.type==='video/quicktime'||!/(avc1|avc3)/.test(markers)||/(hvc1|hev1|av01|vp09)/.test(markers))return null;
 return 'video/mp4';
}
// MediaRecorder WebM commonly uses an unknown Segment length and omits Duration.
// Add the duration to Info without rebuilding the video payload (no extra media copy).
function readElement(bytes,offset){
 if(offset>=bytes.length)return null;
 let idLen=1,mask=128;while(idLen<=4&&!(bytes[offset]&mask)){idLen++;mask>>=1}
 if(idLen>4||offset+idLen>=bytes.length)return null;
 let id=0;for(let i=0;i<idLen;i++)id=id*256+bytes[offset+i];
 const sz=offset+idLen;let n=1,m=128;while(n<=8&&!(bytes[sz]&m)){n++;m>>=1}
 if(n>8||sz+n>bytes.length)return null;
 let size=BigInt(bytes[sz]&(m-1));for(let i=1;i<n;i++)size=size*256n+BigInt(bytes[sz+i]);
 const unknown=size===(1n<<BigInt(n*7))-1n;const start=sz+n;
 if(!unknown&&size>BigInt(Number.MAX_SAFE_INTEGER))return null;
 return {id,offset,sz,start,unknown,size:unknown?Infinity:Number(size),end:unknown?Infinity:start+Number(size)};
}
function sizeBytes(size){
 let n=1;while(BigInt(size)>=(1n<<BigInt(n*7))-1n)n++;
 let v=BigInt(size)|(1n<<BigInt(n*7));const b=new Uint8Array(n);
 for(let i=n-1;i>=0;i--){b[i]=Number(v&255n);v>>=8n}return b;
}
async function repairWebmDuration(blob,seconds){
 const head=new Uint8Array(await blob.slice(0,1024*1024).arrayBuffer());
 const ebml=readElement(head,0);if(!ebml||ebml.id!==0x1a45dfa3)return blob;
 const segment=readElement(head,ebml.end);
 if(!segment||segment.id!==0x18538067||!segment.unknown)return blob;
 let info=null;
 for(let p=segment.start;p<head.length;){
  const e=readElement(head,p);if(!e||!Number.isFinite(e.end)||e.end>head.length)break;
  if(e.id===0x114d9b74)return blob; // SeekHead offsets must not be shifted.
  if(e.id===0x1549a966){info=e;break}p=e.end;
 }
 if(!info)return blob;
 let scale=1000000;
 for(let p=info.start;p<info.end;){const e=readElement(head,p);if(!e||e.end>info.end||!Number.isFinite(e.end))return blob;
  if(e.id===0x4489)return blob;
  if(e.id===0x2ad7b1){scale=0;for(let i=e.start;i<e.end;i++)scale=scale*256+head[i]}p=e.end;
 }
 if(!scale)return blob;
 const duration=new Uint8Array(11);duration.set([0x44,0x89,0x88]);new DataView(duration.buffer).setFloat64(3,seconds*1e9/scale);
 return new Blob([blob.slice(0,info.sz),sizeBytes(info.size+duration.length),blob.slice(info.start,info.end),duration,blob.slice(info.end)],{type:'video/webm'});
}
export async function prepareVideo(file,options={}){
 try{return await prepareAttempt(file,options)}
 catch(err){
  if(err?.code!=='VIDEO_SIZE')throw err;
  options.onProgress?.(0);
  return prepareAttempt(file,{...options,audioContext:openConversionAudio(),forceConversion:true,bitrateScale:.55});
 }
}
async function prepareAttempt(file,{remaining=MAX_VIDEO_BYTES,lang='sw',onProgress=()=>{},audioContext=null,forceConversion=false,bitrateScale=1}={}){

 const budget=Math.min(MAX_VIDEO_BYTES,remaining);
 if(!file||!file.size)throw error(lang,'Chagua video kwanza.','Select a video first.');
 if(!(budget>0))throw error(lang,'Hifadhi ya video imejaa.','Video storage is full.');
 let audio=audioContext;
 const {player,close}=playerFor(file);
 let stream,recorder,drawTimer,source,watchdog,output;
 try{
  await waitForFrame(player,lang);
  const dimensions={width:player.videoWidth,height:player.videoHeight,duration:player.duration};
  validateFrame(dimensions,lang);
  const type=await format(file);
  const compactBudget=optimizedVideoBudget(dimensions.duration,budget);
  const smallDimensions=Math.max(dimensions.width,dimensions.height)<=1280&&Math.min(dimensions.width,dimensions.height)<=720;
  const fastStart=type!=='video/mp4'||mp4FastStart(new Uint8Array(await file.slice(0,2*1048576).arrayBuffer()));
  if(!forceConversion&&type&&smallDimensions&&fastStart&&file.size<=compactBudget){
   onProgress(1);return file.type===type?file:new File([file],file.name,{type,lastModified:file.lastModified});
  }
  if(typeof MediaRecorder==='undefined')throw error(lang,'Browser hii haiwezi kubadili video. Tumia APK ya Android.','This browser cannot convert videos. Use the Android APK.');
  // Choose H.264/AAC first for cross-device playback; WebM is the supported fallback.
  const candidates=['video/mp4;codecs=avc1.42001e,mp4a.40.2','video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm','video/mp4'];
  const mime=candidates.find(x=>MediaRecorder.isTypeSupported(x));
  if(!mime)throw error(lang,'Hakuna encoder ya video inayopatikana.','No compatible video encoder is available.');
  const duration=dimensions.duration;
  const allowed=Math.floor(budget*8/duration*.78);
  const sourceRate=Math.max(144000,Math.floor(file.size*8/duration*.72));
  const target=Math.floor(Math.min(WEB_VIDEO_BITRATE,allowed,sourceRate)*bitrateScale);
  if(target<144000)throw error(lang,'Nafasi iliyobaki haitoshi kwa video hii.','Not enough remaining storage for this video.');
  // Canvas downscales to 720p/1280px, with an audio graph that captures audio without playing it through speakers.
  const canvas=document.createElement('canvas');
  const longSide=bitrateScale<1?720:1280,shortSide=bitrateScale<1?480:720;
  const ratio=Math.min(1,longSide/Math.max(dimensions.width,dimensions.height),shortSide/Math.min(dimensions.width,dimensions.height));
  canvas.width=Math.max(2,Math.floor(dimensions.width*ratio/2)*2);canvas.height=Math.max(2,Math.floor(dimensions.height*ratio/2)*2);
  const ctx=canvas.getContext('2d',{alpha:false});
  const capture=player.captureStream?.bind(player)||player.mozCaptureStream?.bind(player);
  if(canvas.captureStream&&ctx){
   audio??=openConversionAudio();
   if(audio){
    try{
     await Promise.race([audio.resume(),new Promise((_,reject)=>setTimeout(()=>reject(Error('Audio permission unavailable')),2500))]);
     if(audio.state!=='running')throw Error('Audio capture unavailable');
     const destination=audio.createMediaStreamDestination();source=audio.createMediaElementSource(player);source.connect(destination);player.muted=false;
     ctx.drawImage(player,0,0,canvas.width,canvas.height);
     stream=canvas.captureStream(30);for(const t of destination.stream.getAudioTracks())stream.addTrack(t);
     drawTimer=setInterval(()=>{if(!player.paused&&!player.ended)ctx.drawImage(player,0,0,canvas.width,canvas.height)},1000/30);
    }catch(e){
     if(source)throw e; // do not silently drop sound after attaching an audio source
    }
   }
  }
  if(!stream&&capture)stream=capture();
  if(!stream||!stream.getVideoTracks().length)throw error(lang,'Browser hii haiwezi kubadili video yenye picha na sauti. Tumia APK ya Android.','This browser cannot capture video and audio. Use the Android APK.');
  recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:Math.max(96000,target-64000),audioBitsPerSecond:64000});
  const chunks=[];let bytes=0,over=false,completed=false,lastTime=0,lastAdvance=Date.now();
  output=new Promise((resolve,reject)=>{
   const stop=()=>{if(recorder.state==='recording')recorder.stop()};
   recorder.ondataavailable=e=>{if(e.data.size){bytes+=e.data.size;if(bytes>budget){over=true;player.pause();stop();return}chunks.push(e.data)}};
   recorder.onerror=()=>reject(error(lang,'Kubadili video kumeshindikana.','Video conversion failed.'));
   recorder.onstop=()=>{
    if(over)return reject(sizeError(lang));
    if(!completed)return reject(error(lang,'Conversion imesimama kabla ya mwisho.','Conversion stopped before the end of the video.'));
    resolve(new Blob(chunks,{type:recorder.mimeType||mime}));
   };
   player.onended=()=>{completed=true;stop()};
   player.onerror=()=>{reject(error(lang,'Video haikuweza kusomwa hadi mwisho.','Video could not be decoded completely.'));stop()};
   player.ontimeupdate=()=>{if(player.currentTime>lastTime){lastTime=player.currentTime;lastAdvance=Date.now()}onProgress(Math.min(.99,player.currentTime/duration))};
   watchdog=setInterval(()=>{if(Date.now()-lastAdvance>30000&&!completed){reject(error(lang,'Conversion imesimama. Jaribu tena.','Conversion stalled. Please retry.'));stop()}},5000);
  });
  // Register a rejection handler before playback (avoids an unhandled rejection on unsupported media).
  output.catch(()=>{});
  recorder.start(1000);
  try{await player.play()}catch(err){if(recorder.state==='recording')recorder.stop();throw err}
  let blob=await output;if(!blob.size)throw error(lang,'Video iliyobadilishwa haina data.','Converted video is empty.');
  const ext=(recorder.mimeType||mime).startsWith('video/mp4')?'mp4':'webm';
  if(ext==='webm')blob=await repairWebmDuration(blob,duration);
  const result=new File([blob],file.name.replace(/\.[^.]+$/,'')+'.'+ext,{type:'video/'+ext});
  if(result.size>compactBudget)throw sizeError(lang);
  const verified=await inspectVideo(result,lang);validateFrame(verified,lang);
  if((ext==='mp4'&&!mp4FastStart(new Uint8Array(await result.slice(0,2*1048576).arrayBuffer())))||await format(result)!==result.type)throw error(lang,'Format iliyotoka haiwezi kusambazwa kwa uhakika. Tumia APK ya Android.','Output format is not supported for reliable distribution. Use the Android APK.');
  if(Math.abs(verified.duration-duration)>Math.max(1.5,duration*.08))throw error(lang,'Video iliyobadilishwa haijakamilika.','The converted video is incomplete.');
  onProgress(1);return result;
 }finally{
  clearInterval(watchdog);clearInterval(drawTimer);if(recorder?.state==='recording')recorder.stop();
  stream?.getTracks().forEach(t=>t.stop());source?.disconnect();close();if(audio&&audio.state!=='closed')await audio.close().catch(()=>{});
 }
}
