"""Anonymous route probes. Opening a link is never counted as a functional pass."""
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess as sp
import sys
import time
from PIL import Image, ImageStat

ios = sys.platform == "darwin"
bundle = "com.flexamarket.mobile" if ios else "com.flexamarket.app"
out = Path("proof")
out.mkdir(exist_ok=True)
small = "--compact" in sys.argv
group = "compact" if small else "standard"
device = os.getenv("UDID", "booted")


def run(*args, timeout=45 if ios else 18):
    return sp.run(args, capture_output=True, check=True, timeout=timeout).stdout


def launch():
    if ios:
        run("xcrun", "simctl", "launch", device, bundle, timeout=100)
    else:
        print(run("adb", "shell", "am", "start", "-W", "-n", bundle + "/.MainActivity").decode())
    time.sleep(6)


def snapshot(tag):
    if ios:
        raw = run("xcrun", "simctl", "io", device, "screenshot", "--type=png", "-")
    else:
        raw = run("adb", "exec-out", "screencap", "-p")
    img = Image.open(io.BytesIO(raw)).convert("RGB")
    img.thumbnail((420, 900))
    img.save(out / (tag + ".jpg"), quality=85)
    w, h = img.size
    body = img.crop((0, h // 10, w, h * 9 // 10)).convert("L")
    if tag.split("-")[-1] in ("boot", "lang", "login", "reset", "end"):
        img.thumbnail((220, 480))
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=67)
        print("PREVIEW", tag, base64.b64encode(buf.getvalue()).decode())
    return round(ImageStat.Stat(body).stddev[0], 1), hashlib.sha256(body.tobytes()).hexdigest()[:12]


def alive():
    if ios:
        return bundle in run("xcrun", "simctl", "spawn", device, "launchctl", "list").decode()
    return bool(run("adb", "shell", "pidof", bundle).strip())


def open_path(path):
    url = "flexamarket:///" + path
    if ios:
        # Slow Intel runners sometimes return a CoreSimulator timeout (60)
        # during link delivery. Retry only this transport failure and only
        # while the same app is alive; propagate other errors immediately.
        try:
            run("xcrun", "simctl", "openurl", device, url)
        except (sp.CalledProcessError, sp.TimeoutExpired) as exc:
            if getattr(exc, "returncode", 60) != 60 or not alive():
                raise
            print("SIMULATOR URL TIMEOUT", path, flush=True)
            time.sleep(4)
            run("xcrun", "simctl", "openurl", device, url, timeout=80)
        time.sleep(2.5)
    else:
        s = run("adb", "shell", "am", "start", "-W", "-a", "android.intent.action.VIEW",
                "-d", url, "-p", bundle)
        if b"Error:" in s:
            raise ValueError(s[:180])
    time.sleep(1.65 if small or path.startswith("auth/") else 1.05)


def scan():
    priority = ["language-picker", "auth/login", "auth/forgot-password", "auth/register", "search", "settings",
                "restaurant", "beauty", "services", "services/digital", "autoparts", "wholesale", "subscription",
                "boost-video", "cart", "checkout", "support", "notifications", "profile",
                "wholesale/admin/products", "help-center", "track", "calculator", "chatbot", "admin", "tv"]
    routes = []
    for f in sorted(Path("artifacts/mobile/app").rglob("*.tsx")):
        if f.stem in ("_layout", "+not-found") or "music" in f.parts or f.stem == "music":
            continue
        route = f.relative_to("artifacts/mobile/app").with_suffix("").as_posix()
        url = re.sub(r"(^|/)index$", "", route.replace("(tabs)/", ""))
        url = re.sub(r"\[\w+\]", "1", url).replace("[", "").replace("]", "")
        if (not small and os.getenv("FOCUSED") != "true") or url in priority:
            routes.append((route, url))
    routes.sort(key=lambda item: priority.index(item[1]) if item[1] in priority else 100)
    if not routes:
        raise RuntimeError("No route files found")
    errors = 0
    failures, flat, distinct, initial = [], [], set(), set()
    trace = out / (group + "-routes.jsonl")
    for index, (file, path) in enumerate(routes):
        tag = group + "-" + {0:"lang",1:"login",2:"reset"}.get(index, str(index))
        record = dict(file=file, path=path, tag=tag)
        try:
            if index and index % (15 if ios else 45) == 0 and os.getenv("CONTINUOUS") != "true":
                if ios:
                    sp.run(["xcrun", "simctl", "terminate", device, bundle], capture_output=True, timeout=18)
                else:
                    run("adb", "shell", "am", "force-stop", bundle)
                launch()
            before = time.monotonic()
            open_path(path)
            deviation, digest = snapshot(tag)
            # Recheck a possible blank after loading and navigation settle.
            if deviation < 1:
                time.sleep(2.5)
                deviation, digest = snapshot(tag)
                record["resampled"] = True
            if deviation < 1:
                flat.append(path)
            distinct.add(digest)
            if index < 3:
                initial.add(digest)
            record.update(sd=deviation, frame=digest, alive=alive(),
                          capture_ms=round((time.monotonic()-before)*1000))
            # This measures the probe including settle time, never startup latency.
            if not ios and (index % 45 == 0 or index == len(routes) - 1):
                memory = run("adb", "shell", "dumpsys", "meminfo", bundle).decode()
                pss = re.search(r"TOTAL PSS:\s+(\d+)", memory)
                if pss:
                    record["pss_kb"] = int(pss.group(1))
            if not record["alive"]:
                launch()
                errors += 1
            else:
                errors = 0
        except Exception as exc:
            record["error"] = str(exc)[:200]
            errors += 1
        if not record.get("alive"):
            failures.append(path)
        with trace.open("a", encoding="utf-8") as stream:
            stream.write(json.dumps(record) + "\n")
        print("PROBE", json.dumps(record), flush=True)
        if errors >= 4:
            raise RuntimeError("four successive route or process failures")
    snapshot(group + "-end")
    summary = dict(count=len(routes), distinct=len(distinct), failures=failures, flat=flat)
    print("REPORT", group, json.dumps(summary))
    (out / (group + ".json")).write_text(json.dumps(summary, indent=2))
    # The picker, login and reset must differ. Home followed by a system
    # confirmation on every link previously appeared to pass with two frames.
    if failures or len(initial) != min(3, len(routes)) or (small and flat):
        raise RuntimeError("Inspect missing, identical, or blank frames in " + group)



if __name__ == "__main__":
    launch()
    print("INITIAL", snapshot(group + "-boot"))
    scan()
