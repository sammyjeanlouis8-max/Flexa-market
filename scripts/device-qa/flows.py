import os
from pathlib import Path

target = Path("flows")
target.mkdir(exist_ok=True)
header = "appId: " + os.environ["APP_ID"] + "\n---\n- launchApp\n- tapOn:\n    text: \"Don’t Allow|Don't allow|Don’t allow|Not now\"\n    optional: true\n"


def link(path):
    return f"""- openLink: "flexamarket:///{path}"
- tapOn:
    text: "Open|Ouvrir"
    optional: true
"""


for code, label, title in [
    ("ht", "Kreyòl Ayisyen", "Chwazi lang ou"),
    ("fr", "Français", "Choisissez votre langue"),
    ("es", "Español", "Elige tu idioma"),
    ("en", "English", "Select your language"),
]:
    pick = link("language-picker")
    row = ".*" + label + ".*"
    (target / (code + ".yaml")).write_text(header + pick + f"""- runFlow:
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
      - openLink: "flexamarket:///language-picker"
      - tapOn:
          text: "Open|Ouvrir"
          optional: true
- assertVisible: "{title}"
- takeScreenshot: proof/picker-{code}
- tapOn:
    id: "auto-language-picker-62ef9fd6"
- assertNotVisible: "{title}"
""")

(target / "account.yaml").write_text(header + link("auth/login") + """- assertVisible:
    id: "input-email"
- tapOn:
    id: "input-email"
- inputText: "sample@example.invalid"
- hideKeyboard
- assertVisible: "sample@example.invalid"
- takeScreenshot: proof/email
- tapOn:
    id: "link-forgot-password"
- assertVisible: "you@email.com"
- takeScreenshot: proof/reset
""")
