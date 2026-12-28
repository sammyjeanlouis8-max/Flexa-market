import ActivityKit
import SwiftUI
import WidgetKit

/**
 * Dynamic Island + Lock Screen Live Activity for Flexa Music.
 * Compact island mimics the in-app spinning vinyl (cover + orange ring cue).
 */
@available(iOS 16.2, *)
struct FlexaMusicLiveActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: FlexaMusicAttributes.self) { context in
      LockScreenMusicView(state: context.state)
        .activityBackgroundTint(Color(red: 0.04, green: 0.07, blue: 0.13))
        .activitySystemActionForegroundColor(Color(red: 1.0, green: 0.47, blue: 0.0))
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          VinylBadge(isPlaying: context.state.isPlaying, size: 44)
        }
        DynamicIslandExpandedRegion(.center) {
          VStack(alignment: .leading, spacing: 2) {
            Text(context.state.title)
              .font(.headline)
              .foregroundStyle(.white)
              .lineLimit(1)
            Text(context.state.artist)
              .font(.caption)
              .foregroundStyle(.white.opacity(0.7))
              .lineLimit(1)
          }
        }
        DynamicIslandExpandedRegion(.trailing) {
          Image(systemName: context.state.isPlaying ? "pause.fill" : "play.fill")
            .foregroundStyle(Color(red: 1.0, green: 0.47, blue: 0.0))
            .font(.title3)
            .padding(.trailing, 6)
        }
        DynamicIslandExpandedRegion(.bottom) {
          ProgressView(value: progress(state: context.state))
            .tint(Color(red: 1.0, green: 0.47, blue: 0.0))
            .padding(.horizontal, 4)
        }
      } compactLeading: {
        VinylBadge(isPlaying: context.state.isPlaying, size: 22)
      } compactTrailing: {
        Image(systemName: context.state.isPlaying ? "waveform" : "pause.fill")
          .foregroundStyle(Color(red: 1.0, green: 0.47, blue: 0.0))
          .font(.caption)
      } minimal: {
        VinylBadge(isPlaying: context.state.isPlaying, size: 18)
      }
    }
  }

  private func progress(state: FlexaMusicAttributes.ContentState) -> Double {
    guard state.durationMs > 0 else { return 0 }
    return min(1, max(0, state.elapsedMs / state.durationMs))
  }
}

@available(iOS 16.2, *)
private struct LockScreenMusicView: View {
  let state: FlexaMusicAttributes.ContentState

  var body: some View {
    HStack(spacing: 12) {
      VinylBadge(isPlaying: state.isPlaying, size: 52)
      VStack(alignment: .leading, spacing: 4) {
        Text(state.title)
          .font(.headline)
          .foregroundStyle(.white)
          .lineLimit(1)
        Text(state.artist)
          .font(.subheadline)
          .foregroundStyle(.white.opacity(0.7))
          .lineLimit(1)
        ProgressView(value: state.durationMs > 0 ? min(1, state.elapsedMs / state.durationMs) : 0)
          .tint(Color(red: 1.0, green: 0.47, blue: 0.0))
      }
      Image(systemName: state.isPlaying ? "pause.circle.fill" : "play.circle.fill")
        .font(.system(size: 28))
        .foregroundStyle(Color(red: 1.0, green: 0.47, blue: 0.0))
    }
    .padding(14)
  }
}

/// Orange-ringed “vinyl” disc used in compact / expanded / lock presentations.
private struct VinylBadge: View {
  let isPlaying: Bool
  let size: CGFloat

  var body: some View {
    ZStack {
      Circle()
        .stroke(Color(red: 1.0, green: 0.47, blue: 0.0), lineWidth: max(2, size * 0.08))
        .frame(width: size, height: size)
      Circle()
        .fill(
          LinearGradient(
            colors: [
              Color(red: 0.18, green: 0.12, blue: 0.08),
              Color(red: 0.08, green: 0.08, blue: 0.1),
            ],
            startPoint: .topLeading,
            endPoint: .bottomTrailing,
          )
        )
        .frame(width: size * 0.82, height: size * 0.82)
      Circle()
        .fill(Color.gray.opacity(0.55))
        .frame(width: size * 0.16, height: size * 0.16)
      if isPlaying {
        Image(systemName: "waveform")
          .font(.system(size: size * 0.22))
          .foregroundStyle(Color(red: 1.0, green: 0.47, blue: 0.0))
          .offset(x: size * 0.28, y: size * 0.28)
      }
    }
  }
}
