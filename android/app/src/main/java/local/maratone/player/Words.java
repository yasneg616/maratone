package local.maratone.player;

import android.animation.ValueAnimator;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.StateListDrawable;
import android.hardware.input.InputManager;
import android.os.Build;
import android.os.SystemClock;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.function.Consumer;

/**
 * 桌面歌词 on a phone: the line that is sung, over whatever app is in front. It is the bar
 * that src/desk.css draws on a computer, with the same entrance: crop marks, a bar that
 * runs out from the left while it brightens, then the type inks in. Drawn here and not
 * by a page, because the system lets a page that is out of sight fall asleep.
 *
 * The window is as large as the bar, so that everything beside it can still be touched.
 * A touch brings out the keys, a pull moves it, and once locked it lets every touch
 * through; then only the notification or the settings can let it loose.
 */
class Words {
    /** How long the old line takes to go, in ms (LEAVE in desk.tsx). */
    private static final int LEAVE = 90;
    /** The entrance is over after this many ms. */
    private static final int COME = 260;
    /** The keys go away by themselves. */
    private static final int STAY = 5000;
    /** As wide as it gets on a tablet or a phone on its side, in dp. */
    private static final int WIDEST = 560;
    private static final int INK = 0xff151517;
    private static final int PALE = 0xffe4e5e8;
    private static final int MARK = 0xff8b8e96;

    private final Context context;
    private final Consumer<String> act;
    private final WindowManager windows;
    private final SharedPreferences saved;
    private final WindowManager.LayoutParams place;
    private final float dp;
    private final Box box;
    private final Bar bar;
    private final LinearLayout keys;
    private final LinearLayout row;
    private final TextView name;
    private final Map<String, View> each = new HashMap<>();
    private final Runnable shut = () -> open(false);
    private JSONObject look = new JSONObject();
    private boolean up;
    private String song = "";
    /** refused once: not asked for again with every line */
    private boolean refused;

    /** `act` is told the word of a key: prev, toggle, next, smaller, larger, lock, close. */
    Words(Context context, Consumer<String> act) {
        this.context = context;
        this.act = act;
        windows = context.getSystemService(WindowManager.class);
        saved = context.getSharedPreferences("words", Context.MODE_PRIVATE);
        dp = context.getResources().getDisplayMetrics().density;
        place = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, 0,
                PixelFormat.TRANSLUCENT);
        place.setTitle("MARATONE words");

        bar = new Bar();
        bar.setOnClickListener(v -> toggle());
        name = new TextView(context);
        name.setTextColor(PALE);
        name.setTextSize(TypedValue.COMPLEX_UNIT_PX, 11 * dp);
        name.setEllipsize(TextUtils.TruncateAt.END);
        name.setGravity(Gravity.CENTER_VERTICAL);
        name.setPadding(px(10), px(6), px(10), px(6));
        name.setBackgroundColor(INK);
        row = new LinearLayout(context);
        for (String word : new String[] {
                "prev", "toggle", "next", "smaller", "larger", "lock", "close"}) {
            View key = key(word);
            LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(0, px(44), 1);
            if (row.getChildCount() > 0) at.leftMargin = px(1);
            row.addView(key, at);
            each.put(word, key);
        }
        keys = new LinearLayout(context);
        keys.setOrientation(LinearLayout.VERTICAL);
        keys.setVisibility(View.GONE);
        DisplayMetrics screen = context.getResources().getDisplayMetrics();
        int wide = Math.min(px(322),
                Math.min(screen.widthPixels, screen.heightPixels) - 2 * bar.edge);
        name.setMinHeight(px(28));
        keys.addView(name, new LinearLayout.LayoutParams(
                wide, LinearLayout.LayoutParams.WRAP_CONTENT));
        LinearLayout.LayoutParams under = new LinearLayout.LayoutParams(wide, px(44));
        under.topMargin = px(1);
        keys.addView(row, under);
        box = new Box();
        box.setOrientation(LinearLayout.VERTICAL);
        box.addView(bar, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        LinearLayout.LayoutParams foot = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        // as far from the edge as the bar itself
        foot.leftMargin = bar.edge;
        foot.rightMargin = bar.edge;
        box.addView(keys, foot);
    }

