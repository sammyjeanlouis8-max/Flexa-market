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
          id: "android:id/aerr_wait"
      - assertNotVisible: "Pixel Launcher isn['’]t responding"
"""


def link(path):
    if android:
        return f'- openLink: "flexamarket:///{path}"\n'
    return f"""- openLink: "flexamarket:///{path}"
- tapOn:
    text: "Open|Ouvrir"
    optional: true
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
""" + link("help-center") + f"""- assertVisible: "{help_title.replace('?', '[?]')}"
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
