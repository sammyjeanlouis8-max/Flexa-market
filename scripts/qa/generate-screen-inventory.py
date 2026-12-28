#!/usr/bin/env python3
"""Generate native Expo Router screen inventory for QA audit."""
from __future__ import annotations

import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
APP_DIR = REPO / "artifacts/mobile/app"
MOBILE_ROOT = REPO / "artifacts/mobile"
OUT_DIR = REPO / "docs/qa/native-244-screen-audit"

# Pairs of routes that alias or overlap (duplicate_suspect on each member)
DUPLICATE_ROUTE_PAIRS: list[tuple[str, str]] = [
    ("/login", "/auth/login"),
    ("/saved", "/favorites"),
    ("/driver-dashboard", "/driver/dashboard"),
    ("/cart", "/(tabs)/cart"),
    ("/listings/[id]", "/listing/[id]"),
    ("/profile/[id]", "/shop/[id]"),
    ("/music", "/(tabs)/music"),
    ("/sell", "/(tabs)/sell"),
    ("/settings/identity", "/kyc"),
    ("/settings/videos", "/my-videos"),
    ("/favorites", "/wholesale/favorites"),
    ("/favorites", "/restaurant/favorites"),
    ("/favorites", "/services/favorites"),
    ("/driver-apply", "/delivery/apply"),
]

NATIVE_TO_WEB_EXACT: dict[str, str] = {
    "/": "https://flexamarket.com/",
    "/(tabs)": "https://flexamarket.com/",
    "/(tabs)/search": "https://flexamarket.com/search",
    "/search": "https://flexamarket.com/search",
    "/(tabs)/cart": "https://flexamarket.com/cart",
    "/cart": "https://flexamarket.com/cart",
    "/(tabs)/inbox": "https://flexamarket.com/messages",
    "/inbox": "https://flexamarket.com/messages",
    "/favorites": "https://flexamarket.com/favorites",
    "/saved": "https://flexamarket.com/saved",
    "/orders": "https://flexamarket.com/orders",
    "/wholesale": "https://flexamarket.com/wholesale",
    "/restaurant": "https://flexamarket.com/restaurant",
    "/beauty": "https://flexamarket.com/beauty",
    "/services": "https://flexamarket.com/services",
    "/autoparts": "https://flexamarket.com/autoparts",
    "/smart-scan": "https://flexamarket.com/smart-scan",
    "/notifications": "https://flexamarket.com/notifications",
    "/settings": "https://flexamarket.com/settings",
    "/kyc": "https://flexamarket.com/kyc",
    "/settings/identity": "https://flexamarket.com/settings/identity",
    "/settings/videos": "https://flexamarket.com/settings/videos",
    "/settings/payments": "https://flexamarket.com/settings/payments",
    "/settings/security": "https://flexamarket.com/settings/security",
    "/settings/notifications": "https://flexamarket.com/settings/notifications",
    "/settings/privacy": "https://flexamarket.com/settings/privacy",
    "/settings/help": "https://flexamarket.com/help",
    "/support": "https://flexamarket.com/support",
    "/help-center": "https://flexamarket.com/help-center",
    "/subscription": "https://flexamarket.com/subscription",
    "/videos": "https://flexamarket.com/videos",
    "/videos/watch": "https://flexamarket.com/videos/watch",
    "/boost": "https://flexamarket.com/boost",
    "/boost-video": "https://flexamarket.com/booster",
    "/booster": "https://flexamarket.com/booster",
    "/sell": "https://flexamarket.com/sell",
    "/(tabs)/sell": "https://flexamarket.com/sell",
    "/admin": "https://flexamarket.com/admin",
    "/music": "https://flexamarket.com/music",
    "/(tabs)/music": "https://flexamarket.com/music",
    "/offers": "https://flexamarket.com/offers",
    "/leaderboard": "https://flexamarket.com/leaderboard",
    "/driver-dashboard": "https://flexamarket.com/driver/dashboard",
    "/driver/dashboard": "https://flexamarket.com/driver/dashboard",
    "/driver-apply": "https://flexamarket.com/delivery/apply",
    "/delivery/apply": "https://flexamarket.com/delivery/apply",
    "/chatbot": "https://flexamarket.com/chatbot",
    "/auth/login": "https://flexamarket.com/auth/login",
    "/auth/register": "https://flexamarket.com/auth/register",
    "/auth/forgot-password": "https://flexamarket.com/auth/forgot-password",
    "/auth/login-phone": "https://flexamarket.com/auth/login-phone",
    "/login": "https://flexamarket.com/auth/login",
    "/wallet": "https://flexamarket.com/wallet",
    "/wallet-transfer": "https://flexamarket.com/wallet/transfer",
    "/wallet-history": "https://flexamarket.com/wallet/history",
    "/wallet-card": "https://flexamarket.com/wallet/card",
    "/wallet-cashout": "https://flexamarket.com/wallet/cashout",
    "/agents": "https://flexamarket.com/agents",
    "/bnpl": "https://flexamarket.com/bnpl",
    "/flex-card-repay": "https://flexamarket.com/flex-card/repay",
    "/addresses": "https://flexamarket.com/settings/addresses",
    "/my-videos": "https://flexamarket.com/settings/videos",
    "/esim": "https://flexamarket.com/esim",
    "/tv": "https://flexamarket.com/tv",
    "/track": "https://flexamarket.com/track",
    "/delivery-tracking": "https://flexamarket.com/delivery/tracking",
    "/website": "n/a",
    "/+not-found": "n/a",
    "/admin-hub-OLD": "n/a",
}