    private void toggle() {
        open(keys.getVisibility() != View.VISIBLE);
    }

    private int px(float n) {
        return Math.round(n * dp);
    }

    /** One of the keys: pale on ink, the one that plays on acid, and acid under a finger. */
    private View key(String word) {
        boolean play = word.equals("toggle");
        int acid = context.getColor(R.color.acid);
        ColorStateList paint = new ColorStateList(
                new int[][] {{android.R.attr.state_pressed}, {}},
                new int[] {INK, play ? INK : PALE});
        View key;
        if (word.equals("smaller") || word.equals("larger")) {
            TextView text = new TextView(context);
            text.setText(word.equals("smaller") ? "A−" : "A+");
            text.setTextSize(TypedValue.COMPLEX_UNIT_PX, 15 * dp);
            text.setTypeface(Typeface.DEFAULT_BOLD);
            text.setTextColor(paint);
            text.setGravity(Gravity.CENTER);
            key = text;
        } else {
            ImageView image = new ImageView(context);
            image.setImageResource(play ? R.drawable.key_play
                    : word.equals("prev") ? R.drawable.key_prev
                    : word.equals("next") ? R.drawable.key_next
                    : word.equals("lock") ? R.drawable.key_lock : R.drawable.key_close);
            image.setImageTintList(paint);
            image.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
            image.setPadding(px(12), px(12), px(12), px(12));
            key = image;
        }
        StateListDrawable ground = new StateListDrawable();
        ground.addState(new int[] {android.R.attr.state_pressed},
                new ColorDrawable(play ? Color.WHITE : acid));
        ground.addState(new int[0], new ColorDrawable(play ? acid : INK));
        key.setBackground(ground);
        key.setOnClickListener(v -> {
            stay();
            act.accept(word);
        });
        return key;
    }

    private void open(boolean on) {
        box.removeCallbacks(shut);
        keys.setVisibility(on && !locked() ? View.VISIBLE : View.GONE);
        if (!on || locked()) return;
        name.setMaxLines(1);
        name.setText(song);
        row.setVisibility(View.VISIBLE);
        stay();
    }

    private void stay() {
        box.removeCallbacks(shut);
        box.postDelayed(shut, STAY);
    }

    private boolean locked() {
        return look.optBoolean("lock");
    }

    /** The side the words keep to; `place.x` counts from there. */
    private int align() {
        String side = look.optString("align");
        return "center".equals(side) ? Gravity.CENTER_HORIZONTAL
            : "right".equals(side) ? Gravity.RIGHT : Gravity.LEFT;
    }

    /** What is chosen in the settings; see src/phone.ts. */
    void look(JSONObject how) {
        boolean free = !locked();
        look = how;
        refused = false;
        JSONObject names = how.optJSONObject("names");
        if (names != null)
            for (Map.Entry<String, View> key : each.entrySet())
                key.getValue().setContentDescription(names.optString(
                        key.getKey().equals("toggle") ? "play" : key.getKey()));
        if (free && locked() && names != null && keys.getVisibility() == View.VISIBLE) {
            // where the keys were it says for a moment how to come back to them; a toast
            // from behind another app is not always shown
            name.setMaxLines(3);
            name.setText(names.optString("locked"));
            row.setVisibility(View.GONE);
            stay();
        } else if (locked() && row.getVisibility() == View.VISIBLE) open(false);
        box.setGravity(align());
        settle();
        bar.make();
        if (up) windows.updateViewLayout(box, place);
    }

    void state(String song, boolean playing) {
        if (!this.song.equals(song)) {
            this.song = song;
            if (row.getVisibility() == View.VISIBLE) name.setText(song);
        }
        ((ImageView) each.get("toggle"))
                .setImageResource(playing ? R.drawable.key_pause : R.drawable.key_play);
    }

