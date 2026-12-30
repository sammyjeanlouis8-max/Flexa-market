"""Drive a hosted Stripe test-mode Checkout only, never a live payment."""
import os
import re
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
    def diagnostics():
        # Do not print the Checkout URL, customer email, field values or secrets.
        print("Hosted Checkout title:", page.title())
        print("Hosted Checkout host:", urlparse(page.url).hostname)
        for frame in page.frames:
            try:
                fields = frame.locator("input:visible, select:visible, button:visible, [role=radio]:visible").evaluate_all(
                    "(nodes) => nodes.slice(0,40).map(n=>({tag:n.tagName,type:n.getAttribute('type'),id:n.id,name:n.getAttribute('name'),autocomplete:n.getAttribute('autocomplete'),label:n.getAttribute('aria-label')}))"
                )
                print("Visible checkout controls:",fields)
            except Exception:
                pass
        try:
            body=page.locator("body").inner_text(timeout=2000)
            body=re.sub(r"https?://\S+|\S+@\S+|cs_test_\w+", "[redacted]",body)
            print("Hosted Checkout text:",body[:900])
        except Exception:
            pass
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
    # Stripe's documented synthetic test card only.
    fill(number_selector,"4242424242424242",True,r"^card number$")
    fill("input#cardExpiry, input[name='cardExpiry'], input[name='exp-date'], input[autocomplete='cc-exp']","1234",True,r"expir|mm / yy")
    fill("input#cardCvc, input[name='cardCvc'], input[name='cvc'], input[autocomplete='cc-csc']","123",True,r"cvc|security code")
    fill("input#billingName, input[autocomplete='cc-name']","Flexa Sandbox QA",label=r"cardholder name|name on card")
    country=find("select#billingCountry, select[autocomplete='country']")
    if country is not None:
        country.select_option("US")
    fill("input#billingPostalCode, input[autocomplete='postal-code']","33401",label=r"zip|postal code")
    fill("input#email, input[autocomplete='email']","qa-boost@example.invalid")
    # Checkout can host its form and submit action in a frame.
    pay=None
    for _ in range(20):
        for frame in page.frames:
            pay=first_visible(frame.get_by_role("button",name=re.compile(r"^(Pay|Payer|Peye)(?:\s|$)|^Confirm payment$|^Complete payment$",re.I)))
            if pay is None:
                pay=first_visible(frame.locator("button[type='submit'], input[type='submit'], button[data-testid='hosted-payment-submit-button'], button.SubmitButton"))
            if pay is not None and pay.is_enabled():
                break
            pay=None
        if pay is not None:
            break
        page.wait_for_timeout(1000)
    if pay is None:
        diagnostics()
        raise RuntimeError("No enabled hosted Checkout payment submit control")
    try:
        pay.click(timeout=15000)
        page.wait_for_url(target+"/boost/**",timeout=120000)
    except Exception:
        diagnostics()
        raise
    assert page.url.startswith(target+"/boost/")
    browser.close()
