import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const authRoute = readFileSync(resolve(__dirname, "../routes/auth.ts"), "utf8");
const loginPhoneWeb = readFileSync(
  resolve(__dirname, "../../../marketplace/src/pages/auth/LoginPhone.tsx"),
  "utf8",
);
const loginPhoneNative = readFileSync(
  resolve(__dirname, "../../../mobile/app/auth/login-phone.tsx"),
  "utf8",
);

describe("auth send-otp is email-only", () => {
  it("API forces email delivery and does not call Twilio SMS dual send", () => {
    assert.match(authRoute, /channel:\s*"email"\s*=\s*"email"/);
    assert.doesNotMatch(authRoute, /sendOtpDual/);
    assert.doesNotMatch(authRoute, /SMS_UNAVAILABLE/);
    assert.match(authRoute, /email-only/i);
  });

  it("web phone login requests channel=email by default", () => {
    assert.match(loginPhoneWeb, /useState<OtpChannel>\("email"\)/);
    assert.match(loginPhoneWeb, /channel:\s*"email"/);
    assert.doesNotMatch(loginPhoneWeb, /requestOtp\("sms"\)/);
    assert.doesNotMatch(loginPhoneWeb, /handleSendOtp = \(\) => requestOtp\("sms"\)/);
    assert.match(loginPhoneWeb, /weWillSendCodeEmail/);
  });

  it("native phone login requests channel=email by default", () => {
    assert.match(loginPhoneNative, /useState<"sms" \| "email">\("email"\)/);
    assert.match(loginPhoneNative, /channel:\s*"email"/);
    assert.doesNotMatch(loginPhoneNative, /sendOtp\("sms"\)/);
    assert.ok(loginPhoneNative.includes('t("auth_sendCodeEmail")'));
    const labels = readFileSync(resolve(__dirname, "../../../mobile/locales/extraEn.ts"), "utf8");
    assert.match(labels, /auth_sendCodeEmail: "Send code to email"/);
  });
});