    /** `key` changes with every line that is to make an entrance. */
    void line(String key, String text, String sub) {
        bar.line(key, text, sub);
    }

    void show(boolean on) {
        if (on == up || on && refused) return;
        if (!on) {
            up = false;
            open(false);
            windows.removeViewImmediate(box);
            return;
        }
        settle();
        try {
            windows.addView(box, place);
            up = true;
        } catch (WindowManager.BadTokenException | SecurityException e) {
            // the right to it was taken back
            refused = true;
        }
    }

    /** The phone lies on its side, or stands again. */
    void turned() {
        settle();
        bar.make();
        if (up) windows.updateViewLayout(box, place);
    }

    private String side() {
        return context.getResources().getConfiguration().orientation
                == Configuration.ORIENTATION_LANDSCAPE ? "wide" : "tall";
    }

    /** Where it was left the last time, and what it does with a touch. */
    private void settle() {
        DisplayMetrics screen = context.getResources().getDisplayMetrics();
        place.gravity = Gravity.TOP | align();
        place.x = saved.getInt("x-" + side(), 0);
        // under the title that most apps have at their top
        place.y = saved.getInt("y-" + side(), screen.heightPixels / 6);
        place.flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
                | (locked() ? WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE : 0);
        // since Android 12 a touch only goes through what can be seen through
        place.alpha = locked() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                ? context.getSystemService(InputManager.class)
                        .getMaximumObscuringOpacityForTouch()
                : 1;
    }

    /** The window's content: whatever is under the finger, a pull moves all of it. */
    private final class Box extends LinearLayout {
        private final int slop = ViewConfiguration.get(context).getScaledTouchSlop();
        private float fromX;
        private float fromY;
        private int wasX;
        private int wasY;
        private boolean pulled;

        Box() {
            super(Words.this.context);
        }

        @Override
        public boolean onInterceptTouchEvent(MotionEvent e) {
            return pull(e);
        }

        @Override
        public boolean onTouchEvent(MotionEvent e) {
            pull(e);
            return true;
        }

        private boolean pull(MotionEvent e) {
            float x = e.getRawX() - fromX;
            float y = e.getRawY() - fromY;
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    fromX = e.getRawX();
                    fromY = e.getRawY();
                    wasX = place.x;
                    wasY = place.y;
                    pulled = false;
                    if (keys.getVisibility() == VISIBLE) stay();
                    break;
                case MotionEvent.ACTION_MOVE:
                    move(x, y);
                    break;
                case MotionEvent.ACTION_UP:
                    // The last MOVE can be coalesced or delivered well before the
                    // finger is lifted. Keep the actual endpoint, not that sample.
                    move(x, y);
                    // fall through: save the final position
                case MotionEvent.ACTION_CANCEL:
                    if (pulled) saved.edit()
                            .putInt("x-" + side(), place.x).putInt("y-" + side(), place.y).apply();
                    break;
            }
            return pulled;
        }