MODULE_RULES: list[tuple[str, str]] = [
    ("wholesale/", "wholesale"),
    ("restaurant/", "restaurant"),
    ("beauty/", "beauty"),
    ("services/", "services"),
    ("autoparts/", "autoparts"),
    ("music/", "music"),
    ("videos/", "videos"),
    ("boost-", "boost"),
    ("booster", "boost"),
    ("my-boosts", "boost"),
    ("boost", "boost"),
    ("tv", "tv"),
    ("chat/", "messaging"),
    ("chatbot", "messaging"),
    ("(tabs)/inbox", "messaging"),
    ("settings/", "settings"),
    ("settings", "settings"),
    ("admin/", "admin"),
    ("admin-", "admin"),
    ("admin-hub", "admin"),
    ("delivery/", "delivery"),
    ("delivery-", "delivery"),
    ("driver", "driver"),
    ("auth/", "auth"),
    ("login", "auth"),
    ("wallet", "account"),
    ("kyc", "account"),
    ("subscription", "account"),
    ("edit-profile", "account"),
    ("delete-account", "account"),
    ("profile/", "account"),
    ("addresses", "account"),
    ("flex-card", "account"),
    ("credit-score", "account"),
    ("loans", "account"),
    ("bnpl", "account"),
    ("support", "account"),
    ("help-center", "account"),
    ("notifications", "account"),
    ("orders", "market"),
    ("offers", "market"),
    ("checkout", "market"),
    ("listing/", "market"),
    ("listings/", "market"),
    ("shop/", "market"),
    ("sell", "market"),
    ("my-listings", "market"),
    ("my-drafts", "market"),
    ("saved", "market"),
    ("favorites", "market"),
    ("sales", "market"),
    ("cart", "market"),
    ("(tabs)/", "market"),
]

EMPTY_ONPRESS_RE = re.compile(
    r"onPress=\{\s*\(\s*\)\s*=>\s*\{\s*\}\s*\}",
)
COMING_SOON_RE = re.compile(
    r"coming\s+soon|not\s+available\s+yet|check\s+back\s+soon",
    re.IGNORECASE,
)
LOGIN_GATE_RE = re.compile(
    r'replace\(\s*["\']/auth/login|href=\s*["\']/auth/login|Redirect\s+href=\s*["\']/auth/login',
)
REDIRECT_STUB_RE = re.compile(
    r"export\s+default\s+function\s+\w+[^}]*\{\s*return\s*<Redirect",
    re.DOTALL,
)

DUP_SET: set[str] = set()
for a, b in DUPLICATE_ROUTE_PAIRS:
    DUP_SET.add(a)
    DUP_SET.add(b)


def rel_source(path: Path) -> str:
    return str(path.relative_to(MOBILE_ROOT)).replace("\\", "/")


