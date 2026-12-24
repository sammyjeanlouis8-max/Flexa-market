import os
from pathlib import Path

target = Path("flows")
target.mkdir(exist_ok=True)
android = os.environ["APP_ID"] == "com.flexamarket.app"
header = "appId: " + os.environ["APP_ID"] + "\n---\n- launchApp\n- tapOn:\n    text: \"Don’t Allow|Don't allow|Don’t allow|Not now\"\n    optional: true\n"

# A newly booted API 34 image can put its launcher dialog over the foreground app.
# Never acknowledge an ANR of the app under test or any unrelated system dialog.
if android:
    header += """- runFlow:
    when:
      visible:
        id: "android:id/alertTitle"
        text: "Pixel Launcher isn['’]t responding"
    commands:
      - takeScreenshot: proof/launcher-dialog
      - tapOn:
          id: "android:id/aerr_close"
          text: "Close app"
      - assertNotVisible: "Pixel Launcher isn['’]t responding"
"""


def link(path):
    if android:
        return f'- openLink: "flexamarket:///{path}"\n'
    return f"""- openLink: "flexamarket:///{path}"
- waitForAnimationToEnd
- tapOn:
    text: "Open|Ouvrir"
    optional: true
- runFlow:
    when:
      visible: "Open in .*Flexa Market.*[?]"
    commands:
      - tapOn: "Open"
      - assertNotVisible: "Open in .*Flexa Market.*[?]"
"""


def initial_link(path, target_id):
    # The first iOS confirmation can return to Home. Reopen once if the
    # expected control is absent, then require the actual destination.
    first = link(path)
    if android:
        return first
    retry = "\n".join("      " + line for line in first.splitlines())
    return first + f"""- waitForAnimationToEnd
- runFlow:
    when:
      notVisible:
        id: "{target_id}"
    commands:
{retry}
- extendedWaitUntil:
    visible:
      id: "{target_id}"
    timeout: 15000
"""


# Every fresh simulator has its own one-time URL confirmation. Keep setup
# outside the test cases. Home with a system alert is not a valid page.
if not android:
    Path("ios-ready.yaml").write_text(
        header
        + '- extendedWaitUntil:\n    visible:\n      id: "home-sell-chip"\n    timeout: 60000\n'
        # The iOS prompt can arrive after Maestro has already returned
        # from openLink. Do not enqueue a second URL over a pending alert.
        + """- openLink: "flexamarket:///language-picker"
- runFlow:
    when:
      notVisible:
        id: "auto-language-picker-62ef9fd6"
    commands:
      - extendedWaitUntil:
          visible: "Open in .*Flexa Market.*[?]"
          timeout: 45000
      - repeat:
          times: 3
          while:
            visible: "Open in .*Flexa Market.*[?]"
          commands:
            - tapOn: "Open"
            - waitForAnimationToEnd
      - assertNotVisible: "Open in .*Flexa Market.*[?]"
- runFlow:
    when:
      notVisible:
        id: "auto-language-picker-62ef9fd6"
    commands:
      - openLink: "flexamarket:///language-picker"
- extendedWaitUntil:
    visible:
      id: "auto-language-picker-62ef9fd6"
    timeout: 30000
"""
        + '- assertNotVisible: "Open in .*Flexa Market.*[?]"\n'
        + '- takeScreenshot: proof/ready-picker\n'
    )


guest = {
    "ht": ("Kijan nou ka ede w?", "Nimewo swivi"),
    "fr": ("Comment pouvons-nous vous aider ?", "Numéro de suivi"),
    "es": ("¿Cómo podemos ayudarte?", "Número de seguimiento"),
    "en": ("How can we help?", "Tracking Number"),
}


for code, label, title, checkout in [
    ("ht", "Kreyòl Ayisyen", "Chwazi lang ou", "Kijan peman an fèt"),
    ("fr", "Français", "Choisissez votre langue", "Comment payer"),
    ("es", "Español", "Elige tu idioma", "Cómo pagar"),
    ("en", "English", "Select your language", "How checkout works"),
]:
    help_title, number = guest[code]
    pick = link("language-picker")
    indented = "\n".join("      " + line for line in pick.splitlines())
    row = ".*" + label + ".*"
    (target / (code + ".yaml")).write_text(header + initial_link("language-picker", "auto-language-picker-62ef9fd6") + f"""- assertVisible:
    id: "auto-language-picker-62ef9fd6"
- runFlow:
    when:
      notVisible: "{title}"
    commands:
      - scrollUntilVisible:
          element:
            text: "{row}"
          direction: DOWN
          timeout: 12000
      - tapOn:
          text: "{row}"
      - waitForAnimationToEnd
{indented}
- assertVisible: "{title}"
- takeScreenshot: proof/picker-{code}
- tapOn:
    id: "auto-language-picker-62ef9fd6"
- assertNotVisible: "{title}"
""" + link("checkout") + f"""- assertVisible: "{checkout}"
- takeScreenshot: proof/checkout-{code}
""" + link("help-center") + f"""- extendedWaitUntil:
    visible: "{help_title.replace('?', '[?]')}"
    timeout: 20000
- assertNotVisible: "{checkout}"
- tapOn:
    id: "auto-help-center-780a8a6e"
- extendedWaitUntil:
    visible: "{number}"
    timeout: 15000
- takeScreenshot: proof/tracking-{code}
""")

(target / "account.yaml").write_text(header + initial_link("auth/login", "input-email") + """- assertVisible:
    id: "input-email"
- tapOn:
    id: "input-email"
- inputText: "sample@example.invalid"
- hideKeyboard
- assertVisible: "sample@example.invalid"
- takeScreenshot: proof/email
- tapOn:
    id: "link-forgot-password"
- assertVisible:
    id: "input-reset-identifier"
- takeScreenshot: proof/reset
""")

