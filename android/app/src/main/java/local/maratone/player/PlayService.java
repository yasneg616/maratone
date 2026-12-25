package local.maratone.player;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.net.URL;

/**
 * Keeps the app alive while it plays behind other apps or with the screen off, and
 * puts the song with its three keys into the notifications, the lock screen and
 * within reach of a headset. The sound itself comes from the page.
 */
public class PlayService extends Service {
    private static final String CHANNEL = "playing";
    private static PlayService on;
    private static String title = "";
    private static String artist = "";
    private static String cover = "";
    private static boolean playing;

    private MediaSession session;
    private PowerManager.WakeLock awake;
    private Bitmap art;
    private String drawn = "";

    private final BroadcastReceiver unplugged = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (playing) MainActivity.command("toggle");
        }
    };

    /** Called with every change of song or state, from the main thread. */
    static void show(Context context, JSONObject song) {
        title = song.optString("title");
        artist = song.optString("artist");
        cover = song.optString("cover");
        playing = song.optBoolean("playing");
        if (on != null) on.update();
        else if (playing)
            try {
                context.startForegroundService(new Intent(context, PlayService.class));
            } catch (IllegalStateException e) {
                // started from behind another app: it plays without a notification
            }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        on = this;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL, "MARATONE", NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
        awake = getSystemService(PowerManager.class)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "maratone:playing");
        awake.setReferenceCounted(false);
        session = new MediaSession(this, "MARATONE");
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                if (!playing) MainActivity.command("toggle");
            }

            @Override
            public void onPause() {
                if (playing) MainActivity.command("toggle");
            }

            @Override
            public void onSkipToNext() {
                MainActivity.command("next");
            }

            @Override
            public void onSkipToPrevious() {
                MainActivity.command("prev");
            }
        });
        session.setActive(true);
        registerReceiver(unplugged, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        if (intent != null && intent.getAction() != null) MainActivity.command(intent.getAction());
        update();
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent intent) {
        stopSelf();
    }

    @Override
    public void onDestroy() {
        on = null;
        unregisterReceiver(unplugged);
        session.release();
        if (awake.isHeld()) awake.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void update() {
        if (!drawn.equals(cover)) draw(cover);
        // the next song is fetched between two songs, with the screen off as well
        if (playing) awake.acquire(3600_000);
        else if (awake.isHeld()) awake.release();
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art)
                .build());
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_PLAY
                        | PlaybackState.ACTION_PAUSE
                        | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                        | PlaybackState.ACTION_SKIP_TO_NEXT)
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1)
                .build());
        Notification note = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.note)
                .setLargeIcon(art)
                .setContentTitle(title)
                .setContentText(artist)
                .setContentIntent(PendingIntent.getActivity(this, 0,
                        new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(playing)
                .addAction(key("prev", android.R.drawable.ic_media_previous))
                .addAction(key("toggle", playing
                        ? android.R.drawable.ic_media_pause
                        : android.R.drawable.ic_media_play))
                .addAction(key("next", android.R.drawable.ic_media_next))
                .setStyle(new Notification.MediaStyle()
                        .setMediaSession(session.getSessionToken())
                        .setShowActionsInCompactView(0, 1, 2))
                .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            startForeground(1, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(1, note);
    }

    private Notification.Action key(String word, int icon) {
        Intent intent = new Intent(this, PlayService.class).setAction(word);
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), word,
                PendingIntent.getService(this, 0, intent, PendingIntent.FLAG_IMMUTABLE)).build();
    }

    /** The cover comes a moment after the title. */
    private void draw(String url) {
        drawn = url;
        art = null;
        if (!url.startsWith("https://")) return;
        new Thread(() -> {
            Bitmap picture = null;
            Uri at = Uri.parse(url);
            String path = String.valueOf(at.getPath());
            try (InputStream in = !MainActivity.HOST.equals(at.getHost())
                    ? new URL(url).openStream()
                    : path.startsWith("/file/")
                            ? new Files(this).open(path.substring(5))
                            : getAssets().open(path.substring(1))) {
                picture = BitmapFactory.decodeStream(in);
            } catch (IOException | RuntimeException e) {
                // the song goes without one
            }
            if (picture == null) return;
            int side = Math.min(512, picture.getWidth());
            Bitmap small = Bitmap.createScaledBitmap(
                    picture, side, side * picture.getHeight() / picture.getWidth(), true);
            new Handler(Looper.getMainLooper()).post(() -> {
                if (on != this || !drawn.equals(url)) return;
                art = small;
                update();
            });
        }).start();
    }
}
