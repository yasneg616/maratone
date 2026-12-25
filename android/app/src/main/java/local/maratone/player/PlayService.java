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
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;

/**
 * Keeps the app alive while it plays behind other apps or with the screen off, and
 * puts the song with its keys into the notifications, the lock screen and within reach
 * of a headset. It also turns the lines of the lyrics, for the notification and for the
 * words over other apps (Words.java): a page that nobody sees is not on time. The sound
 * itself comes from the page.
 */
public class PlayService extends Service {
    private static final String CHANNEL = "playing";
    /** The words stay for so long after a pause, in ms: they may be wanted again. */
    private static final int REST = 30_000;
    /** Seconds that a line has to come early, to be read when it is sung (LEAD in desk.tsx). */
    private static final double LEAD = 0.23;

    private static final class Line {
        final double at;
        final String text;
        final String sub;

        Line(double at, String text, String sub) {
            this.at = at;
            this.text = text;
            this.sub = sub;
        }
    }

    private static PlayService on;
    // what the page said last: the song ...
    private static String seed = "";
    private static String title = "";
    private static String artist = "";
    private static String album = "";
    private static String cover = "";
    private static boolean playing;
    /** whether it can go on the list of liked songs, and whether it is there */
    private static boolean likes;
    private static boolean liked;
    // ... where it is, and since when; between two songs it plays and does not move
    private static double position;
    private static double duration;
    private static boolean moving;
    private static long told;
    // ... its words, which come later than the song
    private static String sheet = "";
    private static List<Line> lines = new ArrayList<>();
    // ... and how they are to look
    private static JSONObject look = new JSONObject();
    /** the player itself is on the screen */
    private static boolean front;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable turning = this::turn;
    private final Runnable resting = () -> {
        rested = true;
        turn();
    };
    private MediaSession session;
    private PowerManager.WakeLock awake;
    private Words words;
    private Bitmap art;
    private String drawn = "";
    private Line line;
    private boolean rested;