        private void move(float x, float y) {
            if (!pulled && Math.hypot(x, y) < slop) return;
            pulled = true;
            DisplayMetrics screen = getResources().getDisplayMetrics();
            int free = Math.max(0, screen.widthPixels - getWidth());
            int least = align() == Gravity.CENTER_HORIZONTAL ? -free / 2 : 0;
            int by = align() == Gravity.RIGHT ? -Math.round(x) : Math.round(x);
            int nextX = Math.max(least, Math.min(least + free, wasX + by));
            int nextY = Math.max(0, Math.min(
                    Math.max(0, screen.heightPixels - bar.getHeight()),
                    wasY + Math.round(y)));
            if (nextX == place.x && nextY == place.y) return;
            place.x = nextX;
            place.y = nextY;
            if (up) windows.updateViewLayout(this, place);
        }
    }

    /** One line: the bar with the words, and between its crop marks nothing else. */
    private final class Bar extends View {
        private final TextPaint top = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        private final TextPaint low = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        private final Paint paint = new Paint();
        /** the crop marks stand this far off the bar, and are this long */
        private final int gap = px(5);
        private final int tick = px(7);
        private final int edge = gap + tick;
        private final Runnable change = this::enter;
        private String key = "";
        private String text = "";
        private String sub = "";
        private String shown = "";
        private StaticLayout above;
        private StaticLayout below;
        private int wide;
        private int high;
        private long born;
        private boolean leaving;

        Bar() {
            super(Words.this.context);
            Typeface type = Typeface.create("sans-serif-condensed", Typeface.BOLD);
            top.setTypeface(type);
            top.setLetterSpacing(0.02f);
            low.setTypeface(type);
            low.setLetterSpacing(0.04f);
            paint.setStrokeWidth(Math.max(1, px(1)));
        }

        private boolean still() {
            return !look.optBoolean("fx", true) || !ValueAnimator.areAnimatorsEnabled();
        }

        void line(String key, String text, String sub) {
            boolean same = key.equals(this.key);
            if (same && text.equals(this.text) && sub.equals(this.sub)) return;
            this.key = key;
            this.text = text;
            this.sub = sub;
            setContentDescription(sub.isEmpty() ? text : text + "\n" + sub);
            // the one before that has not gone yet: this one comes in its place
            if (leaving) return;
            if (same && key.equals(shown)) {
                // only the second line has come, or gone
                make();
            } else if (!up || still() || shown.isEmpty()) enter();
            else {
                leaving = true;
                born = SystemClock.uptimeMillis();
                invalidate();
                postDelayed(change, LEAVE);
            }
        }

        private void enter() {
            leaving = false;
            shown = key;
            born = still() ? 0 : SystemClock.uptimeMillis();
            make();
        }

        /** Sets the type anew: another line, another size, or another width of the screen. */
        void make() {
            if (text.isEmpty()) return;
            float room = Math.min(
                    getResources().getDisplayMetrics().widthPixels, WIDEST * dp) - 2 * edge;
            float most = 20 * dp * (float) look.optDouble("size", 1);
            room -= most;
            above = set("//" + text.toUpperCase(Locale.ROOT), top, most, room);
            // more than on a computer, where it is about half: this screen is small
            float small = Math.max(12 * dp, top.getTextSize() * 0.62f)
                    * (float) look.optDouble("sub", 1);
            below = sub.isEmpty() ? null : set(sub, low, small, room);
            float size = top.getTextSize();
            wide = Math.round(Math.max(above.getWidth(), below == null ? 0 : below.getWidth())
                    + size);
            high = Math.round(above.getHeight() + size * 0.36f
                    + (below == null ? 0 : below.getHeight() + low.getTextSize() * 0.66f));
            requestLayout();
            invalidate();
        }

        /** In one line, a little smaller if that is all it takes; or else in two. */
        private StaticLayout set(String words, TextPaint paint, float most, float room) {
            for (float size = most; size > most * 0.8f; size -= dp / 2) {
                paint.setTextSize(size);
                float wide = Layout.getDesiredWidth(words, paint) + 1;
                if (wide <= room) return lay(words, paint, wide, 1);
            }
            float size = most * 0.9f;
            paint.setTextSize(size);
            while (size > most * 0.65f && lay(words, paint, room, 9).getLineCount() > 2)
                paint.setTextSize(size -= dp / 2);
            StaticLayout in = lay(words, paint, room, 2);
            float widest = 0;
            for (int i = 0; i < in.getLineCount(); i++)
                widest = Math.max(widest, in.getLineWidth(i));
            return lay(words, paint, Math.min(room, widest + 1), 2);
        }

        private StaticLayout lay(String words, TextPaint paint, float width, int lines) {
            return StaticLayout.Builder
                    .obtain(words, 0, words.length(), paint, (int) Math.ceil(width))
                    .setAlignment(align() == Gravity.CENTER_HORIZONTAL
                            ? Layout.Alignment.ALIGN_CENTER : align() == Gravity.RIGHT
                            ? Layout.Alignment.ALIGN_OPPOSITE : Layout.Alignment.ALIGN_NORMAL)
                    .setIncludePad(false)
                    .setBreakStrategy(Layout.BREAK_STRATEGY_BALANCED)
                    .setMaxLines(lines)
                    .setEllipsize(TextUtils.TruncateAt.END)
                    .build();
        }

        @Override
        protected void onMeasure(int width, int height) {
            setMeasuredDimension(wide + 2 * edge, high + 2 * edge);
        }

        /** How far it is, in steps like the ones of the game: 0 to 1. */
        private float step(float part, int steps) {
            return (float) Math.floor(Math.max(0, Math.min(1, part)) * steps) / steps;
        }

        private int mix(int from, int to, float part) {
            return Color.rgb(
                    Math.round(Color.red(from) + (Color.red(to) - Color.red(from)) * part),
                    Math.round(Color.green(from) + (Color.green(to) - Color.green(from)) * part),
                    Math.round(Color.blue(from) + (Color.blue(to) - Color.blue(from)) * part));
        }

        private int colour(String name, int otherwise) {
            String said = look.optString(name);
            return said.matches("#[0-9a-fA-F]{6}") ? Color.parseColor(said) : otherwise;
        }

        @Override
        protected void onDraw(Canvas canvas) {
            if (above == null) return;
            float t = SystemClock.uptimeMillis() - born;
            int paper = colour("bar", context.getColor(R.color.acid));
            int type = colour("ink", INK);
            float off = leaving ? step(t / 80, 3) : 0;
            float run = leaving ? 1 : step(t / 130, 5);
            float marks = leaving ? 1 - step(t / 80, 2) : 0.4f + 0.6f * step(t / 66, 2);
            paint.setColor(MARK);
            paint.setAlpha(Math.round(255 * marks));
            crop(canvas, edge, edge, -1, -1);
            crop(canvas, edge + wide, edge, 1, -1);
            crop(canvas, edge, edge + high, -1, 1);
            crop(canvas, edge + wide, edge + high, 1, 1);

            canvas.save();
            canvas.translate(edge, edge);
            // it settles a little wider from its left edge
            if (!leaving) canvas.scale(0.95f + 0.05f * step((t - 150) / 110, 4), 1);
            canvas.clipRect(wide * off, 0, wide * run, high);
            float lit = Math.min(1, t / 130);
            paint.setColor(leaving ? paper : mix(Color.BLACK, paper,
                    lit < 0.6f ? 0.3f + 0.45f * lit / 0.6f : 0.75f + 0.25f * (lit - 0.6f) / 0.4f));
            canvas.drawRect(0, 0, wide, high, paint);
            if (!leaving) {
                float size = top.getTextSize();
                put(canvas, above, top, type, size * 0.2f, step((t - 70) / 80, 3));
                if (below != null) {
                    float inked = step((t - 130) / 130, 4);
                    float y = size * 0.2f + above.getHeight() + low.getTextSize() * 0.3f;
                    paint.setColor(type);
                    paint.setAlpha(Math.round(102 * inked));
                    canvas.drawLine(size / 2, y, wide - size / 2, y, paint);
                    put(canvas, below, low, type, y + low.getTextSize() * 0.28f, inked);
                }
            }
            canvas.restore();
            if (t < COME) postInvalidateOnAnimation();
        }

        private void put(
                Canvas canvas, StaticLayout words, TextPaint in, int type, float y, float inked) {
            in.setColor(type);
            in.setAlpha(Math.round(255 * inked));
            float free = wide - top.getTextSize() - words.getWidth();
            canvas.save();
            float before = align() == Gravity.CENTER_HORIZONTAL ? free / 2
                    : align() == Gravity.RIGHT ? free : 0;
            canvas.translate(top.getTextSize() / 2 + before, y);
            words.draw(canvas);
            canvas.restore();
        }

        /** A tick outward along the edge of the bar, and one up or down from its corner. */
        private void crop(Canvas canvas, float x, float y, int right, int down) {
            canvas.drawLine(x + right * gap, y, x + right * edge, y, paint);
            canvas.drawLine(x, y + down * gap, x, y + down * edge, paint);
        }
    }
}