def file_to_route(rel: str) -> str:
    p = rel
    if p.startswith("app/"):
        p = p[4:]
    if p.endswith(".tsx"):
        p = p[:-4]
    if p.endswith("/index"):
        p = p[: -len("/index")]
    parts = [s for s in p.split("/") if s]
    return "/" + "/".join(parts) if parts else "/"


def human_name(route: str, stem: str) -> str:
    special = {
        "+not-found": "Not Found",
        "(tabs)": "Home (Tabs)",
        "admin-hub-OLD": "Admin Hub (Obsolete)",
    }
    if stem in special:
        return special[stem]
    if route == "/(tabs)":
        return "Home (Tabs)"
    if stem == "index":
        seg = route.rstrip("/").split("/")[-1]
        if seg.startswith("("):
            return f"{seg} Index"
        return f"{seg.replace('-', ' ').title()} Home"
    if "[" in stem:
        parents = [x for x in route.split("/") if x and not x.startswith("(")]
        ctx = " ".join(p.replace("-", " ") for p in parents[-2:-1])
        param = stem.replace("[", "").replace("]", "")
        return f"{ctx} {param}".strip().title()
    return stem.replace("-", " ").title()


def guess_module(route: str) -> str:
    r = route.lstrip("/")
    for prefix, mod in MODULE_RULES:
        if r == prefix.rstrip("/") or r.startswith(prefix):
            return mod
    if r in ("music", "videos", "tv"):
        return r
    return "misc"


def guess_web(route: str) -> str:
    if route in NATIVE_TO_WEB_EXACT:
        return NATIVE_TO_WEB_EXACT[route]

    web_patterns: list[tuple[str, str]] = [
        (r"^/listing/\[id\]$", "https://flexamarket.com/listings/{id}"),
        (r"^/listings/\[id\]$", "https://flexamarket.com/listings/{id}"),
        (r"^/shop/\[id\]$", "https://flexamarket.com/shop/{id}"),
        (r"^/profile/\[id\]$", "https://flexamarket.com/profile/{id}"),
        (r"^/chat/\[id\]$", "https://flexamarket.com/messages/{id}"),
        (r"^/orders/\[id\]$", "https://flexamarket.com/orders/{id}"),
        (r"^/sell-edit/\[id\]$", "https://flexamarket.com/sell/edit/{id}"),
        (r"^/legal/\[slug\]$", "https://flexamarket.com/legal/{slug}"),
        (r"^/track/\[trackingNumber\]$", "https://flexamarket.com/track/{trackingNumber}"),
        (r"^/delivery/job/\[id\]$", "https://flexamarket.com/delivery/job/{id}"),
        (r"^/admin/\[module\]$", "https://flexamarket.com/admin/{module}"),
        (r"^/admin/support/\[id\]$", "https://flexamarket.com/admin/support/{id}"),
        (r"^/wholesale/products/\[id\]$", "https://flexamarket.com/wholesale/products/{id}"),
        (r"^/wholesale/stores/\[id\]$", "https://flexamarket.com/wholesale/stores/{id}"),
        (r"^/wholesale/seller/products/\[id\]/edit$", "https://flexamarket.com/wholesale/seller/products/{id}/edit"),
        (r"^/wholesale/categories/\[slug\]$", "https://flexamarket.com/wholesale/categories/{slug}"),
        (r"^/wholesale/city/\[city\]$", "https://flexamarket.com/wholesale/city/{city}"),
        (r"^/wholesale/country/\[code\]$", "https://flexamarket.com/wholesale/country/{code}"),
        (r"^/wholesale/inquiries/\[id\]$", "https://flexamarket.com/wholesale/inquiries/{id}"),
        (r"^/wholesale/quotes/\[id\]$", "https://flexamarket.com/wholesale/quotes/{id}"),
        (r"^/restaurant/\[id\]$", "https://flexamarket.com/restaurant/{id}"),
        (r"^/restaurant/category/\[type\]$", "https://flexamarket.com/restaurant/category/{type}"),
        (r"^/beauty/\[id\]$", "https://flexamarket.com/beauty/{id}"),
        (r"^/beauty/c/\[slug\]$", "https://flexamarket.com/beauty/c/{slug}"),
        (r"^/services/\[id\]$", "https://flexamarket.com/services/{id}"),
        (r"^/services/c/\[slug\]$", "https://flexamarket.com/services/c/{slug}"),
        (r"^/services/digital/\[id\]$", "https://flexamarket.com/services/digital/{id}"),
        (r"^/autoparts/\[id\]$", "https://flexamarket.com/autoparts/{id}"),
        (r"^/autoparts/product/\[id\]$", "https://flexamarket.com/autoparts/product/{id}"),
        (r"^/music/playlist/\[id\]$", "https://flexamarket.com/music/playlist/{id}"),
        (r"^/support/\[id\]$", "https://flexamarket.com/support/{id}"),
    ]
    for pat, url in web_patterns:
        if re.match(pat, route):
            return url
    return f"https://flexamarket.com{route}"


