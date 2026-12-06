import ActivityKit
import Foundation

/// Shared between the main app (starts/updates/ends) and the Live Activity widget UI.
@available(iOS 16.2, *)
public struct FlexaMusicAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    public var title: String
    public var artist: String
    public var artworkUrl: String?
    public var isPlaying: Bool
    public var elapsedMs: Double
    public var durationMs: Double

    public init(
      title: String,
      artist: String,
      artworkUrl: String? = nil,
      isPlaying: Bool,
      elapsedMs: Double,
      durationMs: Double
    ) {
      self.title = title
      self.artist = artist
      self.artworkUrl = artworkUrl
      self.isPlaying = isPlaying
      self.elapsedMs = elapsedMs
      self.durationMs = durationMs
    }
  }

  public var trackId: Int

  public init(trackId: Int) {
    self.trackId = trackId
  }
}
