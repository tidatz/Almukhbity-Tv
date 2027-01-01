// Local conversion uses only media the person selects; no third-party upload.
const message=(lang,sw,en)=>lang==='sw'?sw:en;
async function browserCanPlay(file){
 const video=document.createElement('video'),url=URL.createObjectURL(file);
 try{
  return await new Promise(resolve=>{
   let done=false;const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value)};
   const timer=setTimeout(()=>finish(false),10000);
   video.muted=true;video.playsInline=true;video.preload='auto';
   video.onloadeddata=()=>finish(video.videoWidth>0&&Number.isFinite(video.duration)&&video.duration>0);
   video.onerror=()=>finish(false);video.src=url;video.load();
  });
 }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}
}
export async function prepareVideo(file,{remaining=Infinity,lang='sw',onProgress=()=>{}}={}){
 if(!file||!file.size)throw Error(message(lang,'Chagua video kwanza.','Select a video first.'));
 if(remaining<=0)throw Error(message(lang,'Hifadhi ya video imejaa.','Video storage is full.'));
 const header=new Uint8Array(await file.slice(0,16).arrayBuffer());
 const mp4=header.length>12&&String.fromCharCode(...header.slice(4,8))==='ftyp';
 const webm=header.length>4&&header[0]===0x1a&&header[1]===0x45&&header[2]===0xdf&&header[3]===0xa3;
 const isMov=/\.mov$/i.test(file.name)||file.type==='video/quicktime';
 if((mp4||webm)&&!isMov&&file.size<=remaining&&await browserCanPlay(file)){
  const type=mp4?'video/mp4':'video/webm';
  return file.type===type?file:new File([file],file.name,{type,lastModified:file.lastModified});
 }
 const player=document.createElement('video'),url=URL.createObjectURL(file);
 let stream,recorder;
 try{
  player.preload='auto';player.muted=true;player.playsInline=true;player.src=url;
  const capture=player.captureStream?.bind(player)||player.mozCaptureStream?.bind(player);
  if(!capture||typeof MediaRecorder==='undefined')throw Error(message(lang,'Kifaa hiki hakina huduma ya kubadili video. Tumia MP4/WebM au app ya Android.','This browser cannot convert video. Use MP4/WebM or the Android app.'));
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error(message(lang,'Video haijafunguka.','Video could not be opened.'))),20000);player.onloadeddata=()=>{clearTimeout(timer);resolve()};player.onerror=()=>{clearTimeout(timer);reject(Error(message(lang,'Kifaa hiki hakiwezi kusoma aina hii ya video.','This device cannot decode this video format.')))};player.load()});
  if(player.videoWidth<=0||player.videoHeight<=0)throw Error(message(lang,'Faili halina picha ya video inayoweza kuchezwa. Chagua MP4/H.264 au video nyingine.','This file has no playable video image. Choose MP4/H.264 or a different video.'));
  if(!Number.isFinite(player.duration)||player.duration<=0)throw Error(message(lang,'Muda wa video haujulikani.','Video duration is unavailable.'));
  const candidates=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm','video/mp4'];
  const mime=candidates.find(x=>MediaRecorder.isTypeSupported(x));if(!mime)throw Error(message(lang,'Hakuna encoder ya video inayopatikana.','No compatible video encoder is available.'));
  const target=Math.min(1800000,Math.floor(remaining*8/player.duration*.80));
  if(target<144000)throw Error(message(lang,'Hifadhi iliyobaki haitoshi kwa video hii.','Not enough remaining storage for this video.'));
  stream=capture();if(!stream.getVideoTracks().length)throw Error(message(lang,'Video haiwezi kubadilishwa kwenye browser hii.','Video cannot be converted in this browser.'));
  recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:Math.max(96000,target-64000),audioBitsPerSecond:64000});
  const chunks=[];let bytes=0,over=false;
  const output=new Promise((resolve,reject)=>{
   recorder.ondataavailable=e=>{if(e.data.size){bytes+=e.data.size;if(bytes>remaining){over=true;player.pause();if(recorder.state==='recording')recorder.stop();return}chunks.push(e.data)}};
   recorder.onerror=()=>reject(Error(message(lang,'Kubadili video kumeshindikana.','Video conversion failed.')));
   recorder.onstop=()=>over?reject(Error(message(lang,'Video iliyobanwa bado ni kubwa kuliko nafasi iliyobaki.','The compressed video still exceeds remaining storage.'))):resolve(new Blob(chunks,{type:recorder.mimeType||mime}));
   player.onended=()=>{if(recorder.state==='recording')recorder.stop()};
   player.onerror=()=>{if(recorder.state==='recording')recorder.stop();reject(Error(message(lang,'Video haikuweza kusomwa hadi mwisho.','Video could not be decoded completely.')))};
   player.ontimeupdate=()=>onProgress(Math.min(.99,player.currentTime/player.duration));
  });
  // Start recording before playback so no opening frames or sound are lost.
  recorder.start(1000);
  try{await player.play()}catch(err){if(recorder.state==='recording')recorder.stop();await output.catch(()=>{});throw err}
  const blob=await output;if(!blob.size)throw Error(message(lang,'Video iliyobadilishwa haina data.','Converted video is empty.'));
  const ext=mime.startsWith('video/mp4')?'mp4':'webm';return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.'+ext,{type:'video/'+ext});
 }finally{
  player.pause();if(recorder?.state==='recording')recorder.stop();stream?.getTracks().forEach(t=>t.stop());player.removeAttribute('src');player.load();URL.revokeObjectURL(url);
 }
}
