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
 * Playback audio stays in expo-av; this module owns the system media session surface
 * (lock screen, media notification, Bluetooth / car AVRCP buttons).
 */
class FlexaMusicNowPlayingModule : Module() {
  private var session: MediaSessionCompat? = null
  private var serviceBound = false
  private var service: FlexaMusicPlaybackService? = null

  /** Last metadata/state from JS — replayed when the FGS MediaSession binds late. */
  private var pendingTitle: String = "Flexa Music"
  private var pendingArtist: String = ""
  private var pendingAlbum: String = ""
  private var pendingDurationMs: Long = 0L
  private var pendingPositionMs: Long = 0L
  private var pendingIsPlaying: Boolean = false
  private var pendingArtworkUrl: String? = null
  private var hasPendingUpdate = false

  private val connection = object : ServiceConnection {
    override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
      val local = binder as? FlexaMusicPlaybackService.LocalBinder ?: return
      service = local.getService()
      serviceBound = true
      service?.attachModule(this@FlexaMusicNowPlayingModule)
      session = service?.mediaSession
      // Bluetooth / car stacks ignore controls until PlaybackState is set on an active session.
      flushPendingToSession()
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
      pendingTitle = payload["title"] as? String ?: ""
      pendingArtist = payload["artist"] as? String ?: ""
      pendingAlbum = payload["album"] as? String ?: ""
      pendingDurationMs = (payload["durationMs"] as? Number)?.toLong() ?: 0L
      pendingPositionMs = (payload["positionMs"] as? Number)?.toLong() ?: 0L
      pendingIsPlaying = payload["isPlaying"] as? Boolean ?: false
      pendingArtworkUrl = payload["artworkUrl"] as? String
      hasPendingUpdate = true
      flushPendingToSession()
    }

    AsyncFunction("updatePlaybackState") { isPlaying: Boolean, positionMs: Double ->
      pendingIsPlaying = isPlaying
      pendingPositionMs = positionMs.toLong()
      hasPendingUpdate = true
      applyPlaybackState(isPlaying, positionMs.toLong())
      service?.updatePlayingState(isPlaying)
    }

    AsyncFunction("clearNowPlaying") {
      hasPendingUpdate = false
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

  private fun flushPendingToSession() {
    if (!hasPendingUpdate) return
    val active = session ?: return

    val metaBuilder = MediaMetadataCompat.Builder()
      .putString(MediaMetadataCompat.METADATA_KEY_TITLE, pendingTitle.ifBlank { "Flexa Music" })
      .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, pendingArtist)
      .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, pendingAlbum)
      .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, pendingDurationMs)
    active.setMetadata(metaBuilder.build())
    applyPlaybackState(pendingIsPlaying, pendingPositionMs)
    service?.updateNotification(
      pendingTitle,
      pendingArtist,
      pendingIsPlaying,
      pendingArtworkUrl,
    ) { bitmap ->
      if (bitmap != null) {
        val withArt = MediaMetadataCompat.Builder()
          .putString(MediaMetadataCompat.METADATA_KEY_TITLE, pendingTitle.ifBlank { "Flexa Music" })
          .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, pendingArtist)
          .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, pendingAlbum)
          .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, pendingDurationMs)
          .putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, bitmap)
          .putBitmap(MediaMetadataCompat.METADATA_KEY_DISPLAY_ICON, bitmap)
          .build()
        session?.setMetadata(withArt)
      }
    }
  }

  private fun applyPlaybackState(isPlaying: Boolean, positionMs: Long) {
    val active = session ?: return
    val actions =
      PlaybackStateCompat.ACTION_PLAY or
        PlaybackStateCompat.ACTION_PAUSE or
        PlaybackStateCompat.ACTION_PLAY_PAUSE or
        PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
        PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS or
        PlaybackStateCompat.ACTION_SEEK_TO or
        PlaybackStateCompat.ACTION_STOP or
        PlaybackStateCompat.ACTION_PLAY_FROM_MEDIA_ID or
        PlaybackStateCompat.ACTION_PLAY_FROM_SEARCH
    val state = PlaybackStateCompat.Builder()
      .setActions(actions)
      .setState(
        if (isPlaying) PlaybackStateCompat.STATE_PLAYING else PlaybackStateCompat.STATE_PAUSED,
        positionMs,
        if (isPlaying) 1f else 0f,
      )
      .build()
    active.setPlaybackState(state)
    active.isActive = true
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
