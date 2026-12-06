import ExpoModulesCore
import MediaPlayer
import UIKit

/**
 * Bridges Flexa Music queue state into MPNowPlayingInfoCenter + MPRemoteCommandCenter
 * so Lock Screen, Control Center, Dynamic Island (system media), and Bluetooth remotes work.
 * Audio itself remains owned by expo-av; this module only publishes metadata + commands.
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
    }

    AsyncFunction("updatePlaybackState") { (isPlaying: Bool, positionMs: Double) in
      var info = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
      info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = max(0, positionMs) / 1000.0
      info[MPNowPlayingInfoPropertyPlaybackRate] = isPlaying ? 1.0 : 0.0
      MPNowPlayingInfoCenter.default().nowPlayingInfo = info
      MPNowPlayingInfoCenter.default().playbackState = isPlaying ? .playing : .paused
    }

    AsyncFunction("clearNowPlaying") { () in
      MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
      MPNowPlayingInfoCenter.default().playbackState = .stopped
    }
  }

  private func ensureRemoteCommands() {
    if commandsWired { return }
    commandsWired = true
    let center = MPRemoteCommandCenter.shared()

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
      self?.sendEvent("onRemoteCommand", ["type": "play"])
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
