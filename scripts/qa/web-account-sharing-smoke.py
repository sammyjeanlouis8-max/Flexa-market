"""Local-build web registration UI with synthetic API responses; never makes real network or account changes."""
import json, mimetypes, os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
root=Path(os.environ.get("QA_WEB_ROOT", str(Path(__file__).resolve().parents[2] / "artifacts/marketplace/dist/public"))).resolve()
output=Path(os.environ.get("QA_SCREENSHOTS", "/tmp/flexa-sharing-screenshots"))
output.mkdir(parents=True, exist_ok=True)
origin="https://flexa.qa.test"
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("QA_CHROMIUM_PATH"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    for viewport in [{"width":390,"height":844},{"width":412,"height":915},{"width":1440,"height":900}]:
        context=browser.new_context(viewport=viewport,locale="en-US",service_workers="block")
        calls=[]
        users={}
        state={"rate_limit":False,"server_error":False}
        def handler(route):
            req=route.request
            u=urlparse(req.url)
            if u.netloc!="flexa.qa.test": return route.abort()
            path=u.path
            if path.startswith("/api/"):
                if path=="/api/auth/register" and req.method=="POST":
                    body=json.loads(req.post_data)
                    calls.append(body)
                    if state["rate_limit"]:
                        return route.fulfill(status=429,headers={"Retry-After":"600"},json={"error":"Too many attempts. Please wait 10 minute(s) and try again.","code":"REGISTRATION_RATE_LIMITED","retryAfterSeconds":600})
                    if state["server_error"]:
                        return route.fulfill(status=503,json={"error":"Unavailable"})
                    i=len(calls)
                    user={"id":i,"name":body["name"],"email":body["email"],"country":body["country"],"role":"user","preferredLanguage":"en","isVerified":True,"isBanned":False,"isRestricted":False}
                    token=f"qa-mock-token-{i}"
                    users[token]=user
                    code=body.get("promoCode")
                    promo_status="applied" if code=="VALID123" else "invalid" if code else "not_provided"
                    return route.fulfill(status=201,json={"user":user,"token":token,"flagged":i==2,"promoCodeStatus":promo_status})
                if path=="/api/auth/me":
                    token=req.headers.get("authorization","").replace("Bearer ","")
                    if token not in users: return route.fulfill(status=401,json={"error":"Unauthorized"})
                    return route.fulfill(json=users[token])
                return route.fulfill(json={"items":[],"products":[],"listings":[],"notifications":[],"count":0,"enabled":True})
            file=(root/path.lstrip("/")).resolve()
            if file!=root and root not in file.parents: return route.abort()
            if not file.is_file():file=root/"index.html"
            return route.fulfill(body=file.read_bytes(),content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        context.route("**/*",handler)
        context.add_init_script("""localStorage.setItem('flexamarket_lang','en'); localStorage.setItem('flexamarket_lang_modal_dismissed','1');""")
        page=context.new_page()
        def register(index,promo=None):
            page.goto(origin+"/auth/register",wait_until="domcontentloaded")
            expect(page.get_by_test_id("input-name")).to_be_visible(timeout=25000)
            page.get_by_test_id("input-name").fill("QA Shared "+str(index))
            page.get_by_test_id("input-email").fill(f"qa-shared-{index}@example.invalid")
            page.get_by_test_id("input-password").fill("Test-Account1234")
            page.get_by_test_id("input-confirm-password").fill("Test-Account1234")
            page.get_by_test_id("select-country").select_option("Haiti")
            page.get_by_test_id("input-register-city").fill("Port-au-Prince")
            if promo is not None: page.get_by_test_id("input-promo-code").fill(promo)
            page.get_by_role("checkbox").check()
            page.get_by_test_id("button-register").scroll_into_view_if_needed()
            assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 2")
            if index==1: page.screenshot(path=str(output / f"register-{viewport['width']}.png"),full_page=True)
            page.get_by_test_id("button-register").click()
        register(1)
        page.wait_for_function("localStorage.getItem('flexamarket_token') === 'qa-mock-token-1'",timeout=10000)
        # Isolate the next mocked session while preserving the same browser fingerprint.
        page.evaluate("""() => { const id = localStorage.getItem('bh_device_id'); localStorage.clear(); localStorage.setItem('bh_device_id',id); }""")
        context.clear_cookies()
        register(2)
        page.wait_for_function("localStorage.getItem('flexamarket_token') === 'qa-mock-token-2'",timeout=10000)
        assert len(calls)==2 and calls[0]["deviceId"]==calls[1]["deviceId"] and calls[0]["email"]!=calls[1]["email"]
        assert len(calls[0]["deviceId"])>=8
        page.evaluate("""() => { const id = localStorage.getItem('bh_device_id'); localStorage.clear(); localStorage.setItem('bh_device_id',id); }""")
        context.clear_cookies()
        state["rate_limit"]=True
        register(3)
        expect(page.get_by_text("Too many attempts",exact=False).first).to_be_visible(timeout=10000)
        assert page.evaluate("localStorage.getItem('flexamarket_token') === null")
        expect(page.get_by_text("10 minute(s)",exact=False).first).to_be_visible()
        assert len(calls)==3
        page.screenshot(path=str(output / f"cooldown-{viewport['width']}.png"), full_page=True)
        state["rate_limit"]=False
        state["server_error"]=True
        register(4)
        expect(page.get_by_text("temporarily unavailable",exact=False).first).to_be_visible(timeout=10000)
        page.wait_for_timeout(2000)
        assert len(calls)==4, "Registration POST must not replay after 503"
        assert page.evaluate("localStorage.getItem('flexamarket_token') === null")
        state["server_error"]=False
        for index,code,message in [(5,"FAKE1234","The promo code was not applied."),(6,"BAD-123","The promo code was not applied."),(7,"VALID123","Referral code applied.")]:
            page.evaluate("""() => { const id=localStorage.getItem('bh_device_id'); localStorage.clear(); localStorage.setItem('bh_device_id',id); }""")
            context.clear_cookies()
            register(index,code)
            page.wait_for_function(f"localStorage.getItem('flexamarket_token') === 'qa-mock-token-{index}'",timeout=10000)
            assert calls[-1]["promoCode"]==code
            assert len(calls)==index, "Optional promo registration must not replay"
            expect(page.get_by_text(message,exact=False).first).to_be_visible(timeout=10000)
        print("PASS",viewport,"optional promo codes, separate shared-device accounts, registration cooldown and single-submit",flush=True)
        context.close()
    browser.close()

# Reuse the existing isolated browser CI environment to verify the staff Access Center.
import runpy
runpy.run_path(str(Path(__file__).with_name("web-admin-access-smoke.py")), run_name="__main__")
