"""Run isolated checks on a small Android screen with no account or payment requests."""
import json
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
    for link, target in [("link-forgot-password", "input-reset-identifier"),
                         ("link-login-phone", "Sign in with phone")]:
        open_page("auth/login")
        if link == "link-login-phone":
            shell("input", "swipe", "368", "1020", "368", "384", "350")
            time.sleep(1)
        tap(expect(link))
        if link == "link-login-phone":
            expect(target, "auto-login-phone-fa95120d")
        else:
            expect(target)
        screen(link)
        print("Verified native navigation", link, flush=True)
        passed.append(link)
    measure("final")
    if shell("pidof", APP) != pid:
        raise RuntimeError("App process restarted during compact checks")
    (OUT / "verified.json").write_text(json.dumps(passed))


if __name__ == "__main__":
    try:
        check()
    except Exception:
        screen("failure")
        raise
