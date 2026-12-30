"""Drive the real Stripe hosted test-mode Checkout on the isolated CI runner."""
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
    def find(selector):
        for frame in page.frames:
            loc = frame.locator(selector)
            if loc.count() and loc.first.is_visible():
                return loc.first
        return None
    def fill(selector, value, required=False):
        for _ in range(30 if required else 3):
            loc = find(selector)
            if loc is not None:
                loc.fill(value, timeout=5000)
                return True
            page.wait_for_timeout(1000)
        if required:
            raise RuntimeError("Expected a hosted test checkout field, but it did not appear")
        return False
    # Stripe test card only. No real customer/payment data.
    fill("input#cardNumber, input[autocomplete='cc-number']", "4242424242424242", True)
    fill("input#cardExpiry, input[autocomplete='cc-exp']", "1234", True)
    fill("input#cardCvc, input[autocomplete='cc-csc']", "123", True)
    fill("input#billingName, input[autocomplete='cc-name']", "Flexa Sandbox QA")
    country = find("select#billingCountry, select[autocomplete='country']")
    if country is not None:
        country.select_option("US")
    fill("input#billingPostalCode, input[autocomplete='postal-code']", "33401")
    fill("input#email, input[autocomplete='email']", "qa-boost@example.invalid")
    pay = page.get_by_role("button", name=re.compile(r"^(Pay|Payer|Peye)(?:\s|$)",re.I))
    if pay.count() == 0:
        pay = page.locator("button[type='submit']")
    pay.first.click(timeout=15000)
    # Return to the isolated runner only; provider state is checked separately.
    page.wait_for_url(target + "/boost/**", timeout=120000)
    assert page.url.startswith(target + "/boost/")
    browser.close()
