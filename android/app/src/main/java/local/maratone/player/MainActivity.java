package local.maratone.player;

import android.annotation.TargetApi;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebViewRenderProcess;
import android.webkit.WebViewRenderProcessClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Shows the player's page and does for it what a page may not do: requests to the
 * platforms with their cookies and Referer, their sign-in pages, the back key, the
 * whole screen. The other side of this is android/shell/bridge.js.
 */
public class MainActivity extends Activity {
    /** Reserved by Android for pages that an app serves to itself. */
    static final String HOST = "appassets.androidplatform.net";
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d+)-");
    /** a part of a file: from where, and how much */
    private static final Pattern PART = Pattern.compile("/(\\d+)-(\\d+)(/.*)");
    private static final int PICK = 1;
    private static final int FOLDER = 2;
    private static final int FLOAT = 3;
    /** How long a page may go on without an answer once the system has noticed, in ms;
        that takes it 5 s after a touch. */
    private static final int PATIENCE = 5000;
    private static MainActivity live;

    private final Handler main = new Handler(Looper.getMainLooper());
    private Files files;
    private FrameLayout root;
    private WebView page;
    private String agent;
    private LinearLayout visit;
    private WebView site;
    private ValueCallback<Uri[]> picking;
    private boolean whole;
    private boolean stuck;

    /** What a key says, from the notification, the words over other apps or a headset. */
    static void command(String word) {
        if (live != null) live.tell("command('" + word + "')");
    }

    static void command(String word, double value) {
        if (live != null) live.tell("command('" + word + "'," + value + ")");
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        live = this;
        turnable();
        files = new Files(this);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.ink));
        setContentView(root);
        boolean debug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debug);
        start("");
    }

    /** A phone that unfolds is a tablet from then on. */
    @Override
    public void onConfigurationChanged(Configuration now) {
        super.onConfigurationChanged(now);
        turnable();
    }

    /** `gone`: what became of the page before this one, for the page to tell. */
    private void start(String gone) {
        page = new WebView(this);
        page.setBackgroundColor(getColor(R.color.ink));
        page.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = page.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setTextZoom(100);
        agent = settings.getUserAgentString();
        page.addJavascriptInterface(new Bridge(), "Native");
        page.setWebViewClient(new PageClient());
        page.setWebChromeClient(new PageChrome());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            page.setWebViewRenderProcessClient(new Watch());
        root.addView(page, 0, fill());
        page.loadUrl("https://" + HOST + "/index.html"
                + (gone.isEmpty() ? "" : "#" + Uri.encode(gone)));
    }

    private static FrameLayout.LayoutParams fill() {
        return new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }

    @Override
    protected void onStart() {
        super.onStart();
        PlayService.front(true);
    }

    @Override
    protected void onStop() {
        super.onStop();
        PlayService.front(false);
    }

    private void tell(String call) {
        main.post(() -> {
            if (page != null) page.evaluateJavascript("window.shell && shell." + call, null);
        });
    }

    @Override
    protected void onDestroy() {
        // the music lives in the page, so it ends here as well
        stopService(new Intent(this, PlayService.class));
        shut();
        page.destroy();
        page = null;
        if (live == this) live = null;
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (site != null) {
            if (site.canGoBack()) site.goBack();
            else shut();
            return;
        }
        page.evaluateJavascript("!!window.shell && shell.back()", done -> {
            // keeps playing behind the home screen
            if (!"true".equals(done)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        // some systems know of their own answer only after a moment
        if (request == FLOAT) main.postDelayed(
                () -> tell("floating(" + PlayService.mayFloat(this) + ")"), 400);
        if (request == FOLDER) {
            Uri tree = result == RESULT_OK && data != null ? data.getData() : null;
            String folder = tree == null ? null : files.take(tree);
            if (tree != null && folder == null)
                Toast.makeText(this, R.string.unreadable, Toast.LENGTH_LONG).show();
            tell("folder(" + JSONObject.quote(folder) + ")");
        }
        if (request != PICK || picking == null) return;
        Uri[] files = null;
        if (result == RESULT_OK && data != null) {
            ClipData many = data.getClipData();
            if (many != null) {
                files = new Uri[many.getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = many.getItemAt(i).getUri();
            } else if (data.getData() != null) files = new Uri[] {data.getData()};
        }
        picking.onReceiveValue(files);
        picking = null;
    }

    private void choose() {
        try {
            startActivityForResult(Files.ask(), FOLDER);
        } catch (ActivityNotFoundException e) {
            tell("folder('')");
        }
    }

    /** Leads to where the system lets an app stand over others. Since Android 11 that is
        the list of all apps, so it is said which one to look for. */
    private void askFloat(String words) {
        Uri me = Uri.parse("package:" + getPackageName());
        for (Intent way : new Intent[] {
                new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, me),
                new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION),
                new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me)})
            try {
                startActivityForResult(way, FLOAT);
                Toast.makeText(this, words, Toast.LENGTH_LONG).show();
                return;
            } catch (ActivityNotFoundException | SecurityException e) {
                // the next one then
            }
        tell("floating(false)");
    }

    /** Status and navigation bar away, and the phone may be turned on its side. */
    private void immersive(boolean on) {
        whole = on;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams window = getWindow().getAttributes();
            window.layoutInDisplayCutoutMode = on
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
            getWindow().setAttributes(window);
        }
        root.setSystemUiVisibility(on
                ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                : View.SYSTEM_UI_FLAG_VISIBLE);
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        turnable();
    }

    /**
     * Which ways up the page may be: a tablet's always all of them, and with it the system
     * turns left and right of its loudspeakers. A phone stays upright, but for the wall.
     */
    private void turnable() {
        boolean large = getResources().getConfiguration().smallestScreenWidthDp >= 600;
        setRequestedOrientation(whole || large
                ? ActivityInfo.SCREEN_ORIENTATION_FULL_USER
                : ActivityInfo.SCREEN_ORIENTATION_USER_PORTRAIT);
    }

    /**
     * A platform's own sign-in page over the player, which may lead to these hosts and
     * nowhere else. It never sees the bridge.
     */
    private void visit(String url, String[] hosts) {
        shut();
        int unit = Math.round(getResources().getDisplayMetrics().density * 48);
        TextView close = new TextView(this);
        close.setText("\u2715");
        close.setContentDescription("Close");
        close.setTextSize(18);
        close.setTextColor(getColor(R.color.acid));
        close.setGravity(Gravity.CENTER);
        close.setOnClickListener(v -> shut());
        TextView where = new TextView(this);
        where.setTextColor(Color.WHITE);
        where.setGravity(Gravity.CENTER_VERTICAL);
        where.setSingleLine();
        where.setText(Uri.parse(url).getHost());
        LinearLayout bar = new LinearLayout(this);
        bar.setBackgroundColor(getColor(R.color.ink));
        bar.addView(close, new LinearLayout.LayoutParams(unit, unit));
        bar.addView(where, new LinearLayout.LayoutParams(0, unit, 1));

        site = new WebView(this);
        WebSettings settings = site.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(site, true);
        // without one, what the page says in a box of its own never shows
        site.setWebChromeClient(new WebChromeClient());
        site.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri to = request.getUrl();
                String scheme = String.valueOf(to.getScheme());
                boolean web = scheme.equals("https") || scheme.equals("http");
                boolean known = false;
                for (String host : hosts) known |= within(to.getHost(), host);
                if (!request.isForMainFrame() && web) return !scheme.equals("https");
                if (web && known) {
                    if (scheme.equals("https")) return false;
                    // NetEase names its own page by http on the way back from Weibo
                    view.loadUrl(to.buildUpon().scheme("https").build().toString());
                } else if (web) refuse(to.getHost());
                // another app; a page may try for one by itself, and then nobody asked
                else if (request.hasGesture() || scheme.equals("wtloginmqq")) refuse(scheme + "://");
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String to, Bitmap icon) {
                where.setText(Uri.parse(to).getHost());
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                shut();
                return true;
            }
        });
        visit = new LinearLayout(this);
        visit.setOrientation(LinearLayout.VERTICAL);
        visit.addView(bar);
        visit.addView(site, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        root.addView(visit, fill());
        site.loadUrl(url);
    }

    /** A button that leads nowhere has to say so. */
    private void refuse(String what) {
        Toast.makeText(this, getString(R.string.elsewhere, what), Toast.LENGTH_LONG).show();
    }

    private void shut() {
        if (site == null) return;
        root.removeView(visit);
        site.destroy();
        site = null;
        visit = null;
        CookieManager.getInstance().flush();
        tell("closed()");
    }

    private static boolean within(String host, String domain) {
        return host != null && (host.equals(domain) || host.endsWith("." + domain));
    }

    /** What the page can ask for. Runs on a thread of the web view's. */
    private class Bridge {
        @JavascriptInterface
        public String cookies(String url) {
            String all = CookieManager.getInstance().getCookie(url);
            return all == null ? "" : all;
        }

        @JavascriptInterface
        public void flush() {
            CookieManager.getInstance().flush();
        }

        /** Signs out of one platform: there is no way to clear a single domain. */
        @JavascriptInterface
        public void forget(String domain) {
            CookieManager jar = CookieManager.getInstance();
            for (String sub : new String[] {"", "music.", "y.", "y.music.", "u.y.", "c.y.", "i.y.",
                    "www.", "m.", "login-user."}) {
                String host = sub + domain;
                String url = "https://" + host + "/";
                String all = jar.getCookie(url);
                if (all == null) continue;
                for (String pair : all.split("; ")) {
                    String gone = pair.split("=", 2)[0] + "=; Max-Age=0; Path=/";
                    jar.setCookie(url, gone);
                    for (String of = host; within(of, domain); of = of.substring(of.indexOf('.') + 1))
                        jar.setCookie(url, gone + "; Domain=." + of);
                }
            }
            WebStorage.getInstance().deleteOrigin("https://music." + domain);
            WebStorage.getInstance().deleteOrigin("https://y." + domain);
            WebStorage.getInstance().deleteOrigin("https://www." + domain);
            jar.flush();
        }

        @JavascriptInterface
        public void open(String url, String hosts) {
            main.post(() -> visit(url, hosts.split(" ")));
        }

        @JavascriptInterface
        public void shut() {
            main.post(MainActivity.this::shut);
        }

        @JavascriptInterface
        public void immersive(boolean on) {
            main.post(() -> MainActivity.this.immersive(on));
        }

        /** Opens GitHub's form for a problem in the browser; false when there is none. */
        @JavascriptInterface
        public boolean report(String url) {
            return browse(url, "https://github.com/yasneg616/maratone/issues/new?");
        }

        /** A new version, or what is written about it, in the browser. */
        @JavascriptInterface
        public boolean release(String url) {
            return browse(url, "https://github.com/yasneg616/maratone/releases/");
        }

        private boolean browse(String url, String only) {
            if (!url.startsWith(only)) return false;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                return true;
            } catch (ActivityNotFoundException none) {
                return false;
            }
        }

        /** Mobile data, or a Wi-Fi that somebody's phone gives out. */
        @JavascriptInterface
        public boolean metered() {
            return getSystemService(ConnectivityManager.class).isActiveNetworkMetered();
        }

        /** Asks for a folder with music; shell.folder is told which. */
        @JavascriptInterface
        public void pick() {
            main.post(MainActivity.this::choose);
        }

        @JavascriptInterface
        public void keep(String folders) throws JSONException {
            files.keep(folders);
        }

        // The page's own files. What goes wrong here is an error over there.
        @JavascriptInterface
        public void write(String path, String data, boolean coded) throws IOException {
            files.write(path, data, coded);
        }

        @JavascriptInterface
        public boolean has(String path) throws IOException {
            return files.has(path);
        }

        @JavascriptInterface
        public void rename(String from, String to) throws IOException {
            files.rename(from, to);
        }

        @JavascriptInterface
        public void remove(String path) throws IOException {
            files.remove(path);
        }

        @JavascriptInterface
        public void now(String json) throws JSONException {
            JSONObject song = new JSONObject(json);
            main.post(() -> PlayService.show(MainActivity.this, song));
        }

        /** The lines of the song with their times, for as long as somebody wants them. */
        @JavascriptInterface
        public void words(String json) throws JSONException {
            JSONObject all = new JSONObject(json);
            main.post(() -> PlayService.words(all));
        }

        /** How the notification and the words over other apps are to be. */
        @JavascriptInterface
        public void look(String json) throws JSONException {
            JSONObject how = new JSONObject(json);
            main.post(() -> PlayService.look(how));
        }

        @JavascriptInterface
        public boolean mayFloat() {
            return PlayService.mayFloat(MainActivity.this);
        }

        /** shell.floating is told what came of it. */
        @JavascriptInterface
        public void askFloat(String words) {
            main.post(() -> MainActivity.this.askFloat(words));
        }

        @JavascriptInterface
        public void say(String words) {
            main.post(() -> Toast.makeText(MainActivity.this, words, Toast.LENGTH_LONG).show());
        }
    }

    private class PageChrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(
                WebView view, ValueCallback<Uri[]> done, FileChooserParams params) {
            if (picking != null) picking.onReceiveValue(null);
            picking = done;
            Intent intent = new Intent(Intent.ACTION_GET_CONTENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("audio/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE,
                            params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                startActivityForResult(intent, PICK);
                return true;
            } catch (ActivityNotFoundException e) {
                picking = null;
                return false;
            }
        }
    }

    private class PageClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            // the player is one page, and nothing else may stand next to the bridge
            return !HOST.equals(request.getUrl().getHost());
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!HOST.equals(url.getHost())) return null;
            String path = url.getPath() == null ? "/" : url.getPath();
            if (path.startsWith("/net/")) return net(request.getRequestHeaders());
            try {
                if (path.startsWith("/list/")) return whole("application/json",
                        new ByteArrayInputStream(
                                files.list(path.substring(5)).getBytes(StandardCharsets.UTF_8)));
                Matcher part = PART.matcher(path);
                if (path.startsWith("/part/") && part.find(5)) return whole(type(path),
                        files.open(part.group(3), Long.parseLong(part.group(1)),
                                Long.parseLong(part.group(2))));
                return sent(path, path.startsWith("/file/")
                                ? files.open(path.substring(5))
                                : getAssets().open(path.substring(1)),
                        ask(request.getRequestHeaders(), "Range"));
            } catch (IOException | RuntimeException e) {
                // not there, or the card was taken out, or the right to read it is gone
                return failed(null);
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // taken back by the system for its memory, mostly while nobody looks: no word of it
            String gone = stuck ? "stuck" : detail.didCrash() ? "crashed" : whole ? "ended" : "";
            if (whole) gone += " in immersive mode";
            stuck = false;
            root.removeView(view);
            view.destroy();
            // the new page starts in the ordinary view
            immersive(false);
            start(gone);
            return true;
        }
    }

    /**
     * A page that has stopped answers neither a touch nor the back key, which asks it as
     * well. It is ended then, and comes back with the song and the queue it had.
     */
    @TargetApi(Build.VERSION_CODES.Q)
    private class Watch extends WebViewRenderProcessClient {
        private Runnable end;

        @Override
        public void onRenderProcessUnresponsive(WebView view, WebViewRenderProcess process) {
            // said again and again for as long as it lasts
            if (end != null || process == null) return;
            end = () -> {
                if (view != page) return;
                // said first: some systems tell of the end before this comes back
                stuck = true;
                if (!process.terminate()) stuck = false;
            };
            main.postDelayed(end, PATIENCE);
        }

        @Override
        public void onRenderProcessResponsive(WebView view, WebViewRenderProcess process) {
            if (end != null) main.removeCallbacks(end);
            end = null;
        }
    }

    private static WebResourceResponse whole(String type, InputStream file) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        return new WebResourceResponse(type, null, 200, "OK", headers, file);
    }

    private static WebResourceResponse sent(String path, InputStream file, String range)
            throws IOException {
        Map<String, String> headers = new HashMap<>();
        headers.put("Accept-Ranges", "bytes");
        Matcher part = RANGE.matcher(range);
        if (!part.find())
            return new WebResourceResponse(type(path), null, 200, "OK", headers, file);
        // The web view goes to the start of the part by itself: it gets the
        // whole file, and only has to hear that parts are to be had.
        int size = file.available();
        headers.put("Content-Range", "bytes " + part.group(1) + "-" + (size - 1) + "/" + size);
        return new WebResourceResponse(type(path), null, 206, "Partial Content", headers, file);
    }

    private static String type(String path) {
        switch (path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
            case "html": return "text/html";
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "svg": return "image/svg+xml";
            case "jpg":
            case "jpeg": return "image/jpeg";
            case "png": return "image/png";
            case "webp": return "image/webp";
            case "wav": return "audio/wav";
            case "mp3": return "audio/mpeg";
            case "flac": return "audio/flac";
            case "ogg":
            case "oga":
            case "opus": return "audio/ogg";
            case "m4a": return "audio/mp4";
            case "aac": return "audio/aac";
            case "weba": return "audio/webm";
            case "woff2": return "font/woff2";
            case "ttf": return "font/ttf";
            default: return "application/octet-stream";
        }
    }

    private static WebResourceResponse failed(String next) {
        Map<String, String> headers = new HashMap<>();
        headers.put("x-failed", "1");
        // a page is never given a redirect: this one only tells where it leads
        if (next != null) headers.put("x-location", next);
        return new WebResourceResponse("text/plain", "utf-8", 502, "Failed", headers,
                new ByteArrayInputStream(new byte[0]));
    }

    private static String ask(Map<String, String> headers, String name) {
        for (Map.Entry<String, String> header : headers.entrySet())
            if (name.equalsIgnoreCase(header.getKey())) return Uri.decode(header.getValue());
        return "";
    }

    /** Makes the request that shell/electron.js describes in the headers. */
    private WebResourceResponse net(Map<String, String> asked) {
        try {
            URL url = new URL(ask(asked, "x-url"));
            boolean cookies = ask(asked, "x-cookies").equals("1");
            byte[] body = ask(asked, "x-body").getBytes(StandardCharsets.UTF_8);
            JSONObject extra = new JSONObject(ask(asked, "x-headers"));
            for (int hop = 0; hop < 6 && "https".equals(url.getProtocol()); hop++) {
                HttpURLConnection line = (HttpURLConnection) url.openConnection();
                line.setInstanceFollowRedirects(false);
                line.setConnectTimeout(15000);
                line.setReadTimeout(30000);
                line.setRequestMethod(ask(asked, "x-method"));
                line.setRequestProperty("User-Agent", agent);
                for (Iterator<String> names = extra.keys(); names.hasNext(); ) {
                    String name = names.next();
                    line.setRequestProperty(name, extra.getString(name));
                }
                CookieManager jar = CookieManager.getInstance();
                String known = cookies ? jar.getCookie(url.toString()) : null;
                if (known != null) line.setRequestProperty("Cookie", known);
                if (body.length > 0) {
                    line.setDoOutput(true);
                    line.setFixedLengthStreamingMode(body.length);
                    try (OutputStream out = line.getOutputStream()) {
                        out.write(body);
                    }
                }
                int code = line.getResponseCode();
                Map<String, String> headers = new HashMap<>();
                for (Map.Entry<String, List<String>> header : line.getHeaderFields().entrySet()) {
                    String name = header.getKey();
                    if (name == null) continue;
                    if (name.equalsIgnoreCase("Set-Cookie")) {
                        if (cookies)
                            for (String cookie : header.getValue())
                                jar.setCookie(url.toString(), cookie);
                    } else if (name.equalsIgnoreCase("Content-Length"))
                        headers.put(name, header.getValue().get(0));
                }
                if (code >= 300 && code < 400) {
                    String next = line.getHeaderField("Location");
                    line.disconnect();
                    if (next == null) break;
                    url = new URL(url, next);
                    if (!ask(asked, "x-follow").equals("1")) return failed(url.toString());
                    continue;
                }
                InputStream in = code < 400 ? line.getInputStream() : line.getErrorStream();
                if (in == null) in = new ByteArrayInputStream(new byte[0]);
                return new WebResourceResponse("application/octet-stream", null, code,
                        code < 400 ? "OK" : "Error", headers, new FilterInputStream(in) {
                            @Override
                            public int available() {
                                // what has arrived so far would be taken for the length
                                return 0;
                            }
                        });
            }
        } catch (IOException | JSONException | IllegalArgumentException e) {
            // no network, or the platform is out of reach
        }
        return failed(null);
    }
}
