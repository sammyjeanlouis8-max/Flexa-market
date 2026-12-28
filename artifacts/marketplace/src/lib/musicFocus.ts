// Voice messages must not initialize Music.
let engine: typeof import("./musicStore") | undefined;
export function registerMusicFocus(store: typeof engine) {
  engine = store;
}
export function musicPauseForInterruption(reason: string) {
  engine?.musicPauseForInterruption(reason);
}
export function musicResumeAfterInterruption(reason: string) {
  engine?.musicResumeAfterInterruption(reason);
}
