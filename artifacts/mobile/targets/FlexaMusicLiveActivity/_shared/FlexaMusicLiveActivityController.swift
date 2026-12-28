import ActivityKit
import Foundation

/**
 * Runs in the main app target (via apple-targets `_shared`).
 * The Expo Now Playing module posts notifications; this controller owns ActivityKit
 * so Attributes live in one Swift module shared with the widget extension.
 */
@objc(FlexaMusicLiveActivityController)
public final class FlexaMusicLiveActivityController: NSObject {
  @objc public static let shared = FlexaMusicLiveActivityController()

  private var lastPush: TimeInterval = 0
  private var lastPlaying: Bool?

  private override init() {
    super.init()
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(onUpdate(_:)),
      name: Notification.Name("FlexaMusicLiveActivity.update"),
      object: nil
    )
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(onClear(_:)),
      name: Notification.Name("FlexaMusicLiveActivity.clear"),
      object: nil
    )
  }

  @objc private func onUpdate(_ note: Notification) {
    guard #available(iOS 16.2, *) else { return }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    guard let info = note.userInfo else { return }

    let title = info["title"] as? String ?? "Flexa Music"
    let artist = info["artist"] as? String ?? ""
    let artworkUrl = info["artworkUrl"] as? String
    let isPlaying = info["isPlaying"] as? Bool ?? false
    let elapsedMs = info["positionMs"] as? Double ?? 0
    let durationMs = info["durationMs"] as? Double ?? 0
    let trackId = (info["trackId"] as? Int)
      ?? Int(info["trackId"] as? Double ?? 0)
    let force = info["force"] as? Bool ?? false

    let state = FlexaMusicAttributes.ContentState(
      title: title,
      artist: artist,
      artworkUrl: artworkUrl,
      isPlaying: isPlaying,
      elapsedMs: elapsedMs,
      durationMs: durationMs
    )

    let now = Date().timeIntervalSince1970
    let playingChanged = lastPlaying.map { $0 != isPlaying } ?? true
    lastPlaying = isPlaying

    if let activity = Activity<FlexaMusicAttributes>.activities.first {
      if !force && !playingChanged && now - lastPush < 5 { return }
      lastPush = now
      Task { await activity.update(ActivityContent(state: state, staleDate: nil)) }
      return
    }

    do {
      _ = try Activity.request(
        attributes: FlexaMusicAttributes(trackId: trackId),
        content: ActivityContent(state: state, staleDate: nil),
        pushType: nil
      )
      lastPush = now
    } catch {
      /* disabled in Settings */
    }
  }

  @objc private func onClear(_ note: Notification) {
    guard #available(iOS 16.2, *) else { return }
    for activity in Activity<FlexaMusicAttributes>.activities {
      Task { await activity.end(nil, dismissalPolicy: .immediate) }
    }
    lastPlaying = nil
  }
}

/// Eagerly register observers when the main app loads `_shared` sources.
private let __flexaMusicLiveActivityBootstrap: Void = {
  _ = FlexaMusicLiveActivityController.shared
  return ()
}()
