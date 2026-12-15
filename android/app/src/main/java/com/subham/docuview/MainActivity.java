package com.subham.docuview;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * DocuView for Android.
 *
 * The whole app UI is the same HTML/JS as the desktop app (src/renderer), shown in a WebView and served from the
 * APK's assets over a private https origin. This class is only the thin native layer: file picker, "Open with",
 * back button, theme colours, copy, links and the update check. Everything the page may ask for goes through
 * {@link Bridge}, which validates each call.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String ORIGIN = "https://" + HOST;
    private static final int REQ_PICK = 4101;
    private static final String PREFS = "docuview";
    private static final String UPI_ID = "subhamkumarprusty582-1@okicici";
    private static final String RELEASE_API = "https://api.github.com/repos/Tombytee/DocuView/releases/latest";

    private WebView web;
    private boolean pageReady = false;
    private String pendingOpen = null;      // JSON of a file opened before the page finished loading
    private String initialFile = null;      // file the app was launched with, read once by the page
    private boolean initialConsumed = false;
    private final Set<String> allowed = new HashSet<>(); // content URIs the user handed us in this session
    private boolean dark = false;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
        dark = sp.getBoolean("dark", (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES);
        applyBars(dark);

        web = new WebView(this);
        web.setBackgroundColor(dark ? Color.parseColor("#202124") : Color.parseColor("#f8f9fc"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (HOST.equals(u.getHost()) && "/__file/".equals(u.getPath())) return serveFile(u.getQueryParameter("u"));
                return loader.shouldInterceptRequest(u);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                String sch = u.getScheme() == null ? "" : u.getScheme();
                if (HOST.equals(u.getHost())) return false;                       // our own pages
                if (sch.equals("blob") || sch.equals("data") || sch.equals("about")) return false;
                bridgeOpenExternal(u.toString());                                   // everything else leaves the app
                return true;
            }

            @Override
            public void onPageFinished(WebView v, String url) { /* page signals readiness itself via Bridge.ready() */ }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "DocuViewAndroid");

        handleIntent(getIntent());
        // restoring after Android killed the app in the background; if there is nothing to restore, start normally
        if (b == null || web.restoreState(b) == null) web.loadUrl(ORIGIN + "/index.html");
    }

    @Override
    protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); if (web != null) web.saveState(out); }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        handleIntent(i);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.removeJavascriptInterface("DocuViewAndroid");
            if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("(function(){return !!(window.__dvBack&&window.__dvBack())})()", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) {
                if (!"true".equals(v)) MainActivity.super.onBackPressed();   // nothing left to close: leave the app
            }
        });
    }

    // ------------------------------------------------------------------ opening files

    private void handleIntent(Intent i) {
        if (i == null) return;
        String act = i.getAction();
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(act)) uri = i.getData();
        else if (Intent.ACTION_SEND.equals(act)) {
            Object o = i.getParcelableExtra(Intent.EXTRA_STREAM);
            if (o instanceof Uri) uri = (Uri) o;
        }
        if (uri == null || !"content".equals(uri.getScheme())) return;
        String json = describe(uri, i.getType());
        if (json == null) return;
        allowed.add(uri.toString());
        if (pageReady && web != null) deliver("__dvOpen", json);
        else if (initialConsumed) pendingOpen = json;   // page already started but is not ready yet
        else initialFile = json;                        // cold start: the page asks for it once
        i.setAction(null); i.setData(null);   // do not re-open the file after a rotation or resume
    }

    /** Name, size and type of a content:// file, as JSON for the page. Never exposes anything but these. */
    private String describe(Uri uri, String mime) {
        String name = null; long size = -1;
        Cursor c = null;
        try {
            c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}, null, null, null);
            if (c != null && c.moveToFirst()) {
                int ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME), si = c.getColumnIndex(OpenableColumns.SIZE);
                if (ni >= 0 && !c.isNull(ni)) name = c.getString(ni);
                if (si >= 0 && !c.isNull(si)) size = c.getLong(si);
            }
        } catch (Exception ignored) {
        } finally { if (c != null) c.close(); }
        if (mime == null) { try { mime = getContentResolver().getType(uri); } catch (Exception ignored) { } }
        if (name == null || name.isEmpty()) name = "document";
        if (name.indexOf('.') < 0 && mime != null) {
            String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime);
            if (ext != null) name = name + "." + ext;
        }
        try {
            JSONObject o = new JSONObject();
            o.put("uri", uri.toString());
            o.put("name", name);
            o.put("size", size);
            o.put("mime", mime == null ? "" : mime);
            return o.toString();
        } catch (JSONException e) { return null; }
    }

    private boolean mayRead(String uri) {
        if (uri == null) return false;
        if (allowed.contains(uri)) return true;
        try {
            for (UriPermission p : getContentResolver().getPersistedUriPermissions())
                if (p.isReadPermission() && p.getUri().toString().equals(uri)) return true;   // files from earlier sessions (Recent list)
        } catch (Exception ignored) { }
        return false;
    }

    /** Streams a file the user picked to the page's fetch(). Anything the user did not hand us is refused. */
    private WebResourceResponse serveFile(String uri) {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        if (!mayRead(uri)) return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new java.io.ByteArrayInputStream(new byte[0]));
        try {
            InputStream in = getContentResolver().openInputStream(Uri.parse(uri));
            if (in == null) throw new IOException("null stream");
            return new WebResourceResponse("application/octet-stream", null, 200, "OK", h, in);
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new java.io.ByteArrayInputStream(new byte[0]));
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req != REQ_PICK) return;
        String json = null;
        if (res == RESULT_OK && data != null && data.getData() != null) {
            Uri uri = data.getData();
            makeRoomForPermission();
            try { getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { }
            allowed.add(uri.toString());
            json = describe(uri, data.getType());
        }
        deliver("__dvPicked", json);
    }

    /** Android keeps only 128 (older versions) or 512 persisted file permissions. Free the oldest so "Recent" never stops working. */
    private void makeRoomForPermission() {
        try {
            List<UriPermission> all = new ArrayList<>(getContentResolver().getPersistedUriPermissions());
            if (all.size() < 100) return;
            Collections.sort(all, new Comparator<UriPermission>() {
                @Override public int compare(UriPermission a, UriPermission b) { return Long.compare(a.getPersistedTime(), b.getPersistedTime()); }
            });
            for (int i = 0; i < all.size() - 90; i++)
                getContentResolver().releasePersistableUriPermission(all.get(i).getUri(), Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) { }
    }

    private void deliver(String fn, String json) {
        if (web == null) return;
        String arg = json == null ? "null" : JSONObject.quote(json);
        web.evaluateJavascript("window." + fn + "&&window." + fn + "(" + arg + ")", null);
    }

    // ------------------------------------------------------------------ small helpers

    private void applyBars(boolean isDark) {
        int bg = isDark ? Color.parseColor("#202124") : Color.parseColor("#f8f9fc");
        Window w = getWindow();
        w.setStatusBarColor(bg);
        w.setNavigationBarColor(bg);
        View d = w.getDecorView();
        int f = d.getSystemUiVisibility();
        if (Build.VERSION.SDK_INT >= 23) f = isDark ? (f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR) : (f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        if (Build.VERSION.SDK_INT >= 26) f = isDark ? (f & ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR) : (f | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        d.setSystemUiVisibility(f);
        if (web != null) web.setBackgroundColor(bg);
    }

    private boolean isLowEnd() {
        try {
            ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null && am.isLowRamDevice()) return true;
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            if (am != null) { am.getMemoryInfo(mi); return mi.totalMem > 0 && mi.totalMem <= 3L * 1024 * 1024 * 1024; }
        } catch (Exception ignored) { }
        return false;
    }

    private boolean startView(Uri uri) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, uri);
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(i);
            return true;
        } catch (ActivityNotFoundException e) { return false; }
        catch (Exception e) { return false; }
    }

    /** Only http(s), mailto and the developer's own UPI link may leave the app. */
    private boolean bridgeOpenExternal(String url) {
        if (url == null || url.length() > 8000) return false;
        Uri u = Uri.parse(url);
        String s = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        boolean ok = s.equals("https") || s.equals("http") || s.equals("mailto")
                || (s.equals("upi") && UPI_ID.equalsIgnoreCase(u.getQueryParameter("pa")) && "pay".equals(u.getHost()));
        return ok && startView(u);
    }

    // ------------------------------------------------------------------ the bridge the page talks to

    private class Bridge {
        @JavascriptInterface
        public String info() {
            String v = "0";
            try { v = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception ignored) { }
            try {
                JSONObject o = new JSONObject();
                o.put("version", v);
                o.put("os", "Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")");
                o.put("abi", Build.SUPPORTED_ABIS != null && Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "");
                o.put("lowEnd", isLowEnd());
                return o.toString();
            } catch (JSONException e) { return "{}"; }
        }

        @JavascriptInterface
        public void pick() {
            runOnUiThread(new Runnable() { @Override public void run() {
                try {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    startActivityForResult(i, REQ_PICK);
                } catch (Exception e) { deliver("__dvPicked", null); }
            }});
        }

        @JavascriptInterface
        public String meta(String uri) {
            if (!mayRead(uri)) return "";
            String r = describe(Uri.parse(uri), null);
            return r == null ? "" : r;
        }

        @JavascriptInterface
        public String initial() { initialConsumed = true; String r = initialFile; initialFile = null; return r == null ? "" : r; }

        @JavascriptInterface
        public void ready() {
            runOnUiThread(new Runnable() { @Override public void run() {
                pageReady = true;
                if (pendingOpen != null) { String j = pendingOpen; pendingOpen = null; deliver("__dvOpen", j); }
            }});
        }

        @JavascriptInterface
        public boolean openExternal(String url) { return bridgeOpenExternal(url); }

        /** Short vibration for nav taps, double-tap zoom and reaching the zoom limit. Respects the system touch-feedback setting. */
        @JavascriptInterface
        public void haptic(final String kind) {
            runOnUiThread(new Runnable() { @Override public void run() {
                if (web == null) return;
                int c = "tick".equals(kind) ? HapticFeedbackConstants.CLOCK_TICK
                        : Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.VIRTUAL_KEY;
                web.performHapticFeedback(c);
            }});
        }

        @JavascriptInterface
        public boolean copy(String text) {
            if (text == null || text.length() > 30000) return false;
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm == null) return false;
                cm.setPrimaryClip(ClipData.newPlainText("DocuView", text));
                return true;
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public void theme(final String mode) {
            final boolean d = "dark".equals(mode);
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("dark", d).apply();
            runOnUiThread(new Runnable() { @Override public void run() { dark = d; applyBars(d); } });
        }

        @JavascriptInterface
        public void fullscreen(final boolean on) {
            runOnUiThread(new Runnable() { @Override public void run() {
                View d = getWindow().getDecorView();
                int f = d.getSystemUiVisibility();
                int bits = View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE;
                d.setSystemUiVisibility(on ? (f | bits) : (f & ~bits));
            }});
        }

        /** Looks for a newer APK on GitHub. The page never talks to GitHub itself (its security policy forbids it). */
        @JavascriptInterface
        public void checkUpdate() {
            new Thread(new Runnable() { @Override public void run() {
                String out;
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL(RELEASE_API).openConnection();
                    c.setConnectTimeout(8000); c.setReadTimeout(10000);
                    c.setRequestProperty("Accept", "application/vnd.github+json");
                    c.setRequestProperty("User-Agent", "DocuView-Android");
                    if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
                    StringBuilder sb = new StringBuilder();
                    BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8));
                    String line; while ((line = r.readLine()) != null && sb.length() < 2000000) sb.append(line);
                    r.close();
                    JSONObject rel = new JSONObject(sb.toString());
                    String tag = rel.optString("tag_name", "");
                    String url = "";
                    JSONArray assets = rel.optJSONArray("assets");
                    if (assets != null) for (int i = 0; i < assets.length(); i++) {
                        JSONObject a = assets.getJSONObject(i);
                        String n = a.optString("name", "");
                        String dl = a.optString("browser_download_url", "");
                        if (n.toLowerCase(Locale.ROOT).endsWith(".apk") && dl.startsWith("https://github.com/Tombytee/DocuView/")) { url = dl; break; }
                    }
                    JSONObject o = new JSONObject();
                    if (url.isEmpty() || tag.isEmpty()) o.put("error", "no apk");
                    else { o.put("version", tag.replaceFirst("^v", "")); o.put("url", url); }
                    out = o.toString();
                } catch (Exception e) {
                    out = "{\"error\":\"offline\"}";
                }
                final String res = out;
                runOnUiThread(new Runnable() { @Override public void run() { deliver("__dvUpdate", res); } });
            }}).start();
        }
    }
}
