import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function read(rel: string) {
  return readFileSync(path.join(root, rel), "utf8");
}

describe("admin push notifications native/web parity", () => {
  it("web page uses /push/tokens, manual-recipients, manual-send, test-apns", () => {
    const src = read("marketplace/src/pages/AdminPushNotificationsPage.tsx");
    expect(src).toContain("/api/push/tokens");
    expect(src).toContain("/api/push/manual-recipients");
    expect(src).toContain("/api/push/manual-send");
    expect(src).toContain("/api/push/test-apns");
    expect(src).toContain("statsError");
    expect(src).toContain("sendLockRef");
  });

  it("native panel uses the same /push/* APIs (not /admin/push-notifications)", () => {
    const panel = read("mobile/components/admin/AdminPushNotificationsPanel.tsx");
    expect(panel).toContain('"/push/tokens"');
    expect(panel).toContain("/push/manual-recipients");
    expect(panel).toContain('"/push/manual-send"');
    expect(panel).toContain('"/push/test-apns"');
    expect(panel).not.toContain("/admin/push-notifications");
    expect(panel).not.toContain("/admin/push/stats");
    expect(panel).toContain('testID="admin-push-stats-retry"');
    expect(panel).toContain("sendLock");
    expect(panel).toContain('manualTitle, setManualTitle] = useState("")');
    expect(panel).toContain('manualMessage, setManualMessage] = useState("")');
  });

  it("AdminActionList wires the full panel and drops prefilled Compose push", () => {
    const list = read("mobile/components/admin/AdminActionList.tsx");
    expect(list).toContain("AdminPushNotificationsPanel");
    expect(list).not.toContain("Compose push");
    expect(list).not.toContain("Flexa Control test");
    expect(list).not.toContain("Native admin test push");
    expect(list).not.toContain("/admin/push-notifications/send");
  });

  it("i18n covers EN HT FR ES for push labels", () => {
    const native = read("mobile/i18n/nativeScreens.ts");
    for (const key of [
      "push_statsUnavailable",
      "push_statsEmpty",
      "push_sendButton",
      "push_testButton",
      "push_confirmSend",
      "push_superAdminOnly",
    ]) {
      expect(native.split(key).length).toBeGreaterThanOrEqual(5); // key + 4 locales
    }
    const es = read("marketplace/src/i18n/locales/es.ts");
    expect(es).toContain("pushNotificationsPage:");
    expect(es).toContain("Enviar notificación de prueba");
  });
});
