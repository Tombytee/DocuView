package com.subham.docuview;

import android.app.Activity;
import android.app.ActivityManager;
import android.annotation.TargetApi;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.content.pm.PackageInfo;
import android.content.res.AssetFileDescriptor;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FilterInputStream;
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
    private static final String UPDATE_BASE = "https://github.com/Tombytee/DocuView/releases/download/";
    private static final String APK_MIME = "application/vnd.android.package-archive";

    private WebView web;
    private boolean pageReady = false;
    private String pendingOpen = null;      // JSON of a file opened before the page finished loading
    private String initialFile = null;      // file the app was launched with, read once by the page
    private boolean initialConsumed = false;
    private final Set<String> allowed = Collections.synchronizedSet(new HashSet<String>()); // content URIs the user handed us in this session
    private boolean dark = false;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private long dlId = -1;                 // DownloadManager id of the update being downloaded
    private String dlVersion = "";
    private boolean polling = false;
    private boolean recovered = false;     // the WebView process died (usually: out of memory) and was rebuilt
    private boolean multiTouch = false;    // a two-finger gesture is in progress: it is swallowed so nothing can zoom
    private String pendingInstall = null;   // version to install as soon as the user allows "install unknown apps"

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
        dark = sp.getBoolean("dark", (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES);
        applyBars(dark);
        dlId = sp.getLong("dlId", -1);
        dlVersion = sp.getString("dlVer", "");
        cleanOldUpdates();

        buildWebView(b);
    }

    /** Creates the WebView and loads the page. Also used to start over after the WebView process died. */
    private void buildWebView(Bundle b) {
        web = new WebView(this);
        web.setBackgroundColor(dark ? Color.parseColor("#202124") : Color.parseColor("#f8f9fc"));
        setContentView(web);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        // Two fingers never zoom or move the app: the gesture is cancelled for the page and swallowed until all fingers are up.
        // (Only single-finger scrolling and taps reach the page, so it behaves like a native app, not a web page.)
        multiTouch = false;
        web.setOnTouchListener(new View.OnTouchListener() {
            @Override
            public boolean onTouch(View v, MotionEvent ev) {
                int a = ev.getActionMasked();
                if (a == MotionEvent.ACTION_DOWN) multiTouch = false;
                if (!multiTouch && ev.getPointerCount() > 1) {
                    multiTouch = true;
                    MotionEvent cancel = MotionEvent.obtain(ev);
                    cancel.setAction(MotionEvent.ACTION_CANCEL);
                    v.onTouchEvent(cancel);
                    cancel.recycle();
                }
                if (multiTouch) {
                    if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) multiTouch = false;
                    return true;
                }
                return false;
            }
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setLoadWithOverviewMode(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setGeolocationEnabled(false);
        // Viewing is fully offline: no Safe Browsing look-ups, and the page can reach nothing but the app's own files.
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(false);

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (HOST.equals(u.getHost()) && "/__file/".equals(u.getPath())) return serveFile(u.getQueryParameter("u"), headerOf(r, "Range"));
                String sch = u.getScheme() == null ? "" : u.getScheme();
                if (!HOST.equals(u.getHost()) && (sch.equals("http") || sch.equals("https") || sch.equals("ftp") || sch.equals("ws") || sch.equals("wss"))) {
                    // Documents are shown completely offline. Nothing inside a page (images, fonts, scripts of a document) may use the network.
                    Map<String, String> h = new HashMap<>();
                    h.put("Cache-Control", "no-store");
                    return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", h, new java.io.ByteArrayInputStream(new byte[0]));
                }
                return loader.shouldInterceptRequest(u);
            }

            /** The page process died (most often: not enough memory for a huge document). Rebuild instead of crashing the app. */
            @Override
            @TargetApi(26)
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                if (v != web) return true;          // an old, already replaced view
                recoverFromRendererLoss();
                return true;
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
        // While the app is on screen the page process is kept alive; in the background it is the first thing Android may stop.
        if (Build.VERSION.SDK_INT >= 26) web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true);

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
        ui.removeCallbacksAndMessages(null);
        polling = false;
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
        // Keep read access for next time when the sender allows it, so the file stays in Recent after a restart.
        if ((i.getFlags() & Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION) != 0) {
            try { makeRoomForPermission(); getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { }
        }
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

    private static String headerOf(WebResourceRequest r, String name) {
        try {
            Map<String, String> h = r.getRequestHeaders();
            if (h == null) return null;
            for (Map.Entry<String, String> e : h.entrySet()) if (name.equalsIgnoreCase(e.getKey())) return e.getValue();
        } catch (Exception ignored) { }
        return null;
    }

    private static WebResourceResponse empty(int code, String reason) {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        return new WebResourceResponse("text/plain", "utf-8", code, reason, h, new java.io.ByteArrayInputStream(new byte[0]));
    }

    /** "bytes=START-END", "bytes=START-" or "bytes=-N" -> {start, end} inside a file of {@code total} bytes; null = serve everything. */
    static long[] parseRange(String range, long total) {
        try {
            if (range == null || total <= 0 || !range.startsWith("bytes=") || range.indexOf(',') >= 0) return null;
            String spec = range.substring(6).trim();
            int dash = spec.indexOf('-');
            if (dash < 0) return null;
            String a = spec.substring(0, dash).trim(), b = spec.substring(dash + 1).trim();
            long start, end;
            if (a.isEmpty()) {                       // last N bytes
                long n = Long.parseLong(b);
                if (n <= 0) return null;
                start = Math.max(0, total - n); end = total - 1;
            } else {
                start = Long.parseLong(a);
                end = b.isEmpty() ? total - 1 : Math.min(Long.parseLong(b), total - 1);
            }
            if (start < 0 || start >= total || end < start) return null;
            return new long[]{start, end};
        } catch (NumberFormatException e) { return null; }
    }

    /** Reads at most {@code limit} bytes of the wrapped stream, then reports the end. */
    private static final class LimitedInputStream extends FilterInputStream {
        private long left;
        LimitedInputStream(InputStream in, long limit) { super(in); left = limit; }
        @Override public int read() throws IOException {
            if (left <= 0) return -1;
            int c = super.read();
            if (c >= 0) left--;
            return c;
        }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (left <= 0) return -1;
            int n = super.read(b, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }
        @Override public long skip(long n) throws IOException {
            long k = super.skip(Math.min(n, left));
            if (k > 0) left -= k;
            return k;
        }
        @Override public int available() throws IOException { return (int) Math.min(super.available(), left); }
        @Override public boolean markSupported() { return false; }
    }

    private static void skipFully(InputStream in, long n) throws IOException {
        while (n > 0) {
            long k = in.skip(n);
            if (k <= 0) {
                if (in.read() < 0) throw new IOException("end of file while skipping");
                k = 1;
            }
            n -= k;
        }
    }

    /**
     * Streams a file the user picked to the page's fetch(). Anything the user did not hand us is refused.
     * It understands HTTP Range, so big PDFs can be read piece by piece instead of being loaded whole into memory.
     */
    private WebResourceResponse serveFile(String uri, String range) {
        if (!mayRead(uri)) return empty(404, "Not Found");
        AssetFileDescriptor afd = null;
        try {
            afd = getContentResolver().openAssetFileDescriptor(Uri.parse(uri), "r");
            if (afd == null) throw new IOException("no descriptor");
            long total = afd.getLength();                     // -1 when the provider does not know it
            InputStream in = afd.createInputStream();          // closing it closes the descriptor
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-store");
            h.put("Accept-Ranges", total > 0 ? "bytes" : "none");
            long[] r = parseRange(range, total);
            if (r != null) {
                try { skipFully(in, r[0]); } catch (IOException e) { in.close(); return empty(416, "Range Not Satisfiable"); }
                h.put("Content-Range", "bytes " + r[0] + "-" + r[1] + "/" + total);
                h.put("Content-Length", String.valueOf(r[1] - r[0] + 1));
                return new WebResourceResponse("application/octet-stream", null, 206, "Partial Content", h, new LimitedInputStream(in, r[1] - r[0] + 1));
            }
            if (total > 0) h.put("Content-Length", String.valueOf(total));
            return new WebResourceResponse("application/octet-stream", null, 200, "OK", h, in);
        } catch (Exception e) {
            try { if (afd != null) afd.close(); } catch (IOException ignored) { }
            return empty(404, "Not Found");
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


    // ------------------------------------------------------------------ app updates (DownloadManager)

    private File updateDir() { return getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS); }

    private File updateFile(String version) {
        File d = updateDir();
        return d == null ? null : new File(d, "DocuView-Android-" + version + ".apk");
    }

    private static boolean validVersion(String v) { return v != null && v.matches("[0-9]{1,3}\\.[0-9]{1,3}\\.[0-9]{1,3}"); }

    /** A finished download counts only if it is a real APK of this very app. Android still checks the signature itself. */
    private boolean validApk(File f) {
        try {
            if (f == null || !f.isFile() || f.length() < 500000L) return false;
            PackageInfo pi = getPackageManager().getPackageArchiveInfo(f.getAbsolutePath(), 0);
            return pi != null && getPackageName().equals(pi.packageName);
        } catch (Exception e) { return false; }
    }

    /** Removes old update files (the one for the version we are running, and anything but {@code keep}). */
    private void deleteApks(String keep) {
        try {
            File d = updateDir();
            File[] all = d == null ? null : d.listFiles();
            if (all == null) return;
            for (File f : all) {
                String n = f.getName();
                if (n.startsWith("DocuView-Android-") && n.endsWith(".apk") && (keep == null || !n.equals("DocuView-Android-" + keep + ".apk"))) f.delete();
            }
        } catch (Exception ignored) { }
    }

    private void cleanOldUpdates() {
        new Thread(new Runnable() { @Override public void run() {
            try {
                String mine = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
                File d = updateDir();
                File f = (mine == null || d == null) ? null : new File(d, "DocuView-Android-" + mine + ".apk");
                if (f != null && f.isFile()) f.delete();
            } catch (Exception ignored) { }
        }}).start();
    }

    private void sendProgress(String state, int percent, String reason) {
        try {
            JSONObject o = new JSONObject();
            o.put("state", state); o.put("percent", percent); o.put("version", dlVersion);
            if (reason != null) o.put("reason", reason);
            deliver("__dvUpdateProgress", o.toString());
        } catch (JSONException ignored) { }
    }

    private void saveDownload() {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putLong("dlId", dlId).putString("dlVer", dlVersion).apply();
    }

    private final Runnable pollTask = new Runnable() {
        @Override public void run() {
            polling = false;
            if (dlId == -1) return;
            DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            Cursor c = null;
            int status = -1, reason = 0; long so = 0, total = 0;
            try {
                c = dm.query(new DownloadManager.Query().setFilterById(dlId));
                if (c != null && c.moveToFirst()) {
                    status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    reason = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
                    so = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                    total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                }
            } catch (Exception ignored) {
            } finally { if (c != null) c.close(); }
            if (status == DownloadManager.STATUS_SUCCESSFUL) {
                dlId = -1; saveDownload();
                if (validApk(updateFile(dlVersion))) sendProgress("done", 100, null);
                else { deleteApks(null); sendProgress("failed", 0, "corrupt"); }
            } else if (status == DownloadManager.STATUS_FAILED) {
                dlId = -1; saveDownload(); deleteApks(null);
                sendProgress("failed", 0, "error " + reason);
            } else if (status == -1) {
                dlId = -1; saveDownload();            // removed (cancelled) from outside
                sendProgress("cancelled", 0, null);
            } else {
                int pct = total > 0 ? (int) Math.min(99, so * 100 / total) : 0;
                sendProgress("downloading", pct, null);
                startPolling(400);
            }
        }
    };

    private void startPolling(long delay) {
        if (polling) return;
        polling = true;
        ui.postDelayed(pollTask, delay);
    }

    private void startUpdateDownload(String version, String url) {
        try {
            DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            File f = updateFile(version);
            if (f == null || dm == null) { dlVersion = version; sendProgress("failed", 0, "storage"); return; }
            if (validApk(f)) { dlVersion = version; sendProgress("done", 100, null); return; }
            // already downloading this version (e.g. the app was restarted meanwhile)? just follow it
            if (dlId != -1 && version.equals(dlVersion)) {
                Cursor c = dm.query(new DownloadManager.Query().setFilterById(dlId));
                try {
                    if (c != null && c.moveToFirst()) {
                        int st = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                        if (st == DownloadManager.STATUS_RUNNING || st == DownloadManager.STATUS_PENDING || st == DownloadManager.STATUS_PAUSED) {
                            sendProgress("downloading", 0, null); startPolling(0); return;
                        }
                    }
                } finally { if (c != null) c.close(); }
            }
            if (dlId != -1) { try { dm.remove(dlId); } catch (Exception ignored) { } }
            deleteApks(null);
            DownloadManager.Request rq = new DownloadManager.Request(Uri.parse(url));
            rq.setTitle("DocuView " + version);
            rq.setDescription("Downloading the update");
            rq.setMimeType(APK_MIME);
            rq.addRequestHeader("User-Agent", "DocuView-Android");
            rq.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            rq.setAllowedOverMetered(true);
            rq.setAllowedOverRoaming(true);
            rq.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, f.getName());
            dlVersion = version;
            dlId = dm.enqueue(rq);
            saveDownload();
            sendProgress("downloading", 0, null);
            startPolling(300);
        } catch (Exception e) {
            dlId = -1; saveDownload();
            sendProgress("failed", 0, "start");
        }
    }

    private void cancelUpdateDownload() {
        try {
            if (dlId != -1) ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).remove(dlId);
        } catch (Exception ignored) { }
        dlId = -1; saveDownload(); deleteApks(null);
        sendProgress("cancelled", 0, null);
    }

    /** Hands the downloaded APK to Android's installer. The user still confirms on the system screen. */
    private void installUpdateNow(String version) {
        File f = updateFile(version);
        if (!validApk(f)) { dlVersion = version; sendProgress("failed", 0, "missing"); return; }
        dlVersion = version;
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            pendingInstall = version;
            try {
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                sendProgress("needperm", 100, null);
            } catch (Exception e) { pendingInstall = null; sendProgress("failed", 0, "settings"); }
            return;
        }
        try {
            Uri u = FileProvider.getUriForFile(this, getPackageName() + ".updates", f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(u, APK_MIME);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(i);
            sendProgress("installing", 100, null);
        } catch (Exception e) {
            sendProgress("failed", 0, "installer");
        }
    }

    // ------------------------------------------------------------------ stability

    /** The WebView process is gone. Throw the dead view away and start a fresh page; the page tells the user what happened. */
    private void recoverFromRendererLoss() {
        recovered = true;
        pageReady = false;
        initialConsumed = false;
        pendingOpen = null;
        initialFile = null;
        if (web != null) {
            try { web.removeJavascriptInterface("DocuViewAndroid"); } catch (Exception ignored) { }
            if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
            try { web.destroy(); } catch (Exception ignored) { }
            web = null;
        }
        buildWebView(null);
    }

    /** Android asks apps to give memory back: the page frees pictures of pages that are not on screen. */
    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (web != null && level >= TRIM_MEMORY_RUNNING_LOW) deliver("__dvTrim", String.valueOf(level));
    }

    @Override
    public void onLowMemory() {
        super.onLowMemory();
        if (web != null) deliver("__dvTrim", "80");
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) { web.onResume(); web.requestLayout(); }
        if (dlId != -1) startPolling(0);
        if (pendingInstall != null && Build.VERSION.SDK_INT >= 26 && getPackageManager().canRequestPackageInstalls()) {
            String v = pendingInstall; pendingInstall = null;
            installUpdateNow(v);
        }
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

    /** Latest release from the GitHub API: version, APK link, size and release notes. null when it cannot be read. */
    private JSONObject updateFromApi() throws Exception {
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
        long size = 0;
        JSONArray assets = rel.optJSONArray("assets");
        if (assets != null) for (int i = 0; i < assets.length(); i++) {
            JSONObject a = assets.getJSONObject(i);
            String n = a.optString("name", "");
            String dl = a.optString("browser_download_url", "");
            if (n.toLowerCase(Locale.ROOT).endsWith(".apk") && dl.startsWith("https://github.com/Tombytee/DocuView/")) { url = dl; size = a.optLong("size", 0); break; }
        }
        JSONObject o = new JSONObject();
        if (url.isEmpty() || tag.isEmpty()) { o.put("error", "no apk"); return o; }   // release exists, its APK is not uploaded yet
        String body = rel.optString("body", "");
        return finishUpdate(o, tag.replaceFirst("^v", ""), url, size, body.length() > 6000 ? body.substring(0, 6000) : body);
    }

    /** Second source: the "latest release" page redirects to the newest tag. No notes or size, but no rate limit either. */
    private JSONObject updateFromRedirect() throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL("https://github.com/Tombytee/DocuView/releases/latest").openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(8000); c.setReadTimeout(10000);
        c.setRequestProperty("User-Agent", "DocuView-Android");
        int code = c.getResponseCode();
        String loc = c.getHeaderField("Location");
        c.disconnect();
        if (code < 300 || code >= 400 || loc == null) return null;
        String mark = "/releases/tag/v";
        int i = loc.lastIndexOf(mark);
        if (i < 0) return null;
        String ver = loc.substring(i + mark.length());
        if (!validVersion(ver)) return null;
        String apk = UPDATE_BASE + "v" + ver + "/DocuView-Android-" + ver + ".apk";
        HttpURLConnection h = (HttpURLConnection) new URL(apk).openConnection();   // the APK must already be on the release
        h.setRequestMethod("HEAD");
        h.setConnectTimeout(8000); h.setReadTimeout(10000);
        h.setRequestProperty("User-Agent", "DocuView-Android");
        if (h.getResponseCode() != 200) { h.disconnect(); return null; }
        long size = h.getContentLength();
        h.disconnect();
        return finishUpdate(new JSONObject(), ver, apk, size > 0 ? size : 0, "");
    }

    private JSONObject finishUpdate(JSONObject o, String ver, String url, long size, String notes) throws JSONException {
        o.put("version", ver); o.put("url", url); o.put("size", size); o.put("notes", notes);
        boolean have = false;
        if (validVersion(ver)) { have = validApk(updateFile(ver)); if (dlId == -1) deleteApks(ver); }
        o.put("cached", have);
        return o;
    }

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
                o.put("recovered", recovered);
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
                recovered = false;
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


        /** Starts the download of the update through Android's DownloadManager. Only our own GitHub release URL is accepted. */
        @JavascriptInterface
        public boolean downloadUpdate(final String url, final String version) {
            if (!validVersion(version) || url == null || !url.equals(UPDATE_BASE + "v" + version + "/DocuView-Android-" + version + ".apk")) return false;
            runOnUiThread(new Runnable() { @Override public void run() { startUpdateDownload(version, url); } });
            return true;
        }

        @JavascriptInterface
        public void cancelUpdate() {
            runOnUiThread(new Runnable() { @Override public void run() { cancelUpdateDownload(); } });
        }

        /** Opens the system installer for the APK that was downloaded for this version. */
        @JavascriptInterface
        public boolean installUpdate(final String version) {
            if (!validVersion(version)) return false;
            runOnUiThread(new Runnable() { @Override public void run() { installUpdateNow(version); } });
            return true;
        }

        /** Looks for a newer APK on GitHub. The page never talks to GitHub itself (its security policy forbids it). */
        @JavascriptInterface
        public void checkUpdate() {
            new Thread(new Runnable() { @Override public void run() {
                String out;
                JSONObject o = null;
                try { o = updateFromApi(); } catch (Exception e) { o = null; }
                if (o == null) {
                    // api.github.com allows only 60 requests an hour per network, which many phones share. The plain release
                    // page has no such limit, so it is the second source.
                    try { o = updateFromRedirect(); } catch (Exception e) { o = null; }
                }
                try {
                    if (o == null) { o = new JSONObject(); o.put("error", "offline"); }
                } catch (Exception ignored) { }
                out = o == null ? "{\"error\":\"offline\"}" : o.toString();
                final String res = out;
                runOnUiThread(new Runnable() { @Override public void run() { deliver("__dvUpdate", res); } });
            }}).start();
        }
    }
}
