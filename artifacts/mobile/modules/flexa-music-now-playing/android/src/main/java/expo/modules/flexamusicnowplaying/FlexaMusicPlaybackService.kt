package expo.modules.flexamusicnowplaying

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Bundle
import android.support.v4.media.MediaBrowserCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.media.MediaBrowserServiceCompat
import androidx.media.app.NotificationCompat as MediaNotificationCompat
import androidx.media.session.MediaButtonReceiver
import java.net.URL
import java.util.concurrent.Executors

/**
 * Foreground mediaPlayback + MediaBrowserService hosting MediaSession.
 *
 * MediaBrowserService is required for many car head units / Android Auto stacks
 * to discover transport controls (play/pause/next/prev). A plain FGS session
 * alone often shows metadata with no AVRCP action buttons.
 */
class FlexaMusicPlaybackService : MediaBrowserServiceCompat() {
  companion object {
    const val CHANNEL_ID = "flexa_music_playback"
    const val NOTIFICATION_ID = 44102
    const val BROWSER_ROOT = "flexa_music_root"
  }

  inner class LocalBinder : android.os.Binder() {
    fun getService(): FlexaMusicPlaybackService = this@FlexaMusicPlaybackService
  }

  private val binder = LocalBinder()
  lateinit var mediaSession: MediaSessionCompat
    private set

  private var module: FlexaMusicNowPlayingModule? = null
  private var title: String = "Flexa Music"
  private var artist: String = ""
  private var isPlaying: Boolean = false
  private var artwork: Bitmap? = null
  private val io = Executors.newSingleThreadExecutor()

