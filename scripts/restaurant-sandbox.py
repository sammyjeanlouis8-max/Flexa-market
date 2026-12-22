"""Explicit sandbox probes. Never invoked by push, app startup or release automation."""
import argparse
import base64
import http.client
import json
import os
import pathlib
import re
import subprocess
import tempfile
import urllib.parse
import uuid


def require(condition):
    if not condition:
        raise ValueError("verification failed")


def stripe():
    key = os.environ["STRIPE_TEST_SECRET_KEY"]
    require(key.startswith(("sk_test_", "rk_test_")))
    run = uuid.uuid4().hex

    def post(path, operation, **fields):
        conn = http.client.HTTPSConnection("api.stripe.com", timeout=20)
        try:
            conn.request("POST", "/v1/" + path, urllib.parse.urlencode(fields), {
                "Authorization": "Bearer " + key,
                "Content-Type": "application/x-www-form-urlencoded",
                "Idempotency-Key": "restaurant-818-" + run + "-" + operation,
            })
            response = conn.getresponse()
            return response.status, json.load(response)
        finally:
            conn.close()

    # Isolated processor fixture, unrelated to any product or financial policy.
    fields = {"amount": 100, "currency": "usd", "confirm": "true", "payment_method_types[]": "card"}
    status, body = post("payment_intents", "decline", payment_method="pm_card_chargeDeclined", **fields)
    require(status == 402 and body["error"]["code"] == "card_declined")
    status, intent = post("payment_intents", "approve", payment_method="pm_card_visa", **fields)
    require(status == 200 and intent["livemode"] is False and intent["status"] == "succeeded")
    try:
        require(intent["amount_received"] == 100 and intent["currency"] == "usd")
        status, replay = post("payment_intents", "approve", payment_method="pm_card_visa", **fields)
        require(status == 200 and replay["id"] == intent["id"] and replay["livemode"] is False)
    finally:
        status, refund = post("refunds", "refund", payment_intent=intent["id"])
        require(status == 200 and refund["status"] == "succeeded" and refund["amount"] == 100
                and refund["payment_intent"] == intent["id"] and refund["currency"] == "usd")
    print("Stripe sandbox decline, success, replay and full refund verified")


def wasabi():
    region = os.environ["WASABI_REGION"]
    bucket = os.environ["WASABI_BUCKET_NAME"]
    require(re.fullmatch("[a-z0-9-]+", region) and re.fullmatch("[a-z0-9][a-z0-9.-]+", bucket))
    host = "s3." + region + ".wasabisys.com"
    key = "qa/restaurant/pr-818/" + uuid.uuid4().hex + ".png"
    env = dict(PATH=os.environ["PATH"], AWS_EC2_METADATA_DISABLED="true",
               AWS_ACCESS_KEY_ID=os.environ["WASABI_ACCESS_KEY"],
               AWS_SECRET_ACCESS_KEY=os.environ["WASABI_SECRET_KEY"])
    require(env["AWS_ACCESS_KEY_ID"] and env["AWS_SECRET_ACCESS_KEY"])
    png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
    with tempfile.TemporaryDirectory() as td:
        env["HOME"] = td
        source = pathlib.Path(td) / "source.png"
        target = pathlib.Path(td) / "received.png"
        source.write_bytes(png)

        def aws(operation, *args):
            subprocess.run(["aws", "s3api", operation, "--region", region, "--endpoint-url",
                            "https://" + host, "--bucket", bucket, "--key", key, *args],
                           check=True, timeout=40, env=env, capture_output=True)

        print("Reserved synthetic test key", key)
        aws("put-object", "--body", str(source), "--content-type", "image/png", "--if-none-match", "*")
        aws("get-object", str(target))
        require(target.read_bytes() == png)
        conn = http.client.HTTPSConnection(host, timeout=15)
        try:
            conn.request("GET", "/" + bucket + "/" + key)
            require(conn.getresponse().status == 403)
        finally:
            conn.close()
    print("Wasabi upload, byte comparison and anonymous denial verified. Test object retained.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=["stripe-test-only", "wasabi-retain-test-image"])
    args = parser.parse_args()
    try:
        (stripe if args.operation == "stripe-test-only" else wasabi)()
    except Exception:
        raise SystemExit("Sandbox verification failed. Review access and provider test history privately.") from None
