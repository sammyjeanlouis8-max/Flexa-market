"""Exercise actual web components against synthetic API responses, never a real provider."""
import os, json, mimetypes, re, time
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

root = (Path(__file__).resolve().parents[2] / "artifacts/marketplace/dist/public").resolve()
origin = "https://flexa.qa.test"
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for viewport in [{"width":390,"height":844},{"width":1440,"height":900}]:
        for country, withdrawals_enabled in [("Haiti", True), ("Haiti", False), ("United States", True)]:
            context = browser.new_context(viewport=viewport, locale="fr-FR", service_workers="block")
            calls = []
            balance = dict(balanceUsd=100, availableUsd=100, securityBalance=0, firstRechargeDone=True, balanceHtg=13000, balanceDop=0, rateHtgToUsd=130, cashoutRateHtgToUsd=130, rateDopToUsd=60, bonusPct=0, accountNumber="QA-TEST",promoBalance=0,unlockedBalance=0,newUnlockableUsd=0,totalRealBoostSpend=0)
            def handle(route):
                req = route.request
                url = urlparse(req.url)
                if url.netloc != "flexa.qa.test":
                    return route.abort()
                path = url.path
                if path.startswith("/api/"):
                    if path == "/api/auth/me":
                        # Exercise a cold token-only session before profile hydration.
                        time.sleep(0.75)
                        return route.fulfill(json={"id":7,"name":"QA Seller","fullName":"QA Seller","country":country,"role":"user","preferredLanguage":"fr","phone":"+50937000000","email":"qa@example.invalid","city":"Port-au-Prince","isVerified":True,"isBanned":False,"isRestricted":False,"profileCompleted":True})
                    if path == "/api/wallet/balance":
                        return route.fulfill(json=balance)
                    if path == "/api/wallet/history":
                        return route.fulfill(json={"transactions":[],"totalIn":100,"totalOut":0,"count":0})
                    if path == "/api/wallet/referral":
                        return route.fulfill(json={"referralCode":"QA","usedPromoCode":False,"totalReferred":0,"bonusesPaid":0,"pendingBonuses":0,"bonusPerReferral":0,"minRechargeForBonus":0,"totalEarnedUsd":0,"greenBalanceUsd":0,"pendingBalanceUsd":0,"promoBalance":0,"unlockedBalance":0})
                    if path == "/api/wallet/haiti/providers":
                        return route.fulfill(json={"moncash":{"ready":True,"newWithdrawalsEnabled":withdrawals_enabled},"natcash":{"ready":False}})
                    if path == "/api/cashout/my":
                        return route.fulfill(json=[])
                    if path == "/api/otp/send":
                        calls.append(("send",json.loads(req.post_data)))
                        return route.fulfill(json={"ok":True})
                    if path == "/api/otp/verify":
                        calls.append(("verify",json.loads(req.post_data)))
                        return route.fulfill(json={"ok":True,"withdrawalToken":"qa-only-withdrawal-token"})
                    if path == "/api/cashout/request":
                        calls.append(("withdrawal",json.loads(req.post_data)))
                        # Simulate an accepted request that is not yet paid.
                        balance.update(balanceUsd=80,availableUsd=80)
                        return route.fulfill(json={"ok":True,"requestId":123,"payoutStatus":"pending","payoutAmountHtg":2548})
                    if path == "/api/wallet/haiti/quote":
                        amount = float(json.loads(req.post_data)["amountUsd"])
                        return route.fulfill(json={"amountUsd":amount,"feeUsd":round(amount*.02,2),"netAmountUsd":round(amount*.98,2),"amountHtg":round(amount*.98*130),"rateUsed":130})
                    if path == "/api/wallet/haiti/reconcile":
                        return route.fulfill(json={"reconciled":0})
                    return route.fulfill(json={"items":[],"products":[],"notifications":[],"count":0,"enabled":True})
                file = (root/path.lstrip("/")).resolve()
                if file != root and root not in file.parents:
                    return route.abort()
                if not file.is_file():
                    file = root/"index.html"
                return route.fulfill(body=file.read_bytes(),content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
            context.route("**/*", handle)
            context.add_init_script("""localStorage.setItem('flexamarket_token','qa-only-mock-token'); localStorage.setItem('flexamarket_lang','fr'); localStorage.setItem('flexamarket_lang_modal_dismissed','1');""")
            page = context.new_page()
            page.goto(origin+"/wallet",wait_until="domcontentloaded")
            # Navigate using the user-visible combined recharge/withdraw entry.
            try:
                page.get_by_role("button",name=re.compile(r"Recharge\s*·\s*Cash Out",re.I)).click(timeout=30000)
            except Exception:
                print("QA page:",page.url, page.locator("body").inner_text()[:900],flush=True)
                raise
            expect(page).to_have_url(origin+"/wallet")
            expect(page.get_by_test_id("wallet-choice-cashout")).to_be_visible()
            if country == "Haiti":
                expect(page.get_by_test_id("wallet-choice-recharge")).to_contain_text("MonCash")
            if country != "Haiti" or not withdrawals_enabled:
                expect(page.get_by_test_id("wallet-choice-cashout")).not_to_contain_text("MonCash")
                page.get_by_test_id("wallet-choice-cashout").click()
                expect(page.get_by_role("button",name=re.compile("MonCash",re.I))).to_have_count(0)
                assert not calls
                print("PASS new MonCash withdrawals unavailable", country, withdrawals_enabled, viewport, flush=True)
                context.close()
                continue
            expect(page.get_by_test_id("wallet-choice-cashout")).to_contain_text("MonCash")
            page.get_by_test_id("wallet-choice-cashout").click()
            expect(page.get_by_role("button",name=re.compile("MonCash",re.I))).to_be_visible()
            expect(page.get_by_role("button",name=re.compile("NatCash",re.I))).to_have_count(0)
            submit = page.get_by_role("button",name="Continuer — Vérifier le téléphone")
            expect(submit).to_be_disabled()
            page.get_by_placeholder("0.00").fill("101")
            page.locator("#moncash-first-name").fill("QA")
            page.locator("#moncash-last-name").fill("Seller")
            page.get_by_placeholder("+509 3612 3456").fill("+50937000000")
            expect(submit).to_be_disabled()
            page.get_by_placeholder("0.00").fill("20")
            expect(submit).to_be_enabled()
            submit.click()
            assert not calls, "Withdrawal/OTP must not be sent without explicit confirmation"
            expect(page.get_by_text("QA Seller",exact=True)).to_be_visible()
            page.get_by_placeholder("+509XXXXXXXX").locator("..").get_by_role("button",name="Envoyer le code",exact=True).click()
            expect(page.get_by_placeholder("000000")).to_be_visible()
            assert [call[0] for call in calls] == ["send"]
            page.get_by_placeholder("000000").fill("123456")
            page.get_by_role("button",name="Vérifier et soumettre").click()
            expect(page.get_by_text("En attente chez MonCash",exact=True)).to_be_visible()
            assert [call[0] for call in calls] == ["send","verify","withdrawal"]
            payload = calls[-1][1]
            assert payload["amountUsd"] == 20 and payload["method"] == "moncash"
            assert payload["withdrawalToken"] == "qa-only-withdrawal-token" and payload["idempotencyKey"]
            assert payload["recipientFirstName"] == "QA" and payload["recipientLastName"] == "Seller"
            print("PASS Haiti: MonCash only, balance bound, OTP and once-only submission, pending-not-paid",viewport,flush=True)
            context.close()
    browser.close()