  override fun onCreate() {
    super.onCreate()
    ensureChannel()

    val mbrComponent = ComponentName(this, MediaButtonReceiver::class.java)
    val mbrIntent = PendingIntent.getBroadcast(
      this,
      0,
      Intent(Intent.ACTION_MEDIA_BUTTON).setClass(this, MediaButtonReceiver::class.java),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    // 4-arg constructor registers the MediaButtonReceiver for Bluetooth / wired headsets.
    mediaSession = MediaSessionCompat(this, "FlexaMusic", mbrComponent, mbrIntent).apply {
      setFlags(
        MediaSessionCompat.FLAG_HANDLES_MEDIA_BUTTONS or
          MediaSessionCompat.FLAG_HANDLES_TRANSPORT_CONTROLS,
      )
      setMediaButtonReceiver(mbrIntent)
      setCallback(object : MediaSessionCompat.Callback() {
        override fun onPlay() {
          module?.emitRemote("play")
        }

        override fun onPause() {
          module?.emitRemote("pause")
        }

        override fun onSkipToNext() {
          module?.emitRemote("next")
        }

        override fun onSkipToPrevious() {
          module?.emitRemote("previous")
        }

        override fun onStop() {
          module?.emitRemote("stop")
        }

        override fun onSeekTo(pos: Long) {
          module?.emitRemote("seek", pos)
        }

        override fun onPlayFromMediaId(mediaId: String?, extras: Bundle?) {
          module?.emitRemote("play")
        }

        override fun onPlayFromSearch(query: String?, extras: Bundle?) {
          module?.emitRemote("play")
        }
      })
      // Seed transport actions immediately so AVRCP / car UIs advertise buttons
      // even before the first JS metadata flush.
      setPlaybackState(buildTransportState(PlaybackStateCompat.STATE_PAUSED, 0L, 0f))
      isActive = true
    }
    sessionToken = mediaSession.sessionToken
  }

  override fun onBind(intent: Intent?): android.os.IBinder? {
    // MediaBrowser / car stacks bind with SERVICE_INTERFACE; JS module uses LocalBinder.
    if (intent?.action == SERVICE_INTERFACE) {
      return super.onBind(intent)
    }
    return binder
  }

  override fun onGetRoot(
    clientPackageName: String,
    clientUid: Int,
    rootHints: Bundle?,
  ): BrowserRoot {
    // Allow car / Bluetooth stacks to browse; children stay empty (queue lives in JS).
    return BrowserRoot(BROWSER_ROOT, null)
  }

  override fun onLoadChildren(
    parentId: String,
    result: Result<MutableList<MediaBrowserCompat.MediaItem>>,
  ) {
    result.sendResult(mutableListOf())
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Headset / car stereo MEDIA_BUTTON → MediaSession callback → JS remote command.
    if (intent != null && Intent.ACTION_MEDIA_BUTTON == intent.action) {
      MediaButtonReceiver.handleIntent(mediaSession, intent)
    }
    when (intent?.action) {
      "flexa.music.play" -> module?.emitRemote("play")
      "flexa.music.pause" -> module?.emitRemote("pause")
      "flexa.music.next" -> module?.emitRemote("next")
      "flexa.music.previous" -> module?.emitRemote("previous")
      "flexa.music.stop" -> module?.emitRemote("stop")
    }
    startForeground(NOTIFICATION_ID, buildNotification())
    return START_STICKY
  }

  override fun onDestroy() {
    try {
      mediaSession.isActive = false
      mediaSession.release()
    } catch (_: Exception) {
    }
    io.shutdownNow()
    super.onDestroy()
  }

  fun attachModule(mod: FlexaMusicNowPlayingModule) {
    module = mod
  }

  fun updateNotification(
    newTitle: String,
    newArtist: String,
    playing: Boolean,
    artworkUrl: String?,
    onArtwork: ((Bitmap?) -> Unit)? = null,
  ) {
    title = newTitle.ifBlank { "Flexa Music" }
    artist = newArtist
    isPlaying = playing
    if (!artworkUrl.isNullOrBlank()) {
      io.execute {
        try {
          artwork = BitmapFactory.decodeStream(URL(artworkUrl).openStream())
        } catch (_: Exception) {
          artwork = null
        }
        onArtwork?.invoke(artwork)
        startForeground(NOTIFICATION_ID, buildNotification())
      }
    } else {
      onArtwork?.invoke(null)
      startForeground(NOTIFICATION_ID, buildNotification())
    }
  }

  fun updatePlayingState(playing: Boolean) {
    isPlaying = playing
    startForeground(NOTIFICATION_ID, buildNotification())
  }

  fun stopForegroundSafe() {
    try {
      mediaSession.isActive = false
    } catch (_: Exception) {
    }
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val mgr = getSystemService(NotificationManager::class.java) ?: return
    val channel = NotificationChannel(
      CHANNEL_ID,
      "Flexa Music Playback",
      NotificationManager.IMPORTANCE_LOW,
    ).apply {
      description = "Now Playing controls for Flexa Music"
      setShowBadge(false)
    }
    mgr.createNotificationChannel(channel)
  }

  private fun buildNotification(): Notification {
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val contentIntent = PendingIntent.getActivity(
      this,
      0,
      launch,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    val builder = NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle(title)
      .setContentText(artist)
      .setSmallIcon(android.R.drawable.ic_media_play)
      .setContentIntent(contentIntent)
      .setOngoing(isPlaying)
      .setOnlyAlertOnce(true)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setStyle(
        MediaNotificationCompat.MediaStyle()
          .setMediaSession(mediaSession.sessionToken)
          .setShowActionsInCompactView(0, 1, 2),
      )
      .addAction(android.R.drawable.ic_media_previous, "Previous", mediaAction("previous"))
      .addAction(
        if (isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
        if (isPlaying) "Pause" else "Play",
        mediaAction(if (isPlaying) "pause" else "play"),
      )
      .addAction(android.R.drawable.ic_media_next, "Next", mediaAction("next"))

    artwork?.let { builder.setLargeIcon(it) }
    return builder.build()
  }

  private fun mediaAction(type: String): PendingIntent {
    val intent = Intent(this, FlexaMusicPlaybackService::class.java).apply {
      action = "flexa.music.$type"
    }
    return PendingIntent.getService(
      this,
      type.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }
}

internal fun buildTransportState(
  state: Int,
  positionMs: Long,
  speed: Float,
): PlaybackStateCompat {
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
  return PlaybackStateCompat.Builder()
    .setActions(actions)
    .setState(state, positionMs, speed)
    .build()
}
