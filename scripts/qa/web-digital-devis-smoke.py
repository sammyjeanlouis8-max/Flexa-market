"""Digital quote checkout UI on mobile and desktop Chromium; no live API or Stripe traffic."""
import os, json, mimetypes
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

root=(Path(__file__).resolve().parents[2]/"artifacts/marketplace/dist/public").resolve()
origin="https://flexa.qa.test"
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("QA_CHROMIUM_PATH"), headless=True, args=["--no-sandbox","--disable-dev-shm-usage"])
    for viewport in [{"width":390,"height":844},{"width":1440,"height":900}]:
        context=browser.new_context(viewport=viewport,locale="fr-FR",service_workers="block")
        calls=[]
        quote={"status":"pending","amountCents":2500,"amountPaidCents":0,"currency":"USD","allowedMethods":["stripe","fm_card"],"paymentIntentId":None,"paymentIntentStatus":None,"paymentIntentAmountCents":None,"clientSecret":None}
        deny=False
        def handler(route):
            req=route.request
            u=urlparse(req.url)
            if u.netloc != "flexa.qa.test": return route.abort()
            path=u.path
            if path.startswith("/api/"):
                if path.endswith("/payment-requests/25/status"):
                    if deny: return route.fulfill(status=403,json={"error":"Only the client can read this devis"})
                    return route.fulfill(json=quote)
                if path.endswith("/payment-requests/25/checkout"):
                    body=json.loads(req.post_data)
                    calls.append(body)
                    if body["method"]=="fm_card":
                        assert body["confirm"] and body["idempotencyKey"]
                        quote.update(status="paid",amountPaidCents=2500)
                        return route.fulfill(json={"status":"paid","remainingCents":0,"amountCents":2500,"method":"fm_card"})
                    # Verify the Stripe initiation without contacting payment systems
                    # or embedding a fake card form as a successful payment.
                    return route.fulfill(status=502,json={"error":"QA Stripe unavailable"})
                if path=="/api/auth/me":
                    return route.fulfill(json={"id":7,"name":"QA Client","country":"Haiti","role":"user","preferredLanguage":"fr"})
                return route.fulfill(json={"items":[],"products":[],"notifications":[],"count":0,"enabled":True})
            file=(root/path.lstrip("/")).resolve()
            if file!=root and root not in file.parents: return route.abort()
            if not file.is_file():file=root/"index.html"
            return route.fulfill(body=file.read_bytes(),content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        context.route("**/*",handler)
        context.add_init_script("""localStorage.setItem('flexamarket_token','qa-only-mock-token'); localStorage.setItem('flexamarket_lang','fr'); localStorage.setItem('flexamarket_lang_modal_dismissed','1');""")
        page=context.new_page()
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(origin+"/services/digital/devis-pay?id=25&amount=999",wait_until="domcontentloaded")
        expect(page.get_by_test_id("digital-devis-amount")).to_have_text("US$ 25.00",timeout=30000)
        expect(page.get_by_test_id("digital-pay-stripe")).to_be_visible()
        expect(page.get_by_test_id("digital-pay-fm-card")).to_be_visible()
        assert calls==[]
        page.get_by_test_id("digital-pay-fm-card").click()
        assert calls==[]
        page.get_by_test_id("digital-pay-fm-confirm").click()
        expect(page.get_by_text("Paiement FM Card confirmé.")).to_be_visible()
        assert len(calls)==1 and calls[0]["method"]=="fm_card"
        print("PASS Haiti-to-Haiti: server amount, both methods, explicit one-time FM Card confirmation",viewport,flush=True)
        quote.update(status="pending",amountPaidCents=0,allowedMethods=["stripe"])
        page.goto(origin+"/services/digital/devis-pay?id=25",wait_until="domcontentloaded")
        expect(page.get_by_test_id("digital-devis-amount")).to_have_text("US$ 25.00",timeout=30000)
        expect(page.get_by_test_id("digital-pay-fm-card")).to_have_count(0)
        page.get_by_test_id("digital-pay-stripe").click()
        expect(page.get_by_role("alert")).to_have_text("QA Stripe unavailable")
        assert calls[-1]["method"]=="stripe" and calls[-1]["mode"]=="full"
        print("PASS cross-border: Stripe only; no zero amount; authorized API initiation",viewport,flush=True)
        deny=True
        page.reload(wait_until="domcontentloaded")
        expect(page.get_by_text("Only the client can read this devis")).to_be_visible(timeout=30000)
        expect(page.get_by_test_id("digital-devis-amount")).to_have_text("—")
        expect(page.get_by_test_id("digital-pay-stripe")).to_have_count(0)
        expect(page.get_by_test_id("digital-pay-fm-card")).to_have_count(0)
        print("PASS unauthorized client: no false zero amount or payment form",viewport,flush=True)
        assert not errors, errors
        context.close()
    browser.close()
