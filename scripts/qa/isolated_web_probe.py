import gzip, json, mimetypes, os, sys, threading, time, urllib.parse, statistics
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from playwright.sync_api import sync_playwright
root=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
out.mkdir(parents=True,exist_ok=True)
cache={}
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args): pass
 def do_GET(self):
  p=urllib.parse.urlsplit(self.path).path
  if p.startswith('/api/') or p.startswith('/socket.io/'):
   b=b'{"error":"QA offline: no real backend connected"}'
   self.send_response(503); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(b))); self.end_headers(); self.wfile.write(b); return
  f=(root/p.lstrip('/')).resolve()
  if not f.is_relative_to(root): self.send_error(403);return
  if not f.is_file():
   if '.' in Path(p).name: self.send_error(404);return
   f=root/'index.html'
  if f not in cache:
   b=f.read_bytes(); mt=mimetypes.guess_type(str(f))[0] or 'application/octet-stream'
   compress=f.suffix in ('.js','.css','.html','.json','.svg')
   cache[f]=(gzip.compress(b,compresslevel=6) if compress else b,mt,compress)
  b,mt,compress=cache[f]
  self.send_response(200);self.send_header('Content-Type',mt);self.send_header('Content-Length',str(len(b)));self.send_header('Cache-Control','no-store')
  if compress:self.send_header('Content-Encoding','gzip')
  self.end_headers()
  try:self.wfile.write(b)
  except (BrokenPipeError,ConnectionResetError): pass
 def do_POST(self): self.send_error(503)
 def do_PATCH(self): self.send_error(503)
 def do_DELETE(self): self.send_error(503)
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
routes=['/','/auth/login','/auth/register','/search','/cart','/wholesale','/wholesale/categories','/restaurant','/beauty','/services','/services/categories','/services/digital','/autoparts','/autoparts/categories','/privacy-policy','/contact','/delete-account','/admin']
results=[]
def one(browser,path,slow=False,idx=0):
 ctx=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True,locale='en-US',service_workers='block')
 errors=[]; blocked=[]; requests=[]; res=[]
 def route(r):
  url=r.request.url
  if url.startswith(base+'/'): r.continue_()
  else: blocked.append(urllib.parse.urlsplit(url).netloc);r.abort()
 ctx.route('**/*',route)
 ctx.route_web_socket('**/*',lambda ws: ws.close())
 page=ctx.new_page()
 page.on('pageerror',lambda e: errors.append(str(e)))
 page.on('response',lambda x: res.append((x.url.replace(base,''),x.status)))
 c=ctx.new_cdp_session(page);c.send('Network.enable');c.send('Network.setCacheDisabled',{'cacheDisabled':True})
 if slow:
  c.send('Network.emulateNetworkConditions',{'offline':False,'latency':150,'downloadThroughput':200000,'uploadThroughput':75000,'connectionType':'cellular3g'})
  c.send('Emulation.setCPUThrottlingRate',{'rate':4})
 start=time.monotonic(); mounted=None; reason=''
 try:
  page.goto(base+path,wait_until='domcontentloaded',timeout=45000 if slow else 15000)
  page.wait_for_function("document.querySelector('#root')?.childElementCount > 0 && !document.querySelector('#app-skeleton')",timeout=45000 if slow else 15000)
  mounted=round((time.monotonic()-start)*1000)
  page.wait_for_timeout(1400 if not slow else 2500)
 except Exception as e: reason=str(e).splitlines()[0][:180]
 try:
  metrics=page.evaluate("""() => ({
   text:(document.querySelector('#root')?.innerText||'').slice(0,1000),
   paint:performance.getEntriesByType('paint').map(x=>({name:x.name,ms:Math.round(x.startTime)})),
   navigation:performance.getEntriesByType('navigation').map(x=>({dcl:Math.round(x.domContentLoadedEventEnd),load:Math.round(x.loadEventEnd)})),
   scripts:performance.getEntriesByType('resource').filter(x=>/\\.js($|\\?)/.test(x.name)).map(x=>({path:new URL(x.name).pathname,encoded:x.encodedBodySize,transfer:x.transferSize})),
   bodyWidth:document.body.scrollWidth, viewport:innerWidth, rootChildren:document.querySelector('#root')?.childElementCount||0,
   brokenImages:[...document.images].filter(x=>x.complete&&!x.naturalWidth).length})""")
 except Exception as e:metrics={'measurement_error':str(e)}
 if path in ['/', '/auth/login','/services/categories','/autoparts/categories','/privacy-policy'] and not slow:
  try: page.screenshot(path=str(out/(path.strip('/').replace('/','-') or 'home'))+'.png')
  except: pass
 ans={'path':path,'slow':slow,'iteration':idx,'mount_ms':mounted,'errors':errors,'blocked_external_domains':sorted(set(blocked)),'api_503':sum(s==503 for p,s in res),'failed_assets':[p for p,s in res if s>=400 and not p.startswith('/api/') and not p.startswith('/socket.io/')], 'reason':reason,'metrics':metrics}
 results.append(ans)
 print(json.dumps({k:ans[k] for k in ('path','slow','iteration','mount_ms','errors','reason')},ensure_ascii=False),flush=True)
 (out/'result.json').write_text(json.dumps(results,indent=2,ensure_ascii=False))
 ctx.close()
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'])
 if os.getenv('PROBE_ONLY')=='slow':
  for i in range(3):one(browser,'/',True,i)
 else:
  for path in routes:one(browser,path)
  for i in range(3):one(browser,'/',True,i)
 browser.close()
server.shutdown()
# This is a diagnostic fixture, not a substitute for end-to-end staging.
# Report actual failures to CI instead of falsely passing a blank application.
if any(r['mount_ms'] is None or r['errors'] for r in results):
 sys.exit(1)
