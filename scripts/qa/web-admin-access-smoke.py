"""Responsive admin access UI with isolated synthetic staff sessions (no production traffic)."""
import mimetypes, os
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect

root = Path(os.environ.get("QA_WEB_ROOT", str(Path(__file__).resolve().parents[2] / "artifacts/marketplace/dist/public"))).resolve()
output = Path(os.environ.get("QA_SCREENSHOTS", "/tmp/flexa-sharing-screenshots"))
output.mkdir(parents=True, exist_ok=True)
origin = "https://flexa.qa.test"
delivery = {"id": 81, "status": "arrived", "country": "Haiti", "deliveryCity": "Delmas", "pickupCity": "Tabarre", "deliveryMethod": "car", "currency": "HTG", "createdAt": "2026-12-28T12:00:00Z", "sellerName": "QA Seller", "forceReview": None}


def mfa_gate(browser):
    """Admin pages stay closed until the session passes two-step verification."""
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-US", service_workers="block")
    user = {"id": 123, "name": "QA Staff", "email": "qa@example.invalid", "role": "admin", "isAdmin": True,
            "isSuperAdmin": False, "country": "Haiti", "preferredLanguage": "en", "isVerified": True,
            "isBanned": False, "isRestricted": False, "profileCompleted": True}
    state = {"enabled": False}
    admin_calls = []

    def handler(route):
        req = route.request
        u = urlparse(req.url)
        if u.netloc != "flexa.qa.test":
            return route.abort()
        if u.path.startswith("/api/"):
            verified = req.headers.get("authorization") == "Bearer qa-verified"
            if u.path == "/api/auth/me":
                return route.fulfill(json=user)
            if u.path == "/api/admin/mfa/status":
                return route.fulfill(json={"enabled": state["enabled"], "required": True, "verified": verified})
            if u.path == "/api/admin/mfa/enroll":
                return route.fulfill(json={"secret": "QASETUPKEY", "otpauthUrl": "otpauth://totp/qa"})
            if u.path == "/api/admin/mfa/confirm":
                state["enabled"] = True
                return route.fulfill(json={"recoveryCodes": ["qa-recovery-1"], "token": "qa-verified"})
            if u.path == "/api/admin/mfa/verify":
                if req.post_data_json["code"] != "123456":
                    return route.fulfill(status=403, json={"error": "Invalid authenticator or recovery code"})
                return route.fulfill(json={"ok": True, "token": "qa-verified"})
            if u.path == "/api/admin/me":
                admin_calls.append(verified)
                return route.fulfill(json={"id": 123, "role": "admin", "scopeLevel": "Country Admin", "scopeCountry": "Haiti",
                                           "scopeCountries": ["Haiti"], "permissions": {"mfa": True, "staffAccess": True}})
            return route.fulfill(json={"items": [], "products": [], "listings": [], "notifications": [], "count": 0, "enabled": True})
        file = (root / u.path.lstrip("/")).resolve()
        if file != root and root not in file.parents:
            return route.abort()
        if not file.is_file():
            file = root / "index.html"
        return route.fulfill(body=file.read_bytes(), content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")

    context.route("**/*", handler)
    context.add_init_script("""if (!sessionStorage.getItem('qa')) { sessionStorage.setItem('qa','1'); localStorage.setItem('flexamarket_token','qa-unverified'); localStorage.setItem('flexamarket_lang','en'); localStorage.setItem('flexamarket_lang_modal_dismissed','1'); }""")
    page = context.new_page()
    center = page.get_by_test_id("admin-access-center")
    page.goto(origin + "/admin/access", wait_until="domcontentloaded")
    page.get_by_test_id("admin-mfa-enroll").click(timeout=25000)
    page.get_by_test_id("admin-mfa-code").fill("123456")
    page.screenshot(path=str(output / "admin-mfa-setup.png"), full_page=True)
    page.get_by_role("button", name="Confirm & enable").click()
    expect(page.get_by_text("qa-recovery-1")).to_be_visible()
    expect(center).to_have_count(0)
    page.get_by_test_id("admin-mfa-continue").click()
    expect(center).to_be_visible()

    page.evaluate("localStorage.setItem('flexamarket_token','qa-unverified')")
    page.goto(origin + "/admin/access", wait_until="domcontentloaded")
    page.get_by_test_id("admin-mfa-verify-code").fill("000000", timeout=25000)
    page.get_by_test_id("admin-mfa-verify").click()
    expect(page.get_by_text("Invalid authenticator or recovery code")).to_be_visible()
    page.screenshot(path=str(output / "admin-mfa-verify.png"), full_page=True)
    page.get_by_test_id("admin-mfa-verify-code").fill("123456")
    page.get_by_test_id("admin-mfa-verify").click()
    expect(center).to_be_visible()
    assert admin_calls and all(admin_calls), "Admin pages loaded before verification"
    context.close()
    print("PASS two-step verification gate: setup, recovery codes, wrong code, verify", flush=True)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("QA_CHROMIUM_PATH"), headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    mfa_gate(browser)
    for role, width, height, finance, enrolled in [
        ("support", 360, 800, False, False),
        ("moderator", 390, 844, False, False),
        ("admin", 412, 915, False, True),
        ("superadmin", 1440, 900, True, True),
    ]:
        context = browser.new_context(viewport={"width": width, "height": height}, locale="en-US", service_workers="block")
        superadmin = role == "superadmin"
        admin = superadmin or role == "admin"
        moderator = admin or role == "moderator"
        user = {"id": 123, "name": "QA Staff", "email": "qa@example.invalid", "role": role,
                "isAdmin": admin, "isSuperAdmin": superadmin, "country": "Haiti", "preferredLanguage": "en",
                "isVerified": True, "isBanned": False, "isRestricted": False, "profileCompleted": True}
        permissions = {k: admin for k in ("users", "bans", "orders", "deliveries", "payments", "boosts")}
        permissions.update({k: moderator for k in ("restrictions", "listings", "moderationReports", "globalSearch", "activityLogs", "mfa")})
        permissions.update({k: superadmin for k in ("globalAudit", "adminTeam", "resetPasswords", "refunds", "deliveryFinancialActions")})
        permissions.update({"staffAccess": True, "reports": True, "supportTickets": True, "finance": finance})
        profile = {"id": 123, "role": role, "scopeLevel": "Super Admin" if superadmin else "Country Admin",
                   "scopeCountry": None if superadmin else "Haiti", "scopeCountries": [] if superadmin else ["Haiti"],
                   "permissions": permissions}
        calls = []

        def handler(route):
            req = route.request
            u = urlparse(req.url)
            if u.netloc != "flexa.qa.test":
                return route.abort()
            if u.path.startswith("/api/"):
                calls.append(u.path)
                if u.path in ("/api/auth/me", "/api/admin/me", "/api/admin/mfa/status"):
                    if req.headers.get("authorization") != "Bearer qa-staff-only":
                        return route.fulfill(status=401, json={"error": "Unauthorized"})
                    return route.fulfill(json={
                        "/api/auth/me": user, "/api/admin/me": profile,
                        "/api/admin/mfa/status": {"enabled": enrolled, "required": admin, "verified": True},
                    }[u.path])
                if u.path == "/api/admin/deliveries":
                    assert parse_qs(u.query).get("reviewId") == ["81"], u.query
                    return route.fulfill(json={"deliveries": [delivery]})
                if u.path == "/api/admin/deliveries/81/force-review":
                    assert role == "admin" and req.method == "POST"
                    assert req.post_data_json["reason"] == "Reviewed proof of delivery"
                    delivery["forceReview"] = {"status": "requested", "requestedBy": "QA Reviewer", "reason": req.post_data_json["reason"]}
                    return route.fulfill(status=201, json={"success": True})
                if u.path == "/api/admin/deliveries/81/force-complete":
                    assert superadmin and delivery["forceReview"]["status"] == "requested"
                    delivery["status"] = "delivered"
                    delivery["forceReview"].update({"status": "completed", "claimedBy": "QA Super Admin"})
                    return route.fulfill(json={"success": True})
                return route.fulfill(json={"items": [], "products": [], "listings": [], "notifications": [], "count": 0, "enabled": True})
            file = (root / u.path.lstrip("/")).resolve()
            if file != root and root not in file.parents:
                return route.abort()
            if not file.is_file():
                file = root / "index.html"
            return route.fulfill(body=file.read_bytes(), content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")

        context.route("**/*", handler)
        context.add_init_script("""localStorage.setItem('flexamarket_token','qa-staff-only'); localStorage.setItem('flexamarket_lang','en'); localStorage.setItem('flexamarket_lang_modal_dismissed','1');""")
        page = context.new_page()
        page.goto(origin + "/admin/access", wait_until="domcontentloaded")
        center = page.get_by_test_id("admin-access-center")
        expect(center.get_by_text("Effective permissions", exact=True)).to_be_visible(timeout=25000)

        def permission(label, allowed):
            row = center.locator("li").filter(has=page.get_by_text(label, exact=True))
            expect(row.get_by_text("Allowed" if allowed else "Restricted", exact=True)).to_be_visible()

        permission("Support", True)
        permission("Reports", moderator)
        permission("Finance reconciliation", finance)
        permission("All staff audit logs", superadmin)
        permission("Ban accounts", admin)
        permission("Force delivery changes", superadmin)
        expect(center.get_by_text("Super Admin" if superadmin else "Country Admin", exact=True).first).to_be_visible()
        expect(center.get_by_text("Manage admin team", exact=True)).to_have_count(1 if superadmin else 0)
        expect(center.get_by_text("Manage MFA", exact=True)).to_have_count(1 if moderator else 0)
        expect(center.get_by_text(("Enabled" if enrolled else "Not enrolled") if moderator else "Not available for this role", exact=True)).to_be_visible()
        assert ("/api/admin/mfa/status" in calls) == moderator
        if role == "support":
            expect(page.get_by_test_id("admin-bottom-nav-access")).to_be_visible()
            expect(page.get_by_test_id("admin-button-search")).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 2")
        count = calls.count("/api/admin/me")
        with page.expect_response(lambda response: urlparse(response.url).path == "/api/admin/me"):
            center.get_by_role("button", name="Refresh").click()
        expect(center.get_by_text("Effective permissions", exact=True)).to_be_visible()
        assert calls.count("/api/admin/me") > count
        page.screenshot(path=str(output / f"admin-access-{role}-{width}.png"), full_page=True)
        # Playwright visibility alone does not detect white text on a transparent background.
        if superadmin:
            team = center.get_by_role("link", name="Manage admin team")
            expect(team).to_have_attribute("href", "/admin/team")
            team.scroll_into_view_if_needed()
            contrast = team.evaluate(r"""el => {
              const style = getComputedStyle(el);
              const luminance = color => {
                const rgb = color.match(/\d+(?:\.\d+)?/g).slice(0, 3).map(v => Number(v)/255);
                return rgb.map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4)
                  .reduce((sum, v, i) => sum+v*[.2126,.7152,.0722][i],0);
              };
              if (style.backgroundColor === 'rgba(0, 0, 0, 0)') return 0;
              const l = [luminance(style.color), luminance(style.backgroundColor)].sort((a,b)=>b-a);
              return (l[0]+.05)/(l[1]+.05);
            }""")
            assert contrast >= 4.5, f"Manage team button contrast {contrast}"
            page.screenshot(path=str(output / f"admin-access-team-{width}.png"))
        # The mobile console uses a scroll container, so also capture the last row.
        center.get_by_text("Password recovery", exact=True).scroll_into_view_if_needed()
        expect(center.get_by_text("Password recovery", exact=True)).to_be_in_viewport()
        page.screenshot(path=str(output / f"admin-access-bottom-{role}-{width}.png"))
        print("PASS", role, width, "role, scope, support vs moderation, finance, MFA, refresh, responsive layout", flush=True)
        if admin:
            page.goto(origin + "/admin/deliveries?reviewId=81", wait_until="domcontentloaded")
            card = page.locator("article").filter(has_text="QA Seller")
            expect(card).to_be_visible(timeout=25000)
            final = card.get_by_role("button", name="Force complete", exact=True)
            if not superadmin:
                submit = card.get_by_role("button", name="Submit reviewed request", exact=True)
                expect(submit).to_be_disabled()
                expect(final).to_have_count(0)
                card.get_by_role("textbox", name="Explain the evidence reviewed (5–600 characters)").fill("Reviewed proof of delivery")
                expect(submit).to_be_enabled()
                submit.click()
                expect(card.get_by_text("Awaiting Super Admin", exact=True)).to_be_visible()
                expect(final).to_have_count(0)
                assert "/api/admin/deliveries/81/force-complete" not in calls
                card.scroll_into_view_if_needed()
                page.screenshot(path=str(output / "delivery-review-admin-412.png"))
            else:
                expect(card.get_by_text("Awaiting Super Admin", exact=True)).to_be_visible()
                expect(final).to_be_visible()
                expect(card.get_by_text("Reviewed proof of delivery", exact=True)).to_be_visible()
                # A different Super Admin claimed the request; refresh must hide finalization.
                delivery["forceReview"].update({"status": "processing", "claimedBy": "Other QA Super Admin"})
                page.reload(wait_until="domcontentloaded")
                expect(card.get_by_text("Being processed", exact=True)).to_be_visible(timeout=25000)
                expect(card.get_by_text("Handled by: Other QA Super Admin", exact=False)).to_be_visible()
                expect(final).to_have_count(0)
                card.scroll_into_view_if_needed()
                page.screenshot(path=str(output / "delivery-review-processing-1440.png"))
                # Reset only the synthetic fixture and exercise the mocked final action.
                delivery["forceReview"].update({"status": "requested", "claimedBy": None})
                page.reload(wait_until="domcontentloaded")
                expect(final).to_be_visible(timeout=25000)
                page.on("dialog", lambda dialog: dialog.accept())
                final.click()
                expect(card.get_by_text("Action recorded; verify settlement separately", exact=True)).to_be_visible()
                expect(final).to_have_count(0)
                card.scroll_into_view_if_needed()
                page.screenshot(path=str(output / "delivery-review-completed-1440.png"))
            assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 2")
            print("PASS delivery review", role, width, flush=True)
        context.close()
    browser.close()
