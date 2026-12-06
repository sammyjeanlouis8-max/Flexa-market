package expo.modules.flexamusicnowplaying

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Binder
import android.os.Build
import android.os.IBinder
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.media.app.NotificationCompat as MediaNotificationCompat
import java.net.URL
import java.util.concurrent.Executors

/**
 * Foreground mediaPlayback service hosting MediaSession + media-style notification.
 */
class FlexaMusicPlaybackService : Service() {
  companion object {
    const val CHANNEL_ID = "flexa_music_playback"
    const val NOTIFICATION_ID = 44102
  }

  inner class LocalBinder : Binder() {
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
    mediaSession = MediaSessionCompat(this, "FlexaMusic").apply {
      setFlags(
        MediaSessionCompat.FLAG_HANDLES_MEDIA_BUTTONS or
          MediaSessionCompat.FLAG_HANDLES_TRANSPORT_CONTROLS,
      )
      // Route headset / car Bluetooth MEDIA_BUTTON intents into this session.
      val mbr = PendingIntent.getBroadcast(
        this@FlexaMusicPlaybackService,
        0,
        Intent(Intent.ACTION_MEDIA_BUTTON).setClass(
          this@FlexaMusicPlaybackService,
          androidx.media.session.MediaButtonReceiver::class.java,
        ),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      setMediaButtonReceiver(mbr)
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
      })
      isActive = true
      // Seed a paused state so Bluetooth AVRCP discovers actionable controls immediately.
      setPlaybackState(
        PlaybackStateCompat.Builder()
          .setActions(
            PlaybackStateCompat.ACTION_PLAY or
              PlaybackStateCompat.ACTION_PAUSE or
              PlaybackStateCompat.ACTION_PLAY_PAUSE or
              PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
              PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS or
              PlaybackStateCompat.ACTION_SEEK_TO or
              PlaybackStateCompat.ACTION_STOP,
          )
          .setState(PlaybackStateCompat.STATE_PAUSED, 0L, 0f)
          .build(),
      )
    }
  }

  override fun onBind(intent: Intent?): IBinder = binder

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Headset / car stereo MEDIA_BUTTON → MediaSession callback → JS remote command.
    if (intent != null && Intent.ACTION_MEDIA_BUTTON == intent.action) {
      androidx.media.session.MediaButtonReceiver.handleIntent(mediaSession, intent)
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
    mediaSession.release()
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
