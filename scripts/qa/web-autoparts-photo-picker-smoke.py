#!/usr/bin/env python3
"""Run after the marketplace build. Requires Playwright and a Chromium browser. No production API calls."""
from pathlib import Path
from urllib.parse import urlparse
import base64, json, mimetypes, os
from playwright.sync_api import sync_playwright
root=(Path(__file__).resolve().parents[2] / 'artifacts/marketplace/dist/public').resolve()
assert (root/'index.html').is_file(), 'Build the marketplace before running this smoke test.'
origin='https://flexa.qa.test'
profiles=[('desktop', {'viewport':{'width':1440,'height':900}}),('iphone-web-viewport',{'viewport':{'width':390,'height':844},'is_mobile':True,'has_touch':True,'user_agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'}),('android-web-viewport',{'viewport':{'width':412,'height':915},'is_mobile':True,'has_touch':True,'user_agent':'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'})]
# A synthetic 48x40 JPEG; all file data and server routes are local test fixtures.
fixture = base64.b64decode('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAoADADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDi6KKK+ZP3EKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigD/9k=')
files = [{'name': f'qa-photo-{n}.jpg', 'mimeType': 'image/jpeg', 'buffer': fixture} for n in range(5)]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('QA_CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 for name, options in profiles:
  ctx=browser.new_context(locale='en-US',**options)
  uploads=[]; presigns=[]; page_errors=[]; upload_failure={"enabled":False,"attempts":0}; untrusted={'enabled':False,'requests':0,'outbound':0}
  def handler(route):
   r=route.request; u=urlparse(r.url); path=u.path
   if u.netloc!='flexa.qa.test':
    if u.netloc=='outside.qa.test': untrusted['outbound']+=1
    return route.abort()
   if path.startswith('/api/'):
    if path in ['/api/auth/me','/api/users/me']:
     return route.fulfill(json={'id':7,'name':'QA Seller','email':'qa@example.invalid','country':'Haiti','role':'user','profileCompleted':True,'preferredLanguage':'en','isPhoneVerified':True})
    if path=='/api/autoparts/stores/me': return route.fulfill(json={'stores':[]})
    if path=='/api/storage/uploads/image-fallback' and r.method=='POST' and upload_failure['enabled']:
     return route.fulfill(status=503,json={'error':'QA forced fallback error'})
    if path=='/api/storage/uploads/request-url' and r.method=='POST':
     if upload_failure['enabled']:
      upload_failure['attempts']+=1
      return route.fulfill(status=503,json={'error':'QA forced upload error'})
     body=json.loads(r.post_data); assert body['contentType']=='image/jpeg' and body['size']>0
     if untrusted['enabled']:
      untrusted['requests']+=1
      return route.fulfill(json={'uploadURL':'https://outside.qa.test/api/storage/uploads/put-proxy/qa.bad','objectPath':'/api/storage/objects/qa-blocked.jpg','metadata':body})
     i=len(presigns); presigns.append(body); return route.fulfill(json={'uploadURL':f'/api/storage/uploads/put-proxy/qa-{i}.test-signature','objectPath':f'/api/storage/objects/qa-photo-{i}.jpg','metadata':body})
    if path.startswith('/api/storage/uploads/put-proxy/') and r.method=='PUT':
     i=int(path.rsplit('/',1)[1].split('.')[0].removeprefix('qa-')); assert r.post_data_buffer and r.headers.get('content-type')=='image/jpeg'
     assert r.headers.get('authorization')=='Bearer qa-only-mock-token'
     uploads.append(i); return route.fulfill(json={'url':f'{origin}/api/storage/objects/qa-photo-{i}.jpg'})
    if path.startswith('/api/storage/objects/qa-photo-'): return route.fulfill(body=files[0]['buffer'],content_type='image/jpeg')
    return route.fulfill(json={'items':[],'products':[],'notifications':[],'count':0,'countries':[],'enabled':True})
   file=(root/path.lstrip('/')).resolve()
   if root not in file.parents and file!=root: return route.abort()
   if not file.is_file(): file=root/'index.html'
   return route.fulfill(body=file.read_bytes(),content_type=mimetypes.guess_type(file.name)[0] or 'application/octet-stream')
  ctx.route('**/*',handler)
  ctx.add_init_script("localStorage.setItem('flexamarket_lang','en');localStorage.setItem('flexamarket_lang_modal_dismissed','1');localStorage.setItem('flexamarket_token','qa-only-mock-token');")
  page=ctx.new_page();page.on('pageerror',lambda e:page_errors.append(str(e)))
  page.goto(origin+'/autoparts/register',wait_until='domcontentloaded')
  form=page.get_by_test_id('autoparts-register-form'); form.wait_for(timeout=30000)
  for i,kind in enumerate(['logo','cover']):
   field=page.get_by_test_id(f'autoparts-{kind}-upload')
   with page.expect_file_chooser() as chooser: field.get_by_text('Choose files',exact=True).click()
   fc=chooser.value; assert not fc.is_multiple(); assert fc.element.get_attribute('capture') is None
   fc.set_files(files[i]); field.locator('img').wait_for(); assert field.locator('img').get_attribute('src').startswith(origin)
   # Replace with another image, then remove.
   with page.expect_file_chooser() as chooser: field.get_by_text('Replace',exact=True).click()
   replacement_index=len(presigns)
   chooser.value.set_files(files[i+2]); page.wait_for_function('(x)=>document.querySelector(`[data-testid="autoparts-${x.kind}-upload"] img`)?.src.endsWith(`qa-photo-${x.index}.jpg`)',arg={'kind':kind,'index':replacement_index})
   field.get_by_role('button',name='Remove',exact=True).click(); field.locator('img').wait_for(state='detached')
   # Regression: the same exact file must be selectable after removal.
   assert field.locator('input[type=file]').evaluate('(el) => el.value') == ''
   # Cancellation must not start any upload; an unsuccessful upload must allow reselecting the exact file.
   count_before=len(presigns)
   with page.expect_file_chooser() as chooser: field.get_by_text('Choose files',exact=True).click()
   chooser.value.set_files([])
   assert len(presigns)==count_before
   upload_failure['enabled']=True
   with page.expect_file_chooser() as chooser: field.get_by_text('Choose files',exact=True).click()
   chooser.value.set_files(files[i+2]); form.get_by_text('QA forced upload error. QA forced fallback error',exact=True).wait_for(timeout=20000)
   assert field.locator('input[type=file]').evaluate('(el) => el.value') == ''
   upload_failure['enabled']=False
   with page.expect_file_chooser() as chooser: field.get_by_text('Choose files',exact=True).click()
   chooser.value.set_files(files[i+2]); field.locator('img').wait_for()
   field.get_by_role('button',name='Remove',exact=True).click(); field.locator('img').wait_for(state='detached')
   assert field.locator('input[type=file]').evaluate('(el) => el.value') == ''
  gallery=form.get_by_test_id('wasabi-photo-field')
  with page.expect_file_chooser() as chooser: gallery.get_by_test_id('wasabi-photo-upload').click()
  fc=chooser.value; assert fc.is_multiple(); assert fc.element.get_attribute('capture') is None
  fc.set_files(files[:2]); gallery.get_by_text('2/12',exact=True).wait_for(timeout=30000)
  assert gallery.locator('img').count()==2
  gallery.get_by_role('button',name='Remove photo').first.click(); gallery.get_by_text('1/12',exact=True).wait_for()
  # The combined PR must reject an off-origin upload destination before any request or bearer-token exposure.
  untrusted['enabled']=True
  logo=page.get_by_test_id('autoparts-logo-upload')
  with page.expect_file_chooser() as chooser: logo.get_by_text('Choose files',exact=True).click()
  chooser.value.set_files(files[0]); form.get_by_text('Invalid storage upload destination',exact=True).wait_for(timeout=20000)
  assert untrusted['requests']==1 and untrusted['outbound']==0, untrusted
  assert logo.locator('img').count()==0
  assert len(uploads)==8 and len(presigns)==8 and upload_failure["attempts"]==2, (uploads,presigns,upload_failure)
  assert not page_errors, page_errors
  print(f'PASS {name}: file chooser, logo/cover upload-replace-remove-cancel-retry-same-file, gallery multiselect and remove; untrusted destination blocked; 8 mock uploads; 0 JS errors',flush=True)
  ctx.close()
 browser.close()
