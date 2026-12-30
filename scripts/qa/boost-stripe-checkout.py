"""Drive a hosted Stripe test-mode Checkout only, never a live payment."""
import os
import re
import sys
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

url = os.environ["QA_CHECKOUT_URL"]
target = os.environ["QA_CHECKOUT_ORIGIN"]
parsed = urlparse(url)
assert parsed.scheme == "https" and parsed.hostname == "checkout.stripe.com"
assert "cs_test_" in url, "Never enter card data on a live session"
assert target == "http://127.0.0.1:8090"
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    page.goto(url, wait_until="domcontentloaded", timeout=60_000)
    def first_visible(loc):
        for candidate in loc.all():
            if candidate.is_visible():
                return candidate
        return None
    def find(selector, label=None):
        for frame in page.frames:
            loc = first_visible(frame.locator(selector))
            if loc is not None:
                return loc
            if label:
                loc = first_visible(frame.get_by_label(re.compile(label, re.I)))
                if loc is not None:
                    return loc
        return None
    def safe_text(value):
        return re.sub(r"https?://\S+|\S+@\S+|(?:cs|pi|sk|pk)_test_\w+|(?:\d[ -]?){10,}", "[redacted]",str(value))
    def log(*parts):
        print(*[safe_text(x) for x in parts], file=sys.stderr, flush=True)
    def diagnostics():
        # No field values, full checkout URL, customer email or secrets.
        log("Hosted Checkout title:", page.title())
        log("Hosted Checkout host:", urlparse(page.url).hostname)
        for frame in page.frames:
            try:
                fields = frame.locator("input:visible, select:visible, button:visible, [role=radio]:visible").evaluate_all(
                    "(nodes) => nodes.slice(0,45).map(n=>({tag:n.tagName,type:n.getAttribute('type'),id:n.id,name:n.getAttribute('name'),autocomplete:n.getAttribute('autocomplete'),label:n.getAttribute('aria-label'),text:n.tagName==='BUTTON'?(n.innerText||'').slice(0,90):undefined,disabled:n.disabled||n.getAttribute('aria-disabled')==='true',invalid:n.getAttribute('aria-invalid'),validation:n.validationMessage||undefined}))"
                )
                log("Visible checkout controls, frame host",urlparse(frame.url).hostname,fields)
                body=frame.locator("body").inner_text(timeout=2000)
                log("Hosted Checkout text:",body[:1500])
            except Exception:
                pass
    def stop_if_verification():
        # Human verification must be completed manually, never solved or bypassed by CI.
        for frame in page.frames:
            host = urlparse(frame.url).hostname or ""
            try:
                if frame != page.main_frame and not frame.frame_element().is_visible():
                    continue
                visible = frame.locator("body").inner_text(timeout=2000)
                if ((host.endswith(".hcaptcha.com") or host.endswith(".recaptcha.net")) and re.search(r"Please try again|\bVerify\b|Select all|verification", visible, re.I)) or re.search(r"verify (that )?you are human|access denied|unusual traffic", visible, re.I):
                    raise RuntimeError("Checkout requires provider verification; manual sandbox checkout required")
            except RuntimeError:
                raise
            except Exception:
                continue
    def fill(selector, value, required=False, label=None):
        for _ in range(30 if required else 3):
            loc = find(selector,label)
            if loc is not None and loc.is_editable():
                loc.fill(value, timeout=5000)
                return True
            page.wait_for_timeout(1000)
        if required:
            diagnostics()
            raise RuntimeError("Expected a hosted test checkout field, but it did not appear")
        return False
    number_selector="input#cardNumber, input[name='cardNumber'], input[name='cardnumber'], input[autocomplete='cc-number']"
    # Some Checkout layouts collapse Card behind a payment-method selector.
    # Select a visible, exact Card radio/button if present, not a challenge or hidden control.
    for _ in range(10):
        if find(number_selector,r"^card number$") is not None:
            break
        if re.search(r"verify (that )?you are human|captcha|access denied|unusual traffic", page.locator("body").inner_text(timeout=3000), re.I):
            diagnostics()
            raise RuntimeError("Stripe Checkout presented a verification or access restriction; stop automated payment")
        for frame in page.frames:
            choice=first_visible(frame.get_by_role("radio",name=re.compile(r"^card(?: payment)?$",re.I)))
            if choice is None:
                choice=first_visible(frame.get_by_role("button",name=re.compile(r"^card(?: payment)?$",re.I)))
            if choice is not None:
                choice.click(timeout=5000)
                break
        page.wait_for_timeout(1000)
    stop_if_verification()
    # Stripe's documented synthetic test card only.
    fill(number_selector,"4242424242424242",True,r"^card number$")
    fill("input#cardExpiry, input[name='cardExpiry'], input[name='exp-date'], input[autocomplete='cc-exp']","1234",True,r"expir|mm / yy")
    fill("input#cardCvc, input[name='cardCvc'], input[name='cvc'], input[autocomplete='cc-csc']","123",True,r"cvc|security code")
    fill("input#billingName, input[name='billingName'], input[autocomplete='cc-name'], input[autocomplete='name']","Flexa Sandbox QA",label=r"cardholder name|name on card|full name")
    country=find("select#billingCountry, select[autocomplete='country'], select[autocomplete='billing country'], select[name='country']")
    if country is not None:
        country.select_option("US")
    fill("input#billingPostalCode, input[autocomplete='postal-code'], input[autocomplete='billing postal-code'], input[name='postalCode']","33401",label=r"zip|postal code")
    fill("input#email, input[autocomplete='email']","qa-boost@example.com")
    fill("input#billingAddressLine1, input[name='billingAddressLine1'], input[autocomplete='address-line1']", "100 Test Street",label=r"^address line 1$|^street address$")
    fill("input#billingLocality, input[name='billingLocality'], input[autocomplete='address-level2']", "West Palm Beach",label=r"^city$")
    state=find("select#billingAdministrativeArea, select[autocomplete='address-level1']")
    if state is not None:
        try:
            state.select_option("FL")
        except Exception:
            pass
    # Only select the actual card form submit, never Link or another wallet.
    pay=None
    for _ in range(20):
        stop_if_verification()
        for frame in page.frames:
            if first_visible(frame.locator(number_selector)) is None:
                continue
            for candidate in frame.locator("button[type='submit'], input[type='submit']").all():
                if not candidate.is_visible() or not candidate.is_enabled():
                    continue
                label = candidate.get_attribute("aria-label") or candidate.inner_text() or candidate.get_attribute("value") or ""
                if re.fullmatch(r"\s*(?:Pay(?:\s+(?:US\$|\$)\s*[\d,.]+)?|Payer|Peye|Confirm payment|Complete payment)\s*", label, re.I):
                    if (candidate.get_attribute("name") or "") == "pay_with_link_arrow":
                        continue
                    pay=candidate
                    break
            if pay is not None:
                break
        if pay is not None:
            break
        page.wait_for_timeout(1000)
    if pay is None:
        diagnostics()
        raise RuntimeError("No enabled hosted Checkout payment submit control")
    try:
        log("Selected actual payment control", pay.evaluate("(n)=>({tag:n.tagName,id:n.id,name:n.getAttribute('name'),text:n.innerText,label:n.getAttribute('aria-label'),type:n.getAttribute('type')})"))
        diagnostics()
        stop_if_verification()
        pay.click(timeout=15000)
        for _ in range(60):
            if page.url.startswith(target+"/boost/"):
                break
            stop_if_verification()
            page.wait_for_timeout(1000)
        else:
            raise RuntimeError("Checkout did not return to the sandbox app")
    except Exception:
        diagnostics()
        raise
    assert page.url.startswith(target+"/boost/")
    browser.close()
