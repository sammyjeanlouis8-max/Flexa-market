"""Built Web UI with mocked API only; no real payments or external traffic."""
import json, mimetypes, os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

root = Path(os.environ.get("QA_WEB_ROOT", str(Path(__file__).resolve().parents[2] / "artifacts/marketplace/dist/public"))).resolve()
origin = "https://flexa.qa.test"
user = {"id":7,"name":"QA Seller","email":"qa@example.invalid","country":"United States","role":"user","preferredLanguage":"en","isVerified":True,"isBanned":False,"isRestricted":False}
listing = {"id":42,"sellerId":7,"title":"QA listing","description":"QA only","price":10,"currency":"USD","images":[],"status":"available","isBoosted":False}
cases = [
    ("paid video", 200, {"activated":True,"listingId":42,"plan":"1day","durationDays":1,"hasVideo":True}, "1 day", True),
    ("paid photo", 200, {"activated":True,"listingId":42,"plan":"7day","durationDays":7,"hasVideo":False}, "7 days", True),
    ("unpaid", 200, {"activated":False}, None, True),
    ("wrong listing", 200, {"activated":True,"listingId":99,"plan":"1day","durationDays":1,"hasVideo":True}, None, True),
    ("verification error", 500, {"error":"QA verification failed"}, None, True),
    ("no session token", 200, {"activated":True,"listingId":42,"plan":"1day","durationDays":1,"hasVideo":True}, None, False),
]
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("QA_CHROMIUM_PATH"), headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    for label,status,reply,duration,authenticated in cases:
        context=browser.new_context(viewport={"width":390,"height":844},locale="en-US",service_workers="block")
        calls=[]
        def handler(route):
            req=route.request
            u=urlparse(req.url)
            if u.netloc!="flexa.qa.test": return route.abort()
            path=u.path
            if path.startswith("/api/"):
                if path=="/api/boost/verify-stripe-payment":
                    assert req.method=="POST"
                    calls.append(json.loads(req.post_data))
                    assert req.headers.get("authorization")=="Bearer qa-boost-mock-token"
                    return route.fulfill(status=status,json=reply)
                if path=="/api/auth/me":
                    return route.fulfill(status=200 if authenticated else 401,json=user if authenticated else {"error":"Unauthorized"})
                if path=="/api/listings/42": return route.fulfill(json=listing)
                if path=="/api/boost/my-active": return route.fulfill(json={"boosts":[]})
                return route.fulfill(json={"items":[],"products":[],"listings":[],"notifications":[],"count":0,"enabled":True})
            file=(root/path.lstrip("/")).resolve()
            if file!=root and root not in file.parents: return route.abort()
            if not file.is_file(): file=root/"index.html"
            return route.fulfill(body=file.read_bytes(),content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        context.route("**/*",handler)
        context.add_init_script("localStorage.setItem('flexamarket_lang','en'); localStorage.setItem('flexamarket_lang_modal_dismissed','1');" + ("localStorage.setItem('flexamarket_token','qa-boost-mock-token');" if authenticated else ""))
        page=context.new_page()
        page.goto(origin+"/boost/42?boost_success=1&session_id=cs_test_qaMock&return_app=1",wait_until="domcontentloaded")
        if duration:
            expect(page.locator(".bl-terminal h1")).to_contain_text("You're Live",timeout=25000)
            expect(page.locator(".bl-terminal .sub")).to_contain_text(duration)
            expect(page.get_by_text("{{days}}",exact=False)).to_have_count(0)
            assert "session_id" not in page.url
            if label=="paid photo":
                expect(page.get_by_text("Visible in the video feed",exact=False)).to_have_count(0)
        else:
            expect(page.get_by_test_id("button-retry-boost-verification")).to_be_visible(timeout=25000)
            expect(page.get_by_text("You're Live",exact=False)).to_have_count(0)
            assert "session_id=" in page.url
            if authenticated:
                with page.expect_response(lambda response: response.url == origin+"/api/boost/verify-stripe-payment", timeout=10000):
                    page.get_by_test_id("button-retry-boost-verification").click()
                expect(page.get_by_test_id("button-retry-boost-verification")).to_be_visible(timeout=10000)
                assert len(calls)>=2
        if authenticated:
            assert calls and all(c=={"sessionId":"cs_test_qaMock","listingId":42} for c in calls)
        else:
            assert not calls
        print("PASS mocked checkout return:",label,flush=True)
        context.close()
    browser.close()
