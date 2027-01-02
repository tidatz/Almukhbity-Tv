"""Verify real browser conversion, retained audio, output playback and budget."""
import base64, os, re, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
def encoder():
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        return 'ffmpeg'
def media_check(path):
    info=subprocess.run([encoder(),'-hide_banner','-i',str(path),'-vn','-af','volumedetect','-f','null','-'],capture_output=True,text=True,check=True).stderr
    assert re.search(r'Video: (h264|vp8|vp9)',info),info
    assert re.search(r'Audio: (aac|opus)',info),info
    level=re.search(r'max_volume: (-?[\d.]+) dB',info)
    assert level and float(level.group(1))>-40,info
    print('Real visual stream and non-silent source audio verified:',path,level.group(0),flush=True)
with sync_playwright() as p:
    kwargs={'headless':True,'args':['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):kwargs['executable_path']=os.environ['CHROMIUM_PATH']
    browser=p.chromium.launch(**kwargs);page=browser.new_page()
    page.goto('http://localhost:8789/')
    page.evaluate("""async () => {
      const {prepareVideo,inspectVideo,openConversionAudio,preparePoster}=await import('/media.js');
      const ui=document.createElement('section');
      ui.style='position:fixed;z-index:99999;top:0;left:0;background:white;color:black;padding:20px';
      ui.innerHTML='<input id="qa-source" type="file"><button id="qa-convert">Convert test</button>';
      document.body.append(ui);
      document.getElementById('qa-convert').onclick=async()=>{
       const file=document.getElementById('qa-source').files[0];
       window.qaResult=null;
       const audio=openConversionAudio(), original=MediaRecorder.isTypeSupported;
       try{
        if(window.qaWebm)MediaRecorder.isTypeSupported=type=>type.startsWith('video/webm')&&original.call(MediaRecorder,type);
        const result=await prepareVideo(file,{remaining:window.qaBudget,lang:'en',audioContext:audio,forceConversion:window.qaForce!==false});
        const metadata=await inspectVideo(result,'en');
        const reader=new FileReader();
        const b64=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(result)});
        const poster=await preparePoster(result,'en');window.qaResult={name:result.name,size:result.size,type:result.type,metadata,b64,posterBytes:poster.size,posterMime:poster.type};
       }catch(e){window.qaResult={error:String(e)}}
       finally{MediaRecorder.isTypeSupported=original}
      };
    }""")
    page.locator('#qa-source').set_input_files(str(Path('.tmp/UI-convert.mov').resolve()))
    for webm,budget in ((False,2_000_000),(True,2_000_000),(True,140_000)):
        if budget==140_000:assert Path('.tmp/UI-convert.mov').stat().st_size>budget
        page.evaluate('(v)=>{window.qaResult=null;window.qaWebm=v[0];window.qaBudget=v[1]}',[webm,budget])
        page.locator('#qa-convert').click()
        page.wait_for_function('() => window.qaResult!==null',timeout=50000)
        result=page.evaluate('() => window.qaResult')
        assert 'error' not in result,result
        assert result['size']<=budget
        assert result['posterMime']=='image/webp' and 0<result['posterBytes']<=96*1024
        assert 2.0<=result['metadata']['duration']<=4.5,result['metadata']
        assert result['metadata']['width']>0 and result['metadata']['height']>0
        if webm:assert result['type']=='video/webm'
        path=Path('.tmp')/(f'converted-webm-{budget}.webm' if webm else 'converted-'+result['name'])
        path.write_bytes(base64.b64decode(result.pop('b64')))
        print(result,flush=True);media_check(path)
        if budget==140_000:print('Oversized source compressed to the smaller test budget',flush=True)
    high=Path('.tmp/UI-high.mp4')
    if high.exists():
        page.locator('#qa-source').set_input_files(str(high.resolve()))
        page.evaluate('()=>{window.qaForce=false;window.qaWebm=false;window.qaBudget=200000000;window.qaResult=null}')
        page.locator('#qa-convert').click()
        page.wait_for_function('()=>window.qaResult!==null',timeout=50000)
        r=page.evaluate('()=>window.qaResult')
        assert 'error' not in r,r
        assert r['size'] < high.stat().st_size*.5,(r['size'],high.stat().st_size)
        assert max(r['metadata']['width'],r['metadata']['height'])<=1280 and min(r['metadata']['width'],r['metadata']['height'])<=720
        print('Automatic compression of oversized-but-compatible input:',high.stat().st_size,'->',r['size'],'bytes;',r['metadata'],'poster:',r['posterBytes'],r['posterMime'],flush=True)
    browser.close()
