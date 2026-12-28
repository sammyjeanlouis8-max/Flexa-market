import ExpoModulesCore
import MediaPlayer
import UIKit

/**
 * Bridges Flexa Music into MPNowPlayingInfoCenter + MPRemoteCommandCenter
 * (Lock Screen, Control Center, system Dynamic Island media, Bluetooth).
 *
 * Branded Live Activity / Dynamic Island UI is owned by
 * FlexaMusicLiveActivityController in the main app target (`targets/.../_shared`);
 * this module posts NotificationCenter events so Attributes stay in one Swift module.
 */
public class FlexaMusicNowPlayingModule: Module {
  private var commandsWired = false

  public func definition() -> ModuleDefinition {
    Name("FlexaMusicNowPlaying")

    Events("onRemoteCommand")

    OnCreate {
      self.ensureRemoteCommands()
    }

    AsyncFunction("updateNowPlaying") { (payload: [String: Any]) in
      self.ensureRemoteCommands()
      var info = [String: Any]()
      if let title = payload["title"] as? String { info[MPMediaItemPropertyTitle] = title }
      if let artist = payload["artist"] as? String { info[MPMediaItemPropertyArtist] = artist }
      if let album = payload["album"] as? String { info[MPMediaItemPropertyAlbumTitle] = album }
      if let durationMs = payload["durationMs"] as? Double, durationMs > 0 {
        info[MPMediaItemPropertyPlaybackDuration] = durationMs / 1000.0
      }
      if let positionMs = payload["positionMs"] as? Double {
        info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = max(0, positionMs) / 1000.0
      }
      let isPlaying = (payload["isPlaying"] as? Bool) ?? false
      info[MPNowPlayingInfoPropertyPlaybackRate] = isPlaying ? 1.0 : 0.0
      info[MPNowPlayingInfoPropertyDefaultPlaybackRate] = 1.0

      MPNowPlayingInfoCenter.default().nowPlayingInfo = info
      MPNowPlayingInfoCenter.default().playbackState = isPlaying ? .playing : .paused

      if let artworkUrl = payload["artworkUrl"] as? String, let url = URL(string: artworkUrl) {
        self.loadArtwork(url: url)
      }

      var userInfo = payload
      userInfo["force"] = true
      userInfo["isPlaying"] = isPlaying
      NotificationCenter.default.post(
        name: Notification.Name("FlexaMusicLiveActivity.update"),
        object: nil,
        userInfo: userInfo
      )
    }

    AsyncFunction("updatePlaybackState") { (isPlaying: Bool, positionMs: Double) in
      self.ensureRemoteCommands()
      var info = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
      info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = max(0, positionMs) / 1000.0
      info[MPNowPlayingInfoPropertyPlaybackRate] = isPlaying ? 1.0 : 0.0
      MPNowPlayingInfoCenter.default().nowPlayingInfo = info
      MPNowPlayingInfoCenter.default().playbackState = isPlaying ? .playing : .paused

      NotificationCenter.default.post(
        name: Notification.Name("FlexaMusicLiveActivity.update"),
        object: nil,
        userInfo: [
          "isPlaying": isPlaying,
          "positionMs": positionMs,
          "title": info[MPMediaItemPropertyTitle] as? String ?? "Flexa Music",
          "artist": info[MPMediaItemPropertyArtist] as? String ?? "",
          "durationMs": ((info[MPMediaItemPropertyPlaybackDuration] as? Double) ?? 0) * 1000.0,
          "force": false,
        ]
      )
    }

    AsyncFunction("clearNowPlaying") { () in
      MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
      MPNowPlayingInfoCenter.default().playbackState = .stopped
      NotificationCenter.default.post(
        name: Notification.Name("FlexaMusicLiveActivity.clear"),
        object: nil
      )
    }
  }

  private func ensureRemoteCommands() {
    if !commandsWired {
      commandsWired = true
      let center = MPRemoteCommandCenter.shared()

      // Transport only — disable like/rating/bookmark so car UIs show play/pause/next/prev.
      center.likeCommand.isEnabled = false
      center.dislikeCommand.isEnabled = false
      center.bookmarkCommand.isEnabled = false
      center.seekForwardCommand.isEnabled = false
      center.seekBackwardCommand.isEnabled = false
      center.skipForwardCommand.isEnabled = false
      center.skipBackwardCommand.isEnabled = false

      center.playCommand.isEnabled = true
      center.pauseCommand.isEnabled = true
      center.togglePlayPauseCommand.isEnabled = true
      center.nextTrackCommand.isEnabled = true
      center.previousTrackCommand.isEnabled = true
      center.changePlaybackPositionCommand.isEnabled = true
      center.stopCommand.isEnabled = true

      center.playCommand.addTarget { [weak self] _ in
        self?.sendEvent("onRemoteCommand", ["type": "play"])
        return .success
      }
      center.pauseCommand.addTarget { [weak self] _ in
        self?.sendEvent("onRemoteCommand", ["type": "pause"])
        return .success
      }
      center.togglePlayPauseCommand.addTarget { [weak self] _ in
        // Prefer playbackRate — Bluetooth head units often toggle before playbackState settles.
        let info = MPNowPlayingInfoCenter.default().nowPlayingInfo
        let rate = (info?[MPNowPlayingInfoPropertyPlaybackRate] as? Double) ?? 0
        let playing = rate > 0.01 || MPNowPlayingInfoCenter.default().playbackState == .playing
        self?.sendEvent("onRemoteCommand", ["type": playing ? "pause" : "play"])
        return .success
      }
      center.nextTrackCommand.addTarget { [weak self] _ in
        self?.sendEvent("onRemoteCommand", ["type": "next"])
        return .success
      }
      center.previousTrackCommand.addTarget { [weak self] _ in
        self?.sendEvent("onRemoteCommand", ["type": "previous"])
        return .success
      }
      center.stopCommand.addTarget { [weak self] _ in
        self?.sendEvent("onRemoteCommand", ["type": "stop"])
        return .success
      }
      center.changePlaybackPositionCommand.addTarget { [weak self] event in
        guard let e = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
        self?.sendEvent("onRemoteCommand", [
          "type": "seek",
          "positionMs": e.positionTime * 1000.0,
        ])
        return .success
      }
    }

    // Car / Bluetooth stacks need the app to receive remote-control events.
    DispatchQueue.main.async {
      UIApplication.shared.beginReceivingRemoteControlEvents()
    }
  }

  private func loadArtwork(url: URL) {
    URLSession.shared.dataTask(with: url) { data, _, _ in
      guard let data, let image = UIImage(data: data) else { return }
      let artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
      DispatchQueue.main.async {
        var info = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
        info[MPMediaItemPropertyArtwork] = artwork
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
      }
    }.resume()
  }
}
