package expo.modules.flexamusicnowplaying

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.IBinder
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Publishes Now Playing metadata + MediaSession remote commands for Flexa Music.
 * Playback audio stays in expo-av; this module owns the system media session surface.
 */
class FlexaMusicNowPlayingModule : Module() {
  private var session: MediaSessionCompat? = null
  private var serviceBound = false
  private var service: FlexaMusicPlaybackService? = null

  private val connection = object : ServiceConnection {
    override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
      val local = binder as? FlexaMusicPlaybackService.LocalBinder ?: return
      service = local.getService()
      serviceBound = true
      service?.attachModule(this@FlexaMusicNowPlayingModule)
      session = service?.mediaSession
    }

    override fun onServiceDisconnected(name: ComponentName?) {
      serviceBound = false
      service = null
      session = null
    }
  }

  override fun definition() = ModuleDefinition {
    Name("FlexaMusicNowPlaying")
    Events("onRemoteCommand")

    OnCreate {
      ensureService()
    }

    OnDestroy {
      try {
        if (serviceBound) {
          appContext.reactContext?.unbindService(connection)
        }
      } catch (_: Exception) {
      }
      serviceBound = false
      service = null
      session = null
    }

    AsyncFunction("updateNowPlaying") { payload: Map<String, Any?> ->
      ensureService()
      val title = payload["title"] as? String ?: ""
      val artist = payload["artist"] as? String ?: ""
      val album = payload["album"] as? String ?: ""
      val durationMs = (payload["durationMs"] as? Number)?.toLong() ?: 0L
      val positionMs = (payload["positionMs"] as? Number)?.toLong() ?: 0L
      val isPlaying = payload["isPlaying"] as? Boolean ?: false
      val artworkUrl = payload["artworkUrl"] as? String

      val metaBuilder = MediaMetadataCompat.Builder()
        .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
        .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, artist)
        .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, album)
        .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durationMs)
      // Album art is applied asynchronously in the service; seed metadata first.
      session?.setMetadata(metaBuilder.build())
      applyPlaybackState(isPlaying, positionMs)
      service?.updateNotification(title, artist, isPlaying, artworkUrl) { bitmap ->
        if (bitmap != null) {
          val withArt = MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, artist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, album)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durationMs)
            .putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, bitmap)
            .putBitmap(MediaMetadataCompat.METADATA_KEY_DISPLAY_ICON, bitmap)
            .build()
          session?.setMetadata(withArt)
        }
      }
    }

    AsyncFunction("updatePlaybackState") { isPlaying: Boolean, positionMs: Double ->
      applyPlaybackState(isPlaying, positionMs.toLong())
      service?.updatePlayingState(isPlaying)
    }

    AsyncFunction("clearNowPlaying") {
      applyPlaybackState(false, 0L)
      session?.setMetadata(null)
      service?.stopForegroundSafe()
    }
  }

  fun emitRemote(type: String, positionMs: Long? = null) {
    val body = mutableMapOf<String, Any>("type" to type)
    if (positionMs != null) body["positionMs"] = positionMs.toDouble()
    sendEvent("onRemoteCommand", body)
  }

  private fun applyPlaybackState(isPlaying: Boolean, positionMs: Long) {
    val actions =
      PlaybackStateCompat.ACTION_PLAY or
        PlaybackStateCompat.ACTION_PAUSE or
        PlaybackStateCompat.ACTION_PLAY_PAUSE or
        PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
        PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS or
        PlaybackStateCompat.ACTION_SEEK_TO or
        PlaybackStateCompat.ACTION_STOP
    val state = PlaybackStateCompat.Builder()
      .setActions(actions)
      .setState(
        if (isPlaying) PlaybackStateCompat.STATE_PLAYING else PlaybackStateCompat.STATE_PAUSED,
        positionMs,
        if (isPlaying) 1f else 0f,
      )
      .build()
    session?.setPlaybackState(state)
  }

  private fun ensureService() {
    val ctx = appContext.reactContext ?: return
    if (serviceBound && session != null) return
    val intent = Intent(ctx, FlexaMusicPlaybackService::class.java)
    try {
      if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
        ctx.startForegroundService(intent)
      } else {
        ctx.startService(intent)
      }
      ctx.bindService(intent, connection, Context.BIND_AUTO_CREATE)
    } catch (_: Exception) {
      /* Android 12+ background start limits — MediaSession still useful when foregrounded */
    }
  }
}