(target / "phone.yaml").write_text(header + initial_link("auth/login", "input-email") + """- scrollUntilVisible:
    element:
      id: "link-login-phone"
    direction: DOWN
    timeout: 12000
- tapOn:
    id: "link-login-phone"
- extendedWaitUntil:
    visible:
      id: "auto-login-phone-fa95120d"
    timeout: 12000
- tapOn:
    id: "auto-login-phone-fa95120d"
    index: 0
- assertVisible:
    id: "auto-login-phone-fa95120d"
- takeScreenshot: proof/phone
""")

# The preceding global path used to send a guest from Settings to Login
# while Restaurant mounted. Its public hub and private owner area differ.
(target / "restaurant.yaml").write_text(
    header + initial_link("settings", "auto-settings-9d80ab01") + """- extendedWaitUntil:
    visible:
      id: "auto-settings-9d80ab01"
    timeout: 15000
""" + link("restaurant") + """- extendedWaitUntil:
    visible:
      id: "restaurant-home-search"
    timeout: 15000
- waitForAnimationToEnd
- assertVisible:
    id: "restaurant-home-search"
- assertNotVisible:
    id: "input-email"
- takeScreenshot: proof/restaurant-guest
""" + link("restaurant/owner") + """- extendedWaitUntil:
    visible:
      id: "input-email"
    timeout: 15000
- takeScreenshot: proof/restaurant-private
""")

# Protected seller pages must route guests to login exactly where expected.
# A retained gate must not take over the next language or catalog route.
(target / "wholesale.yaml").write_text(
    header + initial_link("wholesale", "wholesale-search-input") + """- extendedWaitUntil:
    visible:
      id: "wholesale-search-input"
    timeout: 15000
- assertNotVisible:
    id: "input-email"
- takeScreenshot: proof/wholesale-public
""" + link("wholesale/seller") + """- extendedWaitUntil:
    visible:
      id: "input-email"
    timeout: 15000
- assertNotVisible:
    id: "wholesale-seller-add-warehouse"
- takeScreenshot: proof/wholesale-login
""" + link("language-picker") + """- extendedWaitUntil:
    visible:
      id: "auto-language-picker-62ef9fd6"
    timeout: 15000
- waitForAnimationToEnd
- assertNotVisible:
    id: "input-email"
- assertVisible:
    id: "auto-language-picker-62ef9fd6"
- takeScreenshot: proof/wholesale-exit
""")

# A public country URL used to hang forever without a token. Exercise the
# guest exit and the real catalog control, not just the top-level shell.
country_action = "Ouvri katalòg Angro a|Abrir el catálogo mayorista|Ouvrir le catalogue de gros|Open wholesale catalog"
(target / "wholesale-country.yaml").write_text(
    header + initial_link("wholesale", "wholesale-search-input") + """- extendedWaitUntil:
    visible:
      id: "wholesale-search-input"
    timeout: 20000
""" + link("wholesale/country/HT") + f"""- extendedWaitUntil:
    visible: "{country_action}"
    timeout: 20000
- assertNotVisible:
    id: "input-email"
- assertNotVisible: "Requested .*"
- takeScreenshot: proof/wholesale-country-guest
- tapOn: "{country_action}"
- extendedWaitUntil:
    visible:
      id: "wholesale-search-input"
    timeout: 20000
- assertNotVisible:
    id: "input-email"
- assertNotVisible: "{country_action}"
- takeScreenshot: proof/wholesale-country-return
""")


# Module-specific UI checks. The disposable binary uses qa.invalid; no live
# accounts, payments, orders, or production catalog mutations are performed.
(target / "autoparts.yaml").write_text(
    header + initial_link("autoparts", "autoparts-tab-home") + """- assertVisible:
    id: "auto-index-e191c9fe"
- tapOn:
    id: "autoparts-tab-categories"
- extendedWaitUntil:
    visible:
      id: "auto-categories-be001855"
    timeout: 20000
- assertVisible: "Freins|Fren|Frenos|Brakes"
- assertNotVisible: ".*Network request failed.*"
- takeScreenshot: proof/autoparts-categories
- tapOn:
    id: "auto-categories-be001855"
    index: 0
- waitForAnimationToEnd
- tapOn:
    id: "autoparts-tab-home"
- extendedWaitUntil:
    visible:
      id: "auto-index-e191c9fe"
    timeout: 20000
- tapOn:
    id: "autoparts-tab-account"
- extendedWaitUntil:
    visible:
      id: "input-email"
    timeout: 15000
- waitForAnimationToEnd
- assertVisible:
    id: "input-email"
- assertNotVisible:
    id: "autoparts-account-profile"
- takeScreenshot: proof/autoparts-guest-login
""")

(target / "beauty.yaml").write_text(
    header + initial_link("beauty", "beauty-choose-location") + """- assertVisible:
    id: "beauty-choose-location"
- assertNotVisible:
    id: "input-email"
- takeScreenshot: proof/beauty-guest
""")

(target / "services.yaml").write_text(
    header + initial_link("services", "services-mode-toggle") + """- assertVisible:
    id: "services-mode-local"
- tapOn:
    id: "services-mode-digital"
- assertVisible:
    id: "services-mode-digital"
- takeScreenshot: proof/services-digital-feed
""" + link("services/digital") + """- extendedWaitUntil:
    visible:
      id: "digital-services-search"
    timeout: 20000
- assertNotVisible:
    id: "input-email"
- takeScreenshot: proof/services-digital-home
""")
