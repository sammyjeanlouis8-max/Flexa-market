/**
 * Home grid keeps 3 phone columns and autoplays listing product videos in-tile (muted).
 * PDP plays product video with sound on tap while photos remain swipeable.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

describe("home product video autoplay", () => {
  it("HomeProductCard mounts muted looping Video only for the active tile", () => {
    const src = read("components/HomeProductCard.tsx");
    assert.match(src, /videoUrl/);
    assert.match(src, /videoActive/);
    assert.match(src, /from "expo-av"/);
    assert.match(src, /isMuted/);
    assert.match(src, /isLooping/);
    assert.match(src, /shouldPlay=\{shouldPlay\}/);
    assert.match(src, /home-product-video-mute/);
    // Solid TikTok Shop: one native player — mount only when active.
    assert.match(src, /mountPlayer/);
    assert.match(src, /unloadAsync/);
    assert.match(src, /\{mountPlayer \? \(/);
  });

  it("Home tab clears active video when leaving Accueil", () => {
    const home = read("app/(tabs)/index.tsx");
    assert.match(home, /useFocusEffect/);
    assert.match(home, /setActiveProductVideoId\(null\)/);
    assert.match(home, /removeClippedSubviews=\{Platform\.OS === "android"\}/);
  });

  it("Home tab wires listingVideoUrl + 60% viewability into a single active tile", () => {
    const home = read("app/(tabs)/index.tsx");
    const metrics = read("lib/getGridMetrics.ts");
    assert.match(metrics, /columns/);
    assert.match(home, /numColumns=\{gridMetrics\.columns\}/);
    assert.match(home, /listingVideoUrl/);
    assert.match(home, /toPlayableVideoUrl\(item\.listingVideoUrl\)/);
    assert.match(home, /videoActive=\{activeProductVideoId === item\.id\}/);
    assert.match(home, /itemVisiblePercentThreshold:\s*60/);
    assert.match(home, /onViewableItemsChanged=\{onViewableProductsChanged\}/);
    assert.match(home, /viewabilityConfig=\{productViewabilityConfig\}/);
  });

  it("promo-strip fillers autoplay listing product video like web Today's Picks", () => {
    const home = read("app/(tabs)/index.tsx");
    assert.match(home, /promo-fill-/);
    assert.match(home, /videoUrl=\{toPlayableVideoUrl\(item\.listingVideoUrl\)/);
    assert.match(home, /videoActive=\{activeProductVideoId === item\.id\}/);
    assert.match(home, /PROMO_STRIP_SCROLL_AWAY_Y/);
    assert.match(home, /pickFirstListingVideoId/);
    assert.match(home, /playsInSilentModeIOS:\s*true/);
    assert.match(home, /waitForInteraction:\s*false/);
  });

  it("does not substitute boostVideoUrl for product tiles", () => {
    const card = read("components/HomeProductCard.tsx");
    const home = read("app/(tabs)/index.tsx");
    assert.doesNotMatch(card, /boostVideoUrl/);
    assert.match(home, /toPlayableVideoUrl\(item\.listingVideoUrl\)/);
    assert.doesNotMatch(
      home,
      /boostVideoUrl\s*\|\|\s*.*listingVideoUrl/,
    );
  });

  it("search/category ListingCard supports muted product video autoplay", () => {
    const card = read("components/ListingCard.tsx");
    const search = read("app/(tabs)/search.tsx");
    assert.match(card, /toPlayableVideoUrl/);
    assert.match(card, /videoActive/);
    assert.match(search, /itemVisiblePercentThreshold:\s*60/);
    assert.match(search, /videoActive=\{activeProductVideoId === item\.id\}/);
  });
});

describe("listing detail product video playback", () => {
  it("PDP uses playable stream URL and plays with sound on tap", () => {
    const pdp = read("components/listing/PremiumListingDetail.tsx");
    assert.match(pdp, /toPlayableVideoUrl/);
    assert.match(pdp, /toVideoPosterUrl/);
    assert.match(pdp, /playsInSilentModeIOS:\s*true/);
    assert.match(pdp, /playGalleryVideoWithSound|toggleGalleryVideoPlayback/);
    assert.match(pdp, /listing-gallery-video/);
    assert.match(pdp, /listing-gallery-video-mute/);
    assert.match(pdp, /listing-gallery-video-retry/);
    assert.match(pdp, /ResizeMode\.CONTAIN/);
  });

  it("keeps photos first so buyers can swipe photos alongside video", () => {
    const pdp = read("components/listing/PremiumListingDetail.tsx");
    assert.match(pdp, /Images first|images first|Keep photos first/i);
    assert.match(pdp, /type: "video"/);
    assert.match(pdp, /type: "image"/);
  });

  it("pauses when backgrounded or navigating away", () => {
    const pdp = read("components/listing/PremiumListingDetail.tsx");
    assert.match(pdp, /AppState\.addEventListener/);
    assert.match(pdp, /pauseAsync/);
  });

  it("keeps shouldPlay on user intent so buffering cannot freeze playback", () => {
    const pdp = read("components/listing/PremiumListingDetail.tsx");
    assert.match(pdp, /galleryVideoWantsPlay/);
    assert.match(pdp, /shouldPlay=\{galleryVideoWantsPlay\}/);
    assert.match(pdp, /Buffering flips isPlaying/);
    assert.doesNotMatch(pdp, /setGalleryVideoPlaying\(\!\!st\.isPlaying\)/);
    assert.doesNotMatch(pdp, /setGalleryVideoWantsPlay\(\!\!st\.isPlaying\)/);
    // Single active surface: gallery Video unmounts while fullscreen is open.
    assert.match(pdp, /idx === imageIndex && !fullscreen/);
  });
});

describe("listing video touch and loading regressions", () => {
  function harness({ player, error = false } = {}) {
    const source = read("components/listing/PremiumListingDetail.tsx");
    const callback = source.match(/const playGalleryVideoWithSound = useCallback\((async \(\) => \{[\s\S]*?\n  \}), \[fullscreen,/)[1];
    const attempt = { current: 0 };
    const wants = { current: false };
    const state = { loading: false, error, reloads: 0 };
    const setIntent = (value) => { attempt.current++; wants.current = value; };
    const play = require("node:vm").runInNewContext("(" + callback + ")", {
      setGalleryVideoError: (v) => { state.error = v; },
      setGalleryVideoLoading: (v) => { state.loading = v; },
      setVideoPlaybackIntent: setIntent,
      videoAttemptRef: attempt,
      galleryVideoWantsPlayRef: wants,
      galleryVideoError: error,
      galleryVideoMuted: false,
      setVideoRetryKey: (fn) => { state.reloads = fn(state.reloads); },
      Audio: { setAudioModeAsync: async () => {} },
      fullscreen: false,
      galleryVideoRef: { current: player },
      fullscreenVideoRef: { current: null },
    });
    return { play, state, wants, setIntent };
  }
  it("retains intent until a native source finishes loading", async () => {
    const h = harness({ player: { getStatusAsync: async () => ({ isLoaded: false }), playAsync: async () => assert.fail("unloaded player") } });
    await h.play();
    assert.equal(h.wants.current, true);
    assert.equal(h.state.error, false);
  });
  it("does not start a player after navigation or cancellation", async () => {
    let resolveStatus;
    const status = new Promise((resolve) => { resolveStatus = resolve; });
    const h = harness({ player: { getStatusAsync: () => status, playAsync: async () => assert.fail("cancelled player") } });
    const task = h.play();
    await Promise.resolve();
    h.setIntent(false);
    resolveStatus({ isLoaded: true });
    await task;
    assert.equal(h.wants.current, false);
  });
  it("retries a failed player by remounting it instead of playing the failed source", async () => {
    const h = harness({ error: true, player: { getStatusAsync: async () => assert.fail("failed native source") } });
    await h.play();
    assert.equal(h.state.reloads, 1);
    assert.equal(h.state.error, false);
    assert.equal(h.wants.current, true);
  });
  it("gives the gallery overlay and fullscreen an interactive accessible play target", () => {
    const source = read("components/listing/PremiumListingDetail.tsx");
    assert.match(source, /style=\{styles.mediaOverlay\}[\s\S]*?<GesturePressable[\s\S]*?listing-overlay-video-play[\s\S]*?onPress=\{\(\) => void playGalleryVideoWithSound\(\)\}/);
    assert.match(source, /<Pressable\s+style=\{styles.fullscreenVideoHint\}[\s\S]*?listing-fullscreen-video-play[\s\S]*?void playGalleryVideoWithSound\(\)/);
  });
});