    private final BroadcastReceiver unplugged = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (playing) MainActivity.command("toggle");
        }
    };

    // All of these are called from the main thread.

    /** With every change of song or state, and when it is somewhere else than thought. */
    static void show(Context context, JSONObject song) {
        seed = song.optString("seed");
        title = song.optString("title");
        artist = song.optString("artist");
        album = song.optString("album");
        cover = song.optString("cover");
        playing = song.optBoolean("playing");
        likes = song.has("liked");
        liked = song.optBoolean("liked");
        position = song.optDouble("position", 0);
        duration = song.optDouble("duration", 0);
        moving = song.optBoolean("moving");
        told = SystemClock.elapsedRealtime();
        if (on != null) on.update();
        else if (playing)
            try {
                context.startForegroundService(new Intent(context, PlayService.class));
            } catch (IllegalStateException e) {
                // started from behind another app: it plays without a notification
            }
    }

    static void words(JSONObject all) {
        sheet = all.optString("seed");
        lines = new ArrayList<>();
        JSONArray list = all.optJSONArray("lines");
        for (int i = 0; list != null && i < list.length(); i++) {
            JSONObject line = list.optJSONObject(i);
            if (line != null) lines.add(new Line(
                    line.optDouble("at", 0), line.optString("text"), line.optString("sub")));
        }
        if (on != null) on.turn();
    }

    static void look(JSONObject how) {
        look = how;
        if (on == null) return;
        on.words.look(how);
        on.update();
    }

    static void front(boolean here) {
        front = here;
        // the right to stand over other apps may have been given or taken meanwhile
        if (on != null) on.update();
    }

    static boolean mayFloat(Context context) {
        return Settings.canDrawOverlays(context);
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
        words = new Words(this, MainActivity::command);
        words.look(look);
        session = new MediaSession(this, "MARATONE");
        session.setSessionActivity(player());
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

            @Override
            public void onSeekTo(long to) {
                MainActivity.command("seek", to / 1000.0);
                // there at once: the page says so a moment later
                position = to / 1000.0;
                told = SystemClock.elapsedRealtime();
                update();
            }

            @Override
            public void onCustomAction(String word, Bundle more) {
                MainActivity.command(word);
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
    public void onConfigurationChanged(Configuration now) {
        super.onConfigurationChanged(now);
        words.turned();
    }

    @Override
    public void onTaskRemoved(Intent intent) {
        stopSelf();
    }

    @Override
    public void onDestroy() {
        on = null;
        main.removeCallbacksAndMessages(null);
        words.show(false);
        unregisterReceiver(unplugged);
        session.release();
        if (awake.isHeld()) awake.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private static double at() {
        double at = position + (moving ? (SystemClock.elapsedRealtime() - told) / 1000.0 : 0);
        return duration > 0 ? Math.min(at, duration) : at;
    }

    private void update() {
        if (!drawn.equals(cover)) draw(cover);
        // the next song is fetched between two songs, with the screen off as well
        if (playing) awake.acquire(3600_000);
        else if (awake.isHeld()) awake.release();
        main.removeCallbacks(resting);
        if (playing) rested = false;
        else if (!rested) main.postDelayed(resting, REST);
        line = sung();
        post();
        turn();
    }

    /** The line of this moment; none before the first, and none of the song before this. */
    private Line sung() {
        if (!sheet.equals(seed)) return null;
        double at = at() + LEAD;
        Line now = null;
        for (Line next : lines) {
            if (next.at > at) break;
            now = next;
        }
        return now;
    }

    /** Shows the line of this moment, and comes back for the next one. */
    private void turn() {
        main.removeCallbacks(turning);
        boolean noted = look.optBoolean("note");
        boolean over = look.optBoolean("on") && !front && !rested && mayFloat(this);
        Line now = sung();
        if (over) {
            if (now != null) words.line(seed + now.at, now.text, now.sub);
            else words.line(seed, title, artist);
            words.state(title + " — " + artist, playing);
        }
        words.show(over);
        if (now != line) {
            line = now;
            if (noted) post();
        }
        if (!moving || !over && !noted || !sheet.equals(seed)) return;
        double at = at() + LEAD;
        for (Line next : lines)
            if (next.at > at) {
                main.postDelayed(turning, Math.max(8, (long) Math.ceil((next.at - at) * 1000)));
                return;
            }
    }

    /** The notification, and what the system shows of the song in other places. */
    private void post() {
        boolean noted = look.optBoolean("note") && line != null;
        String second = noted ? line.text : artist;
        boolean floats = mayFloat(this);
        boolean open = look.optBoolean("on") && floats;
        // locked words let every touch through, so they are let loose from here
        int wordsIcon = !open ? R.drawable.key_words
                : look.optBoolean("lock") ? R.drawable.key_unlock : R.drawable.key_words_on;
        String wordsName = name(!open ? "words" : look.optBoolean("lock") ? "unlock" : "hide");

        MediaMetadata.Builder about = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, second)
                .putString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST, artist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, album)
                .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art);
        // without a length there is no line of progress
        if (duration > 0)
            about.putLong(MediaMetadata.METADATA_KEY_DURATION, (long) (duration * 1000));
        session.setMetadata(about.build());

        PlaybackState.Builder state = new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_PLAY
                        | PlaybackState.ACTION_PAUSE
                        | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                        | PlaybackState.ACTION_SKIP_TO_NEXT
                        | (duration > 0 ? PlaybackState.ACTION_SEEK_TO : 0))
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        (long) (at() * 1000), moving ? 1 : 0);
        // from Android 13 on the keys come from here, and before that from the notification
        if (likes) state.addCustomAction("like", name(liked ? "unlike" : "like"),
                liked ? R.drawable.key_liked : R.drawable.key_like);
        if (floats) state.addCustomAction("words", wordsName, wordsIcon);
        session.setPlaybackState(state.build());

        Notification.Builder note = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.note)
                .setLargeIcon(art)
                .setContentTitle(title)
                .setContentText(second)
                .setSubText(!noted ? album : album.isEmpty() ? artist : artist + " · " + album)
                .setColor(getColor(R.color.acid))
                .setContentIntent(player())
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setShowWhen(false)
                .setOnlyAlertOnce(true)
                .setOngoing(playing);
        if (likes) note.addAction(key("like", name(liked ? "unlike" : "like"),
                liked ? R.drawable.key_liked : R.drawable.key_like));
        note.addAction(key("prev", name("prev"), R.drawable.key_prev))
                .addAction(key("toggle", name(playing ? "pause" : "play"),
                        playing ? R.drawable.key_pause : R.drawable.key_play))
                .addAction(key("next", name("next"), R.drawable.key_next));
        if (floats) note.addAction(key("words", wordsName, wordsIcon));
        int first = likes ? 1 : 0;
        note.setStyle(new Notification.MediaStyle()
                .setMediaSession(session.getSessionToken())
                .setShowActionsInCompactView(first, first + 1, first + 2));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            startForeground(1, note.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(1, note.build());
    }

    /** What a key is called, in the language of the player. */
    private static String name(String word) {
        JSONObject names = look.optJSONObject("names");
        return names == null ? word : names.optString(word, word);
    }

    private PendingIntent player() {
        return PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification.Action key(String word, String name, int icon) {
        Intent intent = new Intent(this, PlayService.class).setAction(word);
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), name,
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
            main.post(() -> {
                if (on != this || !drawn.equals(url)) return;
                art = small;
                update();
            });
        }).start();
    }
}
