"""Browser regression with intercepted requests only. No production account or API traffic."""
import os
from pathlib import Path
from urllib.parse import urlparse, parse_qs
import json, mimetypes
from playwright.sync_api import sync_playwright
root=(Path(__file__).resolve().parents[2]/"artifacts/marketplace/dist/public").resolve()
origin='http://flexa.qa.test'
listings=[
 {'id':1,'title':'QA Logo Design','category':'logo-design','sellerId':8,'sellerName':'QA Seller','startingPriceCents':1000,'startingCurrency':'USD','avgRating':0,'reviewCount':0},
 {'id':2,'title':'QA App Service','category':'Legacy category','subcategory':'application mobile','sellerId':8,'sellerName':'QA Seller','startingPriceCents':2000,'startingCurrency':'USD','avgRating':0,'reviewCount':0},
]
reservation={'id':9,'restaurantId':3,'customerId':7,'dishName':'QA Rice','quantity':1,'reservationDate':'2026-12-28','reservationTime':'12:00','fulfillment':'pickup','status':'pending','paymentStatus':'paid'}
category_calls=[]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('QA_CHROMIUM_PATH'),headless=True,args=['--disable-dev-shm-usage'])
 for viewport in [{'width':390,'height':844},{'width':1440,'height':900}]:
  context=browser.new_context(viewport=viewport,locale='en-US',service_workers='block')
  def handler(route):
   req=route.request; u=urlparse(req.url)
   if u.netloc != 'flexa.qa.test':
    return route.abort()
   path=u.path
   if path.startswith('/api/'):
    if path=='/api/services/digital/listings':
     category=parse_qs(u.query).get('category',[''])[0]
     category_calls.append(category)
     if category=='website-development': rows=[listings[1]]
     elif category=='logo-design': rows=[listings[0]]
     elif category: rows=[]
     else: rows=listings
     return route.fulfill(json={'listings':rows,'hasMore':False,'total':len(rows)})
    if path=='/api/auth/me':
     return route.fulfill(json={'id':7,'name':'QA Customer','email':'qa@example.invalid','country':'United States','role':'user','preferredLanguage':'en','avatar':None})
    if path=='/api/restaurants/me/reservations':
     return route.fulfill(json={'reservations':[reservation]})
    if path=='/api/restaurants/me/reservations/9' and req.method=='PATCH':
     assert json.loads(req.post_data)['status']=='cancelled'
     reservation['status']='cancelled';reservation['paymentStatus']='refund_pending'
     return route.fulfill(json={'reservation':reservation})
    return route.fulfill(json={'items':[],'products':[],'notifications':[],'count':0,'countries':[],'enabled':True})
   file=(root/path.lstrip('/')).resolve()
   if root not in file.parents and file!=root: return route.abort()
   if not file.is_file(): file=root/'index.html'
   return route.fulfill(body=file.read_bytes(),content_type=mimetypes.guess_type(file.name)[0] or 'application/octet-stream')
  context.route('**/*',handler)
  context.add_init_script("""localStorage.setItem('flexamarket_lang','en'); localStorage.setItem('flexamarket_lang_modal_dismissed','1');""")
  page=context.new_page()
  errors=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  page.goto(origin+'/services/digital',wait_until='domcontentloaded')
  page.get_by_test_id('digital-listing-1').wait_for(timeout=30000)
  page.get_by_test_id('digital-listing-2').wait_for()
  with page.expect_response(lambda r: '/api/services/digital/listings' in r.url and 'category=website-development' in r.url):
   page.get_by_test_id('services-digital-icon-website-development').click()
  page.get_by_test_id('digital-listing-1').wait_for(state='detached')
  page.get_by_test_id('digital-listing-2').wait_for()
  with page.expect_response(lambda r: '/api/services/digital/listings' in r.url and 'category=graphic-design' in r.url):
   page.get_by_test_id('services-digital-icon-graphic-design').click()
  page.get_by_text('No digital services published yet.',exact=True).wait_for(timeout=10000)
  page.get_by_test_id('digital-listing-2').wait_for(state='detached')
  page.get_by_test_id('services-digital-icon-all').click()
  page.get_by_test_id('digital-listing-1').wait_for()
  page.get_by_test_id('digital-listing-2').wait_for()
  print('PASS category filters, legacy subcategory result, empty state and All at viewport',viewport,flush=True)
  # Sign in solely with a fake local token and stubbed responses; no live traffic.
  reservation.update(status='pending',paymentStatus='paid')
  page.evaluate("localStorage.setItem('flexamarket_token','qa-only-mock-token')")
  page.goto(origin+'/restaurant/my-reservations',wait_until='domcontentloaded')
  page.get_by_text('QA Rice',exact=True).wait_for(timeout=30000)
  page.get_by_role('button',name='Cancel reservation').click()
  page.get_by_text('Refund pending',exact=True).wait_for(timeout=10000)
  reservation['paymentStatus']='refunded'
  page.reload(wait_until='domcontentloaded')
  page.get_by_text('Refunded',exact=True).wait_for(timeout=10000)
  print('PASS reservation cancellation and refund pending/refunded UI at viewport',viewport,flush=True)
  assert not errors, errors
  print('JS page errors:',errors,flush=True)
  context.close()
 browser.close()
print('Category requests:',category_calls)
