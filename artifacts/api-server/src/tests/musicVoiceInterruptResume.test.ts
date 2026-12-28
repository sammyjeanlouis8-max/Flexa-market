import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (rel: string) =>
  readFileSync(join(__dirname, "../../../", rel), "utf8");

describe("music resumes after voice / interruptions (not manual pause)", () => {
  it("web musicStore exposes soft interrupt APIs distinct from manual pause", () => {
    const store = read("marketplace/src/lib/musicStore.ts");
    expect(store).toMatch(/export function musicPauseForInterruption/);
    expect(store).toMatch(/export function musicResumeAfterInterruption/);
    expect(store).toMatch(
      /export function musicRequestPause\(\): void \{[\s\S]*?_interruptedBySystem = false/,
    );
  });

  it("web AudioBubble soft-pauses and resumes Flexa Music around voice notes", () => {
    const thread = read("marketplace/src/pages/messages/MessageThread.tsx");
    expect(thread).toMatch(/musicPauseForInterruption\("chat-voice-playback"\)/);
    expect(thread).toMatch(/musicResumeAfterInterruption\("chat-voice-playback-end"\)/);
    expect(thread).toMatch(/musicResumeAfterInterruption\("chat-voice-playback-pause"\)/);
  });

  it("native chat + preview release music focus after voice ends or mid-stop", () => {
    const chat = read("mobile/app/chat/[id].tsx");
    expect(chat).toMatch(/releaseChatVoiceFocus/);
    expect(chat).toMatch(/chat-voice-playback-pause/);
    const preview = read("mobile/components/chat/VoicePreviewBar.tsx");
    expect(preview).toMatch(/voice-preview-end/);
    expect(preview).toMatch(/pauseForInterruption/);
  });
});