def guess_role(route: str, content: str) -> str:
    r = route.lower()
    if r.startswith("/auth/") or r == "/login":
        return "guest"
    if "/wholesale/admin" in r or r.startswith("/admin") or "admin-moderation" in r or "admin-reports" in r:
        if "isSuperAdmin" in content:
            return "superadmin"
        if "moderator" in content.lower() and "admin" in content.lower():
            return "moderator"
        if "support" in content.lower() and "/admin/support" in r:
            return "support"
        return "admin"
    if "/wholesale/seller" in r:
        return "seller"
    if "/restaurant/owner" in r or r == "/restaurant/owner":
        return "restaurant_owner"
    if re.search(r"/(services|beauty)/center", r) and not r.endswith("/discover"):
        if "onboarding" not in r:
            return "provider"
    if r.startswith("/autoparts/") and any(x in r for x in ("center", "inventory", "add-product", "register", "offers")):
        return "seller"
    if r.startswith("/delivery/") or r.startswith("/driver"):
        return "driver"
    if any(x in r for x in ("/sell", "/my-listings", "/my-drafts", "/sales", "/sell-edit")):
        return "seller"
    if LOGIN_GATE_RE.search(content):
        return "any_auth"
    if "useAuth" in content and ("!token" in content or "!user" in content):
        return "buyer"
    return "guest"


def scan_flags(route: str, rel: str, content: str, is_layout: bool) -> list[str]:
    flags: list[str] = []
    fname = Path(rel).name

    if "OLD" in fname or "-OLD" in rel:
        flags.append("obsolete")

    if route in DUP_SET:
        flags.append("duplicate_suspect")

    if 'from "@/components/NativePlaceholder"' in content or (
        "NativePlaceholder" in content and "export default function NativePlaceholder" not in content
        and re.search(r"<NativePlaceholder\b", content)
    ):
        flags.append("placeholder")

    if COMING_SOON_RE.search(content):
        flags.append("placeholder")

    if EMPTY_ONPRESS_RE.search(content):
        flags.append("empty_onPress")

    if LOGIN_GATE_RE.search(content) and not route.startswith("/auth"):
        flags.append("gated_auth")

    role_gated_paths = (
        "/admin",
        "/wholesale/seller",
        "/wholesale/admin",
        "/restaurant/owner",
        "/services/center",
        "/beauty/center",
        "/autoparts/center",
    )
    if any(route.startswith(p) for p in role_gated_paths):
        flags.append("gated_role")
    if "useAdminControl" in content or "mayAccessFlexaControl" in content:
        if "gated_role" not in flags:
            flags.append("gated_role")

    if not is_layout and REDIRECT_STUB_RE.search(content) and len(content) < 1200:
        if "duplicate_suspect" not in flags:
            flags.append("duplicate_suspect")

    return sorted(set(flags))


