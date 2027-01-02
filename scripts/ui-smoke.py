from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import time, os
def wait_video(locator,predicate,seconds=10):
 deadline=time.monotonic()+seconds
 while time.monotonic()<deadline:
  if locator.evaluate(predicate): return
  time.sleep(.15)
 raise AssertionError("Video never reached required state")
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,args=['--no-sandbox'],**({'executable_path':os.environ['CHROMIUM_PATH']} if os.environ.get('CHROMIUM_PATH') else {}))
 page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://localhost:8789/');page.locator('.feed-item').first.wait_for();page.locator('.feed-item').first.locator('video').wait_for()
 wait_video(page.locator(".feed-item video").first,"(v)=>v.readyState>=2")
 print('video loaded',page.locator('.feed-item video').first.evaluate('(v)=>({width:v.videoWidth,height:v.videoHeight,paused:v.paused})'))
 expect(page.locator('.feed-brand img')).to_have_attribute('alt','ALMUKHBITY TV')
 expect(page.locator('.feed-brand img')).to_have_attribute('src','/logo.png?v=120')
 assert page.locator('.feed-brand img').evaluate('(e)=>e.getBoundingClientRect().width')>=140
 assert page.locator('.stage').first.evaluate('(e)=>e.getBoundingClientRect().width')>=388
 page.screenshot(path='.tmp/v110-feed.png')
 expect(page.locator('.mobile-nav button')).to_have_count(5)
 expect(page.locator('.mobile-nav').get_by_text('Marafiki')).to_be_visible()
 video=page.locator('.feed-item video').first
 video.click(position={'x':100,'y':220});expect(page.locator('.play-indicator').first).to_have_class('play-indicator paused')
 video.click(position={'x':100,'y':220});wait_video(video,"(v)=>!v.paused")
 page.locator('.feed').evaluate('(e)=>e.scrollTo(0,e.clientHeight)');page.locator('.feed-item').nth(1).locator('video').wait_for();wait_video(page.locator(".feed-item").nth(1).locator("video"),"(v)=>!v.paused");print('swipe/scroll switched video')
 page.locator('.mobile-nav [data-page=upload]').click();expect(page.locator('dialog')).to_be_visible()
 page.locator('dialog input[name=email]').fill('viewer@qa.invalid');page.locator('dialog input[name=password]').fill('qatestpassword123');page.locator('dialog button[type=submit]').click()
 page.locator('.create-form').wait_for();expect(page.locator('.optional-details')).to_be_hidden();expect(page.locator('.publish-now')).to_be_disabled();expect(page.locator('[data-act=record-video]')).to_be_visible()
 page.locator('#video-file').set_input_files(str(Path('.tmp/UI-silent.webm').resolve()));expect(page.locator('.upload-preview')).to_be_visible();expect(page.locator('.publish-now')).to_be_enabled();assert page.locator('input[name=title]').input_value()==''
 expect(page.locator('#draft-note')).to_contain_text('Rasimu imehifadhiwa');page.reload();expect(page.locator('.upload-preview')).to_be_visible();expect(page.locator('#draft-note')).to_contain_text('Rasimu imerejeshwa');page.screenshot(path='.tmp/v110-create.png')
 retries=[]
 def fail_first_segment(route):
  if not retries:
   retries.append(1)
   route.fulfill(status=503,content_type='application/json',body='{"error":"Test retry"}')
  else:
   retries.append(2)
   route.continue_()
 page.route('**/api/videos/*/chunk/*',fail_first_segment)
 page.locator('.publish-now').click();page.locator('.feed-item').first.wait_for();assert len(retries)>=2;print('metadata-free publication and retry passed');page.unroute('**/api/videos/*/chunk/*')
 like=page.locator('.feed-item').first.locator('[data-act=like]');like.click();expect(like).to_have_class('active')
 page.locator('.feed-item').first.locator('[data-act=save]').click();expect(page.locator('.feed-item').first.locator('[data-act=save]')).to_have_class('active')
 page.locator('.feed-item').first.locator('[data-act=comments]').click();expect(page.locator('dialog')).to_be_visible();page.locator('dialog textarea[name=body]').fill('QA comment');page.locator('dialog form[data-form=comment] button').click();expect(page.locator('dialog')).to_contain_text('QA comment');page.locator('dialog [data-act=close]').click()
 page.locator('.mobile-nav [data-page=profile]').click();page.locator('.profile-page').wait_for();expect(page.locator('.profile-tabs button')).to_have_count(3);expect(page.locator('.profile-page .video-card')).to_have_count(1)
 page.locator('[data-act=avatar-edit]').click();expect(page.locator('dialog')).to_be_visible();page.locator('dialog input[name=photo]').set_input_files(str(Path('public/icon-192.png').resolve()));page.locator('dialog form[data-form=avatar] button[type=submit]').click();expect(page.locator('.profile-hero .avatar img')).to_be_visible();page.screenshot(path='.tmp/v110-profile.png');page.locator('[data-act=profile-tab][data-mode=liked]').click();expect(page.locator('.profile-tabs [data-mode=liked]')).to_have_class('active');expect(page.locator('.profile-page .video-card')).to_have_count(1);print('profile liked and saved tabs working')
 page.locator('.mobile-nav [data-page=home]').click();page.locator('.feed-item').first.wait_for()
 page.locator('.feed-search').click();page.locator('.main-search input').fill('QA');page.locator('.main-search button').click()
 expect(page.locator('.search-tabs button')).to_have_count(3);page.locator('.search-tabs [data-mode=users]').click();expect(page.locator('.search-tabs [data-mode=users]')).to_have_class('active')
 page.set_viewport_size({'width':320,'height':640});page.locator('.mobile-nav [data-page=home]').click();page.locator('.feed-item').first.wait_for()
 assert page.locator('.shell').evaluate('(e)=>e.scrollWidth<=e.clientWidth')
 expect(page.locator('.feed-brand img')).to_be_visible();page.screenshot(path='.tmp/v110-small.png')
 page.locator('.mobile-nav [data-page=upload]').click();page.locator('.create-form').wait_for()
 page.locator('#video-file').set_input_files(str(Path('.tmp/UI-convert.mov').resolve()))
 expect(page.locator('.create-form')).to_contain_text('200 MB')
 page.locator('.publish-now').click()
 page.locator('.feed-item').first.wait_for(timeout=50000)
 page.locator('.feed-item').first.locator('video').wait_for()
 wait_video(page.locator('.feed-item video').first,"(v)=>v.videoWidth>0&&v.videoHeight>0&&v.readyState>=2",seconds=15)
 print('Converted MOV successfully published and played from the feed')
 page.locator('.mobile-nav [data-page=upload]').click();page.locator('.create-form').wait_for()
 page.locator('#video-file').set_input_files(str(Path('.tmp/UI-audio-only.webm').resolve()))
 page.locator('.publish-now').click()
 expect(page.locator('#upload-status')).to_contain_text('Faili halina picha',timeout=25000)
 expect(page.locator('.upload-preview')).to_be_visible()
 page.locator('[data-act=discard-draft]').click();expect(page.locator('.publish-now')).to_be_disabled()
 print('Audio-only source rejected before publishing; selection and recovery preserved')
 if Path('.tmp/UI-high.mp4').exists():
  before=page.request.get('http://localhost:8789/api/config').json()['storageRemainingBytes']
  page.locator('#video-file').set_input_files(str(Path('.tmp/UI-high.mp4').resolve()))
  page.locator('.publish-now').click();page.locator('.feed-item').first.wait_for(timeout=60000)
  records=page.request.get('http://localhost:8789/api/feed?mode=mine').json()['items']
  newest=records[0]['id']
  head=page.request.head('http://localhost:8789/api/media/'+newest)
  after=page.request.get('http://localhost:8789/api/config').json()['storageRemainingBytes']
  stored=int(head.headers['content-length'])
  assert head.ok and stored==before-after and stored<Path('.tmp/UI-high.mp4').stat().st_size*.5,(stored,before,after)
  cover=page.request.get('http://localhost:8789/api/posters/'+newest)
  assert cover.ok and cover.headers['content-type']=='image/webp' and 0<len(cover.body())<=96*1024
  print('Actual D1 reservation and stored media HEAD bytes:',stored,'from source:',Path('.tmp/UI-high.mp4').stat().st_size,'poster:',len(cover.body()),flush=True)

 assert not errors,errors
 # desktop feed check
 page.set_viewport_size({'width':1440,'height':900});page.goto('http://localhost:8789/');page.locator('.feed-item').first.wait_for();page.locator('.feed-item video').first.wait_for();page.screenshot(path='.tmp/v110-desktop.png');print('desktop rendered')
 browser.close()
