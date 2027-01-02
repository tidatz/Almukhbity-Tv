from playwright.sync_api import sync_playwright, expect
from datetime import datetime,timedelta
import os,time
with sync_playwright() as p:
    opts={'headless':True,'args':['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):opts['executable_path']=os.environ['CHROMIUM_PATH']
    browser=p.chromium.launch(**opts)
    context=browser.new_context(viewport={'width':1440,'height':900})
    page=context.new_page()
    page.goto('http://localhost:8789/admin')
    page.locator('dialog input[name=email]').fill('manager@qa.invalid')
    page.locator('dialog input[name=password]').fill('qatestpassword123')
    page.locator('dialog button[type=submit]').click()
    page.locator('[data-section=videos]').click()
    expect(page.locator('.admin-toolbar')).to_be_visible()
    slot=page.locator('[data-act=programme-add]').first
    slot.wait_for();vid=slot.get_attribute('data-id');slot.click()
    page.locator('dialog input[name=title]').fill('QA programme test')
    page.locator('dialog input[name=start]').fill((datetime.now()+timedelta(hours=1)).strftime('%Y-%m-%dT%H:%M'))
    page.locator('dialog input[name=minutes]').fill('30')
    page.locator('dialog form[data-form=programme] button.primary').click()
    expect(page.locator('.admin-content')).to_contain_text('QA programme test')
    page.screenshot(path='.tmp/v110-programme-admin.png')
    page.locator('[data-section=overview]').click()
    expect(page.locator('.metrics')).to_be_visible()
    print('Content manager dashboard schedule and actual summary verified')
    guest=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True)
    viewer=guest.new_page();media=[];posters=[]
    viewer.on('request',lambda r: media.append(r.url) if '/api/media/' in r.url else posters.append(r.url) if '/api/posters/' in r.url else None)
    viewer.goto('http://localhost:8789/explore');expect(viewer.locator('.guide-banner')).to_be_visible();expect(viewer.locator('.cover-image').first).to_be_visible()
    viewer.wait_for_timeout(500)
    assert not media,media
    assert posters,posters
    expect(viewer.locator('.video-card video')).to_have_count(0)
    print('Mobile video library requested',len(posters),'small poster(s) and zero full-video URLs')
    viewer.locator('.guide-banner [data-page=schedule]').click()
    expect(viewer.locator('.programme-card')).to_contain_text('QA programme test')
    viewer.screenshot(path='.tmp/v110-programme-mobile.png')
    assert viewer.locator('.shell').evaluate('(e)=>e.scrollWidth<=e.clientWidth')
    viewer.set_viewport_size({'width':320,'height':640})
    assert viewer.locator('.shell').evaluate('(e)=>e.scrollWidth<=e.clientWidth')
    cdp=guest.new_cdp_session(viewer);cdp.send('Network.enable')
    cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':450,'downloadThroughput':200*1024,'uploadThroughput':80*1024})
    start=time.monotonic();viewer.locator('.programme-card [data-act=watch]').click();video=viewer.locator('.feed-item video').first;video.wait_for(timeout=20000)
    viewer.wait_for_function('()=>{const v=document.querySelector(".feed-item video");return v&&v.readyState>=2&&v.videoWidth>0}',timeout=20000)
    first=time.monotonic()-start
    video.evaluate('(v)=>v.currentTime=Math.min(2,v.duration/2)')
    viewer.wait_for_function('()=>{const v=document.querySelector(".feed-item video");return v&&!v.seeking&&v.readyState>=2&&v.currentTime>=1}',timeout=15000)
    print('Local throttled watch first frame: %.2fs, seek completed (450 ms RTT simulation, 200 KiB/s down)'%first)
    cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':0,'downloadThroughput':-1,'uploadThroughput':-1})
    result=viewer.request.get('http://localhost:8789/api/media/'+vid,headers={'Range':'bytes=0-31'})
    assert result.status==206 and len(result.body())==32
    cover=viewer.request.get('http://localhost:8789/api/posters/'+vid);assert cover.ok and 'image/webp'==cover.headers['content-type']
    print('WebP bytes:',len(cover.body()),'video range total:',result.headers['content-range'])
    browser.close()
