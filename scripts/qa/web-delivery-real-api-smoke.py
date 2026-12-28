"""Real browser + real API + disposable PostgreSQL; never targets production."""
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

origin = "http://127.0.0.1:8080"
out = Path(os.environ["QA_SCREENSHOTS"])
out.mkdir(parents=True, exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])

    def session(label, width, height):
        ctx = browser.new_context(viewport={"width": width, "height": height},
                                  locale="ht-HT", service_workers="block")
        ctx.route("**/*", lambda r: r.continue_() if urlparse(r.request.url).netloc == "127.0.0.1:8080" else r.abort())
        health = ctx.request.get(origin + "/qa-health")
        assert health.ok and health.json()["environment"] == "device-qa"
        login = ctx.request.post(origin + "/api/auth/login", data={
            "email": f"qa-{label}@example.invalid", "password": os.environ["QA_PASSWORD"],
            "eulaAccepted": True, "deviceId": f"isolated-web-test-{label}",
        })
        assert login.ok, f"QA login failed: {login.status}"
        token = login.json()["token"]
        ctx.add_init_script("localStorage.setItem('flexamarket_token', " + json.dumps(token) + ");"
                            "localStorage.setItem('flexamarket_lang','ht');"
                            "localStorage.setItem('flexamarket_lang_modal_dismissed','1');")
        headers = {"Authorization": "Bearer " + token}
        profile = ctx.request.get(origin + "/api/admin/me", headers=headers)
        assert profile.ok and profile.json()["permissions"]["deliveryFinancialActions"] == (label != "web")
        return ctx, headers

    admin, admin_auth = session("web", 412, 915)
    first, first_auth = session("iphone", 1440, 900)
    other, other_auth = session("android", 390, 844)
    listing = admin.request.get(origin + "/api/admin/deliveries", headers=admin_auth)
    assert listing.ok
    rows = listing.json()["deliveries"]
    assert len(rows) == 3 and all(d["status"] == "arrived" and d["forceReview"] is None for d in rows)
    delivery = rows[0]["id"]
    api = f"{origin}/api/admin/deliveries/{delivery}"
    link = f"{origin}/admin/deliveries?reviewId={delivery}"
    assert admin.request.post(api + "/force-complete", headers=admin_auth).status == 403
    assert first.request.post(api + "/force-complete", headers=first_auth).status == 409
    assert first.request.post(api + "/cancel", headers=first_auth).status == 403
    assert first.request.post(origin + "/api/stripe/webhook", data={}).status == 403
    assert first.request.get(origin + "/api/admin/users", headers=first_auth).status == 403
    print("PASS actual login, role permissions and QA isolation", flush=True)

    def page_for(ctx, label):
        page = ctx.new_page()
        page.on("dialog", lambda d: d.accept())
        page.goto(link, wait_until="domcontentloaded")
        card = page.locator("article").filter(has_text="QA Synthetic Seller")
        expect(card).to_have_count(1, timeout=30000)
        expect(card).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 2")
        card.scroll_into_view_if_needed()
        page.screenshot(path=str(out / f"{label}.png"))
        return page, card

    ap, ac = page_for(admin, "01-admin")
    submit = ac.get_by_role("button", name="Voye demann verifye", exact=True)
    expect(submit).to_be_disabled(timeout=15000)
    expect(ac.get_by_role("button", name="Fòse fini", exact=True)).to_have_count(0)
    ac.get_by_role("textbox", name="Eksplike prèv ou verifye yo (5–600 karaktè)").fill("QA: prèv livrezon sentetik verifye")
    expect(submit).to_be_enabled()
    with ap.expect_response(lambda response: response.url == api + "/force-review") as reviewed:
        submit.click()
    assert reviewed.value.status == 201
    expect(ac.get_by_text("Ap tann Super Admin", exact=True)).to_be_visible()
    ap.screenshot(path=str(out / "02-admin-submitted.png"))
    print("PASS responsive admin review request, real API (201)", flush=True)

    sp, sc = page_for(first, "03-superadmin")
    op, oc = page_for(other, "04-other-superadmin")
    for card in (sc, oc):
        expect(card.get_by_text("Ap tann Super Admin", exact=True)).to_be_visible(timeout=15000)
        expect(card.get_by_text("QA: prèv livrezon sentetik verifye", exact=True)).to_be_visible()
        expect(card.get_by_role("button", name="Fòse fini", exact=True)).to_be_visible()

    with sp.expect_response(lambda response: response.url == api + "/force-complete") as done:
        sc.get_by_role("button", name="Fòse fini", exact=True).click()
    assert done.value.status == 200
    expect(sc.get_by_text("Aksyon an anrejistre; verifye peman apa", exact=True)).to_be_visible(timeout=30000)
    sp.screenshot(path=str(out / "05-superadmin-completed.png"))
    # The other session must observe the same result; no second credit is possible.
    op.reload(wait_until="domcontentloaded")
    expect(oc.get_by_text("Aksyon an anrejistre; verifye peman apa", exact=True)).to_be_visible(timeout=30000)
    expect(oc.get_by_role("button", name="Fòse fini", exact=True)).to_have_count(0)
    assert "QA Super Admin iPhone" in oc.inner_text()
    assert other.request.post(api + "/force-complete", headers=other_auth).status == 409
    oc.scroll_into_view_if_needed()
    op.screenshot(path=str(out / "06-other-superadmin-completed.png"))
    print("PASS both Super Admin sessions see final actor and duplicate finalization is blocked", flush=True)

    for ctx, headers in ((admin, admin_auth), (first, first_auth), (other, other_auth)):
        notices = ctx.request.get(origin + "/api/notifications", headers=headers)
        assert notices.ok
        payload = notices.json()
        notices_list = payload if isinstance(payload, list) else payload["notifications"]
        matching = [n for n in notices_list if n["type"] == "admin_delivery_force_review" and int(n["referenceId"]) == delivery]
        assert len(matching) == 3, f"Expected 3 durable notifications, got {len(matching)}"
    print("PASS 3 staff notifications per authorized account (in-app, not APNs/FCM)", flush=True)
    (out / "completed-delivery.txt").write_text(str(delivery))
    browser.close()
