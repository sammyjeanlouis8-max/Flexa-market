"""One bounded, isolated browser case: never requests marketplace production."""
import gzip, json, mimetypes, sys, threading, time, urllib.parse
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from playwright.sync_api import sync_playwright

root = Path(sys.argv[1]).resolve()
path = sys.argv[2]
slow = sys.argv[3] == "slow"
iteration = int(sys.argv[4])
result = {"route": path, "slow": slow, "iteration": iteration, "scope": "isolated static build; HTTP 503 mock API"}
cache = {}
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_): pass
    def reply(self, status, data, mt, compressed=False):
        self.send_response(status)
        self.send_header("Content-Type", mt)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        if compressed: self.send_header("Content-Encoding", "gzip")
        self.end_headers()
        try: self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError): pass
    def do_GET(self):
        p = urllib.parse.urlsplit(self.path).path
        if p.startswith(("/api/", "/socket.io/")):
            return self.reply(503, b'{"error":"synthetic offline backend"}', "application/json")
        f = (root / p.lstrip("/")).resolve()
        if not f.is_relative_to(root): return self.send_error(403)
        if not f.is_file():
            if "." in Path(p).name: return self.send_error(404)
            f = root / "index.html"
        if f not in cache:
            b = f.read_bytes()
            compress = f.suffix in (".js", ".css", ".html", ".json", ".svg")
            cache[f] = (gzip.compress(b, compresslevel=6) if compress else b,
                        mimetypes.guess_type(str(f))[0] or "application/octet-stream", compress)
        self.reply(200, *cache[f])
    def do_POST(self): self.reply(503, b'{"error":"synthetic offline backend"}', "application/json")
    do_PATCH = do_PUT = do_DELETE = do_POST

server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"
print("QA_CASE_START " + json.dumps(result), flush=True)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, timeout=15000, args=[
            "--no-sandbox", "--disable-dev-shm-usage",
            "--disable-background-networking", "--no-proxy-server",
            "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"
        ])
        ctx = browser.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True,
                                  locale="en-US", service_workers="block")
        ctx.set_default_timeout(8000)
        blocked, errors, responses = [], [], []
        def guard(r):
            u = urllib.parse.urlsplit(r.request.url)
            if u.scheme == "http" and u.hostname == "127.0.0.1" and u.port == server.server_port:
                r.continue_()
            else:
                blocked.append(u.netloc)
                r.abort()
        ctx.route("**/*", guard)
        ctx.route_web_socket("**/*", lambda ws: ws.close())
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)[:240]))
        page.on("response", lambda r: responses.append((urllib.parse.urlsplit(r.url).path, r.status)))
        cdp = ctx.new_cdp_session(page)
        cdp.send("Network.enable")
        cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
        if slow:
            cdp.send("Network.emulateNetworkConditions", {"offline":False, "latency":150,
                    "downloadThroughput":200000, "uploadThroughput":75000, "connectionType":"cellular3g"})
            cdp.send("Emulation.setCPUThrottlingRate", {"rate":4})
        time0 = time.monotonic()
        page.goto(base + path, wait_until="commit", timeout=10000)
        page.wait_for_function("""() => {
          const r=document.querySelector('#root');
          return r && r.childElementCount > 0 && !document.querySelector('#app-skeleton') &&
                 (r.innerText||'').trim().length>2
        }""", timeout=26000 if slow else 13000)
        result["mount_ms"] = round((time.monotonic()-time0)*1000)
        result["metrics"] = page.evaluate("""() => ({
          rootText: (document.querySelector('#root')?.innerText||'').trim().slice(0,180),
          viewport: innerWidth, bodyWidth: document.body.scrollWidth,
          firstContentfulPaintMs: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0),
          firstScriptsGzipBytes: performance.getEntriesByType('resource').filter(x=>/\\.js($|\\?)/.test(x.name)).reduce((n,x)=>n+x.encodedBodySize,0)
        })""")
        result["pageErrors"] = errors
        result["blockedExternalHosts"] = sorted(set(blocked))
        result["syntheticApi503"] = sum(s==503 for _,s in responses)
        result["failedAssets"] = [p for p,s in responses if s>=400 and not p.startswith(("/api/", "/socket.io/"))]
        result["outcome"] = "MOUNTED_WITHOUT_JS_ERROR" if not errors else "JS_ERROR"
        print("QA_CASE_RESULT " + json.dumps(result, ensure_ascii=False), flush=True)
        ctx.close()
        browser.close()
except Exception as exc:
    result.update(outcome="BLOCKED_OR_FAILED", reason=str(exc).splitlines()[0][:240])
    print("QA_CASE_RESULT " + json.dumps(result, ensure_ascii=False), flush=True)
    sys.exit(1)
finally:
    server.shutdown()
if result.get("pageErrors") or result.get("failedAssets"):
    sys.exit(1)
