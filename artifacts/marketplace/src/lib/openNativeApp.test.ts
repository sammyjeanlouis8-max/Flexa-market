import { describe, expect, it } from "vitest";
import {
  detectMobilePlatform,
  musicAndroidIntentUrl,
  musicNativeDeepLink,
  storeUrlForPlatform,
  FLEXA_ANDROID_PLAY_STORE_URL,
  FLEXA_IOS_APP_STORE_URL,
} from "./openNativeApp";

describe("openNativeApp music deep links", () => {
  it("detects iOS / Android UAs", () => {
    expect(detectMobilePlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)")).toBe("ios");
    expect(detectMobilePlatform("Mozilla/5.0 (Linux; Android 14)")).toBe("android");
    expect(detectMobilePlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X)")).toBe("other");
  });

  it("builds flexamarket://music/play/:id deep link", () => {
    expect(musicNativeDeepLink(19)).toBe("flexamarket://music/play/19");
  });

  it("builds Android Intent with Play Store fallback", () => {
    const url = musicAndroidIntentUrl(19);
    expect(url).toContain("intent://music/play/19#Intent");
    expect(url).toContain("scheme=flexamarket");
    expect(url).toContain("package=com.flexamarket.app");
    expect(url).toContain(encodeURIComponent(FLEXA_ANDROID_PLAY_STORE_URL));
  });

  it("maps platforms to App Store / Play Store (ascAppId 6754947270)", () => {
    expect(storeUrlForPlatform("ios")).toBe(FLEXA_IOS_APP_STORE_URL);
    expect(FLEXA_IOS_APP_STORE_URL).toContain("id6754947270");
    expect(storeUrlForPlatform("android")).toBe(FLEXA_ANDROID_PLAY_STORE_URL);
    expect(storeUrlForPlatform("other")).toBeNull();
  });
});
