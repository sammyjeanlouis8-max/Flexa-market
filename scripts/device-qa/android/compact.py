"""Run isolated checks on a small Android screen with no account or payment requests."""
import json
import os
from pathlib import Path
import re
import subprocess
import time
from xml.etree import ElementTree

APP = "com.flexamarket.app"
OUT = Path("proof/compact-audit")
LOCALES = {
    "ht": ("Kreyòl Ayisyen", "Chwazi lang ou", "Kijan peman an fèt", "Peman kat sekirize ak Stripe"),
    "fr": ("Français", "Choisissez votre langue", "Comment payer", "Paiement par carte sécurisé via Stripe"),
    "es": ("Español", "Elige tu idioma", "Cómo pagar", "Pago seguro con tarjeta vía Stripe"),
    "en": ("English", "Select your language", "How checkout works", "Secure card checkout via Stripe"),
}


def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=35)


def shell(*args):
    return adb("shell", *args).decode().strip()


def screen(name):
    (OUT / f"{name}.png").write_bytes(adb("exec-out", "screencap", "-p"))


def open_page(path):
    output = shell("am", "start", "-W", "-a", "android.intent.action.VIEW",
                   "-d", "flexamarket:///" + path, "-p", APP)
    if "Error:" in output:
        raise RuntimeError(output)
    time.sleep(1.5)


def find_node(root, selector):
    for node in root.iter("node"):
        if node.get("package") != APP:
            continue
        rid = node.get("resource-id", "").split("/")[-1]
        if rid == selector or any(selector in node.get(key, "") for key in ("text", "content-desc")):
            return node


def expect(*selectors):
    deadline = time.monotonic() + 28
    while time.monotonic() < deadline:
        shell("rm", "-f", "/sdcard/flexa.xml")
        result = shell("uiautomator", "dump", "/sdcard/flexa.xml")
        if "dumped to" not in result:
            time.sleep(0.5)
            continue
        dump = adb("exec-out", "cat", "/sdcard/flexa.xml")
        if dump:
            tree = ElementTree.fromstring(dump)
            nodes = [find_node(tree, name) for name in selectors]
            if all(node is not None for node in nodes):
                return nodes[0]
        time.sleep(0.6)
    screen("last-failure")
    raise AssertionError(f"Missing in Flexa UI: {selectors}")


def tap(node):
    left, top, right, bottom = map(int, re.findall(r"-?\d+", node.get("bounds")))
    if left >= right or top >= bottom:
        raise ValueError("Invalid touch target")
    shell("input", "tap", str((left + right) // 2), str((top + bottom) // 2))
    time.sleep(1.5)


def measure(name):
    memory = shell("dumpsys", "meminfo", APP)
    render = shell("dumpsys", "gfxinfo", APP)
    (OUT / f"{name}-memory.txt").write_text(memory)
    (OUT / f"{name}-frames.txt").write_text(render)
    rows = [line.strip() for line in (memory + "\n" + render).splitlines()
            if any(key in line for key in ("TOTAL PSS:", "Total frames rendered:", "Janky frames:", "90th percentile:"))]
    print("METRICS", name, rows[:4], flush=True)


def check_live_resize():
    """Check tap targets at 360x640 dp without restarting the process."""
    OUT.mkdir(exist_ok=True, parents=True)
    pid = shell("pidof", APP)
    if not pid or "720x1280" not in shell("wm", "size") or "320" not in shell("wm", "density"):
        raise RuntimeError("Missing process or expected size/density override")
    label, prompt, how, secure = LOCALES["en"]
    open_page("language-picker")
    # A retained login screen can also expose an English accessibility label.
    # Verify the actual picker and the same visible row twice before tapping.
    started = time.monotonic()
    picker = "auto-language-picker-62ef9fd6"
    choice = expect(label, picker, "Français", "Español")
    screen("live-picker-first-frame")
    stable = expect(label, picker, "Français", "Español")
    if stable.get("bounds") != choice.get("bounds"):
        raise AssertionError("Language row moved before tap")
    choice = stable
    print("Live picker ready (ms)", round((time.monotonic() - started) * 1000), flush=True)
    screen("live-before-tap")
    tap(choice)
    open_page("language-picker")
    expect(prompt)
    screen("live-picker")
    open_page("checkout")
    expect(how, secure)
    screen("live-checkout")
    if shell("pidof", APP) != pid:
        raise RuntimeError("Process restarted during live-density navigation")
    print("Verified live resize, picker tap and checkout before restart", flush=True)


def check():
    OUT.mkdir(exist_ok=True, parents=True)
    # Isolate a fresh launch from the delivery of configuration-change events
    # in the previous stress test. Preserve preferences between launches.
    shell("am", "force-stop", APP)
    shell("wm", "size", "720x1280")
    shell("wm", "density", "320")
    print(shell("wm", "size"), shell("wm", "density"))
    start = shell("am", "start", "-W", "-n", APP + "/.MainActivity")
    print(start)
    (OUT / "launch.txt").write_text(start)
    time.sleep(8)
    pid = shell("pidof", APP)
    measure("initial")
    passed = []
    for code, (label, prompt, how, secure) in LOCALES.items():
        open_page("language-picker")
        tap(expect(label))
        open_page("language-picker")
        expect(prompt)
        screen(code + "-language")
        open_page("checkout")
        expect(how, secure)
        screen(code + "-checkout")
        print("Verified language and checkout", code, flush=True)
        passed.append(code)
    # The animated login globe can prevent uiautomator dump from reaching
    # idle. Request both the controls and their destinations via Maestro.
    flow = OUT / "compact-auth.yaml"
    flow.write_text(f"""appId: {APP}
---
- openLink: "flexamarket:///auth/login"
- extendedWaitUntil:
    visible:
      id: "input-email"
    timeout: 12000
- takeScreenshot: proof/compact-audit/login
- tapOn:
    id: "link-forgot-password"
- extendedWaitUntil:
    visible:
      id: "input-reset-identifier"
    timeout: 12000
- takeScreenshot: proof/compact-audit/link-forgot-password
- openLink: "flexamarket:///auth/login"
- scrollUntilVisible:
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
- assertVisible: "Sign in with phone"
- takeScreenshot: proof/compact-audit/link-login-phone
""")
    subprocess.run(["maestro", "test", "--format", "junit", "--output",
                    str(OUT / "auth.xml"), "--test-output-dir", str(OUT / "screens"),
                    str(flow)], check=True, timeout=240)
    for link in ["link-forgot-password", "link-login-phone"]:
        print("Verified native navigation", link, flush=True)
        passed.append(link)
    measure("final")
    if shell("pidof", APP) != pid:
        raise RuntimeError("App process restarted during compact checks")
    (OUT / "verified.json").write_text(json.dumps(passed))


if __name__ == "__main__":
    live_error = None
    if os.getenv("CONTINUOUS") == "true":
        try:
            check_live_resize()
        except Exception as exc:
            print("Live resize failed", exc, flush=True)
            live_error = exc
    try:
        check()
    except Exception:
        screen("failure")
        raise
    if live_error is not None:
        raise live_error