def main() -> None:
    files = sorted(APP_DIR.rglob("*.tsx"))
    layouts: list[dict] = []
    screens: list[dict] = []

    screen_id = 0
    layout_id = 0

    for f in files:
        rel = rel_source(f)
        route = file_to_route(rel)
        content = f.read_text(encoding="utf-8", errors="replace")
        is_layout = f.name == "_layout.tsx"
        flags = scan_flags(route, rel, content, is_layout)
        role = guess_role(route, content)

        entry = {
            "name": human_name(route, f.stem),
            "route": route,
            "sourceFile": rel,
            "module": guess_module(route),
            "requiredRole": role,
            "webCounterpart": "n/a" if is_layout else guess_web(route),
            "layoutStatus": "NOT_TESTED",
            "functionalStatus": "NOT_TESTED",
            "problems": [],
            "corrections": [],
            "screenshotEvidence": None,
            "testResults": None,
            "flags": flags,
        }

        if is_layout:
            layout_id += 1
            layouts.append({"layoutId": layout_id, **entry})
        else:
            screen_id += 1
            screens.append({"id": screen_id, **entry})

    summary = {
        "totalRouteFiles": len(files),
        "totalScreens": len(screens),
        "totalLayouts": len(layouts),
        "obsoleteCount": sum(1 for s in screens if "obsolete" in s["flags"]),
        "byModule": dict(sorted(Counter(s["module"] for s in screens).items())),
    }

    payload = {
        "audit": "native-244-screen-audit",
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "appRoot": "artifacts/mobile/app",
        "summary": summary,
        "layouts": layouts,
        "screens": screens,
        "duplicateRoutePairs": [{"a": a, "b": b} for a, b in DUPLICATE_ROUTE_PAIRS],
        "contentScan": {
            "nativePlaceholderImports": [
                s["route"] for s in screens if re.search(r"<NativePlaceholder\b", Path(MOBILE_ROOT / s["sourceFile"]).read_text(encoding="utf-8", errors="replace"))
            ],
            "emptyOnPress": [s["route"] for s in screens if "empty_onPress" in s["flags"]],
            "placeholderCopy": [
                s["route"] for s in screens if "placeholder" in s["flags"]
            ],
        },
    }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    json_path = OUT_DIR / "SCREEN_INVENTORY.json"
    with json_path.open("w", encoding="utf-8") as out:
        json.dump(payload, out, indent=2, ensure_ascii=False)
        out.write("\n")

    md: list[str] = [
        "# Native screen inventory (`artifacts/mobile/app`)",
        "",
        f"**Generated:** {payload['generatedAt']} (UTC)",
        "",
        "## Summary",
        "",
        "| Metric | Count |",
        "|--------|------:|",
        f"| Total route `.tsx` files | {summary['totalRouteFiles']} |",
        f"| Screens (excludes `_layout.tsx`) | {summary['totalScreens']} |",
        f"| Layout files | {summary['totalLayouts']} |",
        f"| Obsolete-flagged screens | {summary['obsoleteCount']} |",
        "",
        "### Screens by module",
        "",
        "| Module | Screens |",
        "|--------|--------:|",
    ]
    for mod, n in summary["byModule"].items():
        md.append(f"| {mod} | {n} |")

    md.extend(["", "## Layouts (`_layout.tsx`)", "", "| layoutId | Route | sourceFile | Module | Flags |", "|---------:|-------|------------|--------|-------|"])
    for ly in layouts:
        fl = ", ".join(ly["flags"]) or "—"
        md.append(f"| {ly['layoutId']} | `{ly['route']}` | `{ly['sourceFile']}` | {ly['module']} | {fl} |")

    md.extend(["", "## Duplicate / alias route pairs", ""])
    for pair in payload["duplicateRoutePairs"]:
        md.append(f"- `{pair['a']}` ↔ `{pair['b']}`")

    md.extend(["", "## Content scan", ""])
    md.append(f"- **empty_onPress**: {', '.join(f'`{r}`' for r in payload['contentScan']['emptyOnPress']) or 'none'}")
    md.append(f"- **placeholder** (NativePlaceholder / coming soon / not available): {len(payload['contentScan']['placeholderCopy'])} routes")

    md.extend(["", "## Screen index", "", "| id | Route | Name | Module | Role | Flags |", "|---:|-------|------|--------|------|-------|"])
    for s in screens:
        fl = ", ".join(s["flags"]) or "—"
        md.append(f"| {s['id']} | `{s['route']}` | {s['name']} | {s['module']} | {s['requiredRole']} | {fl} |")

    md.extend([
        "",
        "## Status",
        "",
        "All screens use `layoutStatus: NOT_TESTED` and `functionalStatus: NOT_TESTED` for this baseline inventory. No route is marked PASS.",
        "",
        f"Machine-readable source: `{json_path.relative_to(REPO)}`",
    ])

    md_path = OUT_DIR / "SCREEN_INVENTORY.md"
    md_path.write_text("\n".join(md) + "\n", encoding="utf-8")

    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()