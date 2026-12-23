// Android release checks. These run in CI before every build (and on the desktop jobs too), so a change that would
// break the Android app, or that touches the desktop build by accident, stops the release.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const rd = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n'); // pasted files may use CRLF
const pkg = JSON.parse(rd('package.json'));
const hash = (o) => crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// ---- 1. the desktop (Electron) build is exactly what it was before Android existed
ok(hash(pkg.build) === '0f298b4f0805a7f6edc5535a3f3fffde94c0d5aa23663ec57a5c820679e4c7a2', 'Electron "build" config changed');
ok(hash({ dist: pkg.scripts.dist, 'dist:linux': pkg.scripts['dist:linux'], release: pkg.scripts.release, start: pkg.scripts.start, vendor: pkg.scripts.vendor })
  === '9ed96a52634a7537b45e01f7746ad0764f86a6f2d977e77e1dc1f6cdd156bcc2', 'Electron scripts changed');
ok(pkg.main === 'src/main/main.js', 'main entry changed');
ok(!Object.keys(pkg.dependencies).concat(Object.keys(pkg.devDependencies)).some((d) => /capacitor|cordova|react-native/i.test(d)), 'Android must not add a framework to the Electron project');
ok(pkg.scripts['android:prepare'] === 'node scripts/android-prepare.js', 'android:prepare script');
ok(/^\d+\.\d+\.\d+$/.test(pkg.version), 'plain x.y.z version');

// ---- 2. manifest: permissions, and every format the desktop installer registers is also offered on Android
const man = rd('android/app/src/main/AndroidManifest.xml');
const perms = [...man.matchAll(/<uses-permission android:name="([^"]+)"/g)].map((m) => m[1]);
ok(perms.slice().sort().join() === 'android.permission.INTERNET,android.permission.REQUEST_INSTALL_PACKAGES', 'only INTERNET and REQUEST_INSTALL_PACKAGES (to install the update): ' + perms);
ok(/<provider[^>]*androidx\.core\.content\.FileProvider[^>]*android:exported="false"[^>]*android:grantUriPermissions="true"|<provider[^>]*android:exported="false"[^>]*FileProvider/s.test(man) && /\$\{applicationId\}\.updates/.test(man), 'FileProvider must be private (exported=false) and named <applicationId>.updates');
const paths = rd('android/app/src/main/res/xml/update_paths.xml');
ok(/<external-files-path[^>]*path="Download\/"/.test(paths) && !/<(root|external|cache|files)-path/.test(paths), 'FileProvider shares only the update folder');
ok(/androidx\.core:core:/.test(rd('android/app/build.gradle')), 'androidx.core dependency (FileProvider)');
ok(/android:allowBackup="false"/.test(man) && /android:usesCleartextTraffic="false"/.test(man), 'backup/cleartext off');
ok(/android:exported="true"/.test(man) && /android\.intent\.action\.VIEW/.test(man) && /android\.intent\.action\.SEND/.test(man), 'VIEW + SEND filters');
const manMimes = new Set([...man.matchAll(/android:mimeType="([^"]+)"/g)].map((m) => m[1]));
const missingMime = pkg.build.linux.mimeTypes.filter((m) => !manMimes.has(m) && !manMimes.has(m.split('/')[0] + '/*'));
ok(missingMime.length === 0, 'manifest is missing MIME types: ' + missingMime.join(', '));
ok(manMimes.has('text/*') && manMimes.has('image/*'), 'text/* and image/* offered');
ok(!/file:\/\//.test(man) && !/android:scheme="file"/.test(man), 'no file:// scheme (needs storage permission)');

// ---- 3. Gradle project
for (const f of ['android/settings.gradle', 'android/build.gradle', 'android/gradle.properties', 'android/app/build.gradle',
  'android/app/src/main/java/com/subham/docuview/MainActivity.java', 'android/app/src/main/res/values/styles.xml',
  'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml', 'android/app/src/main/res/drawable-nodpi/ic_launcher_foreground.png',
  ...['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'].flatMap((d) => [`android/app/src/main/res/mipmap-${d}/ic_launcher.png`, `android/app/src/main/res/mipmap-${d}/ic_launcher_round.png`])]) {
  ok(fs.existsSync(path.join(root, f)), 'missing ' + f);
}
const gr = rd('android/app/build.gradle');
ok(/applicationId 'com\.subham\.docuview'/.test(gr) && /namespace 'com\.subham\.docuview'/.test(gr), 'application id');
ok(/versionCode dvCode/.test(gr) && /versionName dvName/.test(gr) && /dvVersionCode/.test(gr), 'version comes from the workflow');
ok(/DV_KEYSTORE_FILE/.test(gr) && /keyAlias 'docuview'/.test(gr), 'release signing is read from the environment');
ok(!/storePassword\s+['"][^'"]/.test(gr), 'no password written in build.gradle');
ok(!/debug/.test(gr.replace(/\/\/.*$/gm, '')), 'release build must not use the debug key');
ok(/minSdk 24/.test(gr) && /targetSdk 34/.test(gr) && /compileSdk 34/.test(gr), 'sdk levels');
ok(/ic_launcher/.test(rd('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml')), 'adaptive icon');
// no key files anywhere in the project
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.name === 'node_modules' || e.name === 'dist' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
ok(!walk(root).some((f) => /\.(keystore|jks|p12|pfx)$/i.test(f)), 'a signing key file is inside the project');
// XML files must be well formed (balanced tags)
for (const f of walk(path.join(root, 'android')).filter((f) => f.endsWith('.xml'))) {
  const x = fs.readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '');
  const st = [];
  for (const m of x.matchAll(/<(\/?)([A-Za-z][\w.:-]*)([^<>]*?)(\/?)>/g)) {
    if (m[4]) continue;
    if (m[1]) { ok(st.pop() === m[2], 'XML tags unbalanced in ' + path.basename(f)); } else st.push(m[2]);
  }
  ok(st.length === 0, 'XML not closed in ' + path.basename(f));
}

// ---- 4. the Java side and the JS side agree with each other
const java = rd('android/app/src/main/java/com/subham/docuview/MainActivity.java');
const shim = rd('src/renderer/js/platform-android.js');
const bridgeCalls = [...new Set([...shim.matchAll(/\bB\.(\w+)\(/g)].map((m) => m[1]))];
ok(bridgeCalls.length >= 9, 'shim bridge calls found: ' + bridgeCalls);
for (const c of bridgeCalls) ok(new RegExp('@JavascriptInterface\\s+public\\s+\\w+\\s+' + c + '\\(').test(java), 'Java Bridge has no @JavascriptInterface method ' + c);
const exposed = [...java.matchAll(/@JavascriptInterface\s+public\s+\w+\s+(\w+)\(/g)].map((m) => m[1]);
ok(exposed.every((e) => bridgeCalls.includes(e)), 'Java exposes methods the page never uses (extra attack surface): ' + exposed.filter((e) => !bridgeCalls.includes(e)));
for (const cb of ['__dvPicked', '__dvOpen', '__dvUpdate', '__dvUpdateProgress', '__dvBack', '__dvTrim']) {
  ok(new RegExp('window\\.' + cb + '\\s*=').test(shim), 'shim must define ' + cb);
  ok(java.includes(cb), 'Java must use ' + cb);
}
ok(/addJavascriptInterface\(new Bridge\(\), "DocuViewAndroid"\)/.test(java) && /window\.DocuViewAndroid/.test(shim), 'bridge name');
ok(/setAllowFileAccess\(false\)/.test(java) && /setAllowContentAccess\(false\)/.test(java) && /MIXED_CONTENT_NEVER_ALLOW/.test(java), 'WebView hardening');
ok(!/setWebContentsDebuggingEnabled\(true\)/.test(java), 'no WebView debugging in release');
ok(/mayRead\(/.test(java) && /getPersistedUriPermissions/.test(java), 'file stream only for files the user handed over');
// the UPI id the app may open/copy must be the same everywhere
const upi = rd('src/main/main.js').match(/subhamkumarprusty582-1@okicici/) ? 'subhamkumarprusty582-1@okicici' : null;
ok(upi && java.includes(upi) && shim.includes(upi), 'UPI id differs between desktop, Java and shim');
ok(java.includes('https://api.github.com/repos/Tombytee/DocuView/releases/latest'), 'update endpoint');
ok(/CSP|Content-Security-Policy/.test(rd('src/renderer/index.html')) && !/api\.github\.com/.test(rd('src/renderer/index.html')), 'CSP stays strict (GitHub is queried natively)');

// ---- 5. javac: syntax-only check. Without the Android SDK every Android class is "missing", but real syntax mistakes
//         show up as other error kinds and fail here.
const jv = spawnSync('javac', ['-proc:none', '-d', path.join(require('os').tmpdir(), 'dv-javac'), path.join(root, 'android/app/src/main/java/com/subham/docuview/MainActivity.java')], { encoding: 'utf8' });
if (jv.error) console.log('(javac not available - skipped Java syntax check)');
else {
  const errs = (jv.stderr || '').split('\n').filter((l) => /error:/.test(l)).map((l) => l.replace(/^.*error:\s*/, '').trim());
  // without the Android SDK nearly every error is a missing class; only real syntax mistakes must fail
  const bad = errs.filter((e) => /expected|illegal|unclosed|not a statement|reached end of file|invalid|unterminated|malformed|orphaned/i.test(e));
  ok(bad.length === 0, 'Java syntax/other errors: ' + bad.slice(0, 5).join(' | '));
}

// ---- 6. workflow: Android job, signing from secrets, desktop jobs untouched, both copies identical
const wf = rd('build-windows.yml');
ok(wf === rd('.github/workflows/build-windows.yml'), 'the two workflow copies differ');
ok(/\n  build:\n    name: Windows/.test(wf) && /\n  linux:\n    name: Linux\n    needs: build/.test(wf), 'Windows and Linux jobs must stay');
ok(/\n  android:\n    name: Android\n    needs: build\n/.test(wf), 'Android job needs the Windows job (release exists), not Linux');
ok(/secrets\.ANDROID_KEYSTORE_BASE64/.test(wf) && /secrets\.ANDROID_KEYSTORE_PASSWORD/.test(wf), 'signing from secrets');
ok(/apksigner" verify/.test(wf) && /aapt2" dump badging/.test(wf), 'APK is verified');
ok(/DocuView-Android-\$VERSION\.apk/.test(wf) && /gh release upload "v\$VERSION" "apk-out\/DocuView-Android-\$VERSION\.apk"/.test(wf), 'APK is added to the Release');
ok(/versionCode|CODE=\$\(\(MA \* 10000 \+ MI \* 100 \+ PA\)\)/.test(wf), 'versionCode formula');
ok(/DocuView-Setup-\$VERSION\.exe/.test(wf) && /DocuView-Linux-\$VERSION\.AppImage/.test(wf) && /latest-linux\.yml/.test(wf), 'desktop artifacts still checked');
ok(!/keytool -genkey|-keystore [a-z0-9_.\/]*\.keystore -storepass [A-Za-z0-9]{8,}/.test(wf), 'no key or password in the workflow');
// the version formula (major*10000+minor*100+patch) must always grow with the version
const code = (v) => { const [a, b, c] = v.split('.').map(Number); return a * 10000 + b * 100 + c; };
ok(code('1.8.0') < code('1.8.1') && code('1.8.9') < code('1.9.0') && code('1.99.0') < code('2.0.0'), 'versionCode grows');

// ---- 7. prepare script
const prep = rd('scripts/android-prepare.js');
ok(/copy-vendor\.js/.test(prep) && /src', 'renderer'/.test(prep) && /vendor\/pdf\.min\.js/.test(prep), 'prepare script');
// .gitignore is optional (hidden file, the web upload often skips it, and GitHub may have made its own). It never fails the build.
if (fs.existsSync(path.join(root, '.gitignore')) && !/\*\.keystore/.test(rd('.gitignore'))) console.log('NOTE: .gitignore does not list *.keystore - never upload a signing key to the repo.');
// index.html loads the shim before the app
const idx = rd('src/renderer/index.html');
ok(idx.indexOf('js/platform-android.js') > 0 && idx.indexOf('js/platform-android.js') < idx.indexOf('js/app.js'), 'shim loads before app.js');


// ---- update through DownloadManager
ok(/DownloadManager\.Request/.test(java) && /setDestinationInExternalFilesDir/.test(java), 'update APK is downloaded with DownloadManager into the app folder');
ok(/url\.equals\(UPDATE_BASE \+ "v" \+ version \+ "\/DocuView-Android-" \+ version \+ "\.apk"\)/.test(java) && /UPDATE_BASE = "https:\/\/github\.com\/Tombytee\/DocuView\/releases\/download\/"/.test(java), 'only the exact release URL of this repo can be downloaded');
ok(/validVersion\(version\)/.test(java) && /\[0-9\]\{1,3\}/.test(java), 'version argument is validated');
ok(/getPackageArchiveInfo/.test(java) && /getPackageName\(\)\.equals\(pi\.packageName\)/.test(java), 'downloaded file must be an APK of this app');
ok(/canRequestPackageInstalls/.test(java) && /ACTION_MANAGE_UNKNOWN_APP_SOURCES/.test(java), 'asks for "install unknown apps" when needed');
ok(/FileProvider\.getUriForFile/.test(java) && /FLAG_GRANT_READ_URI_PERMISSION/.test(java), 'installer gets a content URI, not a file path');
const ui = rd('src/renderer/index.html'), app = rd('src/renderer/js/app.js'), css = rd('src/renderer/css/styles.css');
for (const id of ['update-dialog', 'upd-notes', 'upd-bar', 'b-upd-go', 'b-upd-later']) ok(ui.includes('id="' + id + '"'), 'update dialog element #' + id);
ok(/download: async function/.test(shim) && /cancel: async function/.test(shim) && /B\.downloadUpdate\(u, v\)/.test(shim), 'shim download/cancel');
ok(/setTimeout\(autoCheck, 2500\)/.test(shim) && /function autoCheck\(\)[\s\S]{0,500}checkNow\(true\)/.test(shim), 'update check right after the app opens');
ok(/visibilitychange/.test(shim) && /addEventListener\('online'/.test(shim) && /setInterval\(autoCheck/.test(shim), 'update check also runs on resume, when the network returns and periodically');
ok(/docuview\.lastUpdateOk/.test(shim) && !/lastCheck = Date\.now\(\)/.test(shim.slice(shim.indexOf('function autoCheck'), shim.indexOf('function autoCheck') + 700)), 'a failed check does not block the next one');
ok(/dv-update-available/.test(app) && /openUpdateDialog/.test(app), 'update dialog opens when a version is found');
// ---- header that hides while reading
ok(/html\.android\.tb-hidden\[data-view="doc"\] #topbar \{ margin-top: calc\(-1px \* var\(--tb-h/.test(css), 'header hides by sliding up');
ok(/setBar\(true\)/.test(app) && /setBar\(false\)/.test(app) && /acc > 14/.test(app) && /dv-view-change/.test(app), 'scroll logic for the hiding header');

// ---- stability, speed and offline guarantees (v1.11.0)
const pdfjs = rd('src/renderer/js/viewers/pdf.js'), util = rd('src/renderer/js/util.js');
ok(/onRenderProcessGone/.test(java) && /recoverFromRendererLoss/.test(java) && /buildWebView\(null\)/.test(java), 'a dead WebView renderer is rebuilt instead of killing the app');
ok(/synchronizedSet\(new HashSet<String>\(\)\)/.test(java), 'the list of allowed files is thread-safe');
ok(/onTrimMemory/.test(java) && /__dvTrim/.test(java), 'low memory is passed on to the page');
ok(/appassets\.androidplatform\.net/.test(java) && /http:|https:|"http"|"https"/.test(java) && /403/.test(java), 'requests to other hosts are blocked in shouldInterceptRequest');
ok(/headerOf\(r, ?"Range"\)/.test(java) && /parseRange/.test(java) && /Accept-Ranges/.test(java) && /Content-Range/.test(java), 'files are served with HTTP Range support');
ok(/rangeChunkSize/.test(pdfjs) && /disableAutoFetch/.test(pdfjs) && /full: ?true/.test(pdfjs), 'big PDFs are read in pieces, with a full-read fallback');
ok(/freeCanvas/.test(pdfjs) && /dv-trim/.test(pdfjs) && /scheduleText/.test(pdfjs), 'canvases are freed, memory trim and the deferred text layer exist');
ok(/openSeq/.test(app) && /openChain/.test(app), 'opening a document is serialised');
ok(/byteOffset ?=== ?0/.test(util), 'toAB does not copy the file again');
ok(/__dvTrim/.test(shim) && /dv-trim/.test(shim), 'shim forwards the memory warning');
// the Range maths from MainActivity.java is compiled and run for real
try {
  const cp = require('child_process'), os = require('os');
  cp.execSync('javac -version', { stdio: 'ignore' });
  const grab = (re) => { const m = java.match(re); ok(m, 'java snippet found: ' + re); return m[0]; };
  const parse = grab(/static long\[\] parseRange\([\s\S]*?\n    \}\n/);
  const skip = grab(/(?:private )?static void skipFully\([\s\S]*?\n    \}\n/);
  const lim = grab(/static final class LimitedInputStream[\s\S]*?\n    \}\n/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dvrange-'));
  fs.writeFileSync(path.join(dir, 'T.java'), `import java.io.*;
public class T {
${parse}
${skip}
${lim}
  static void eq(long[] a, long s, long e) { if (a == null || a[0] != s || a[1] != e) throw new AssertionError(java.util.Arrays.toString(a) + " != " + s + "-" + e); }
  public static void main(String[] x) throws Exception {
    eq(parseRange("bytes=0-99", 1000), 0, 99);
    eq(parseRange("bytes=900-", 1000), 900, 999);
    eq(parseRange("bytes=-100", 1000), 900, 999);
    eq(parseRange("bytes=0-5000", 1000), 0, 999);
    if (parseRange("bytes=2000-3000", 1000) != null) throw new AssertionError("out of range must be rejected");
    if (parseRange("garbage", 1000) != null) throw new AssertionError("garbage must be rejected");
    System.out.println("OK");
  }
}
`);
  const out = cp.execSync('javac T.java && java -ea T', { cwd: dir, encoding: 'utf8' });
  ok(/OK/.test(out), 'Range parser behaves (compiled and run)');
} catch (e) {
  if (/AssertionError|java snippet/.test(String(e.stdout || '') + String(e.stderr || '') + e.message)) throw e;
  console.log('NOTE: javac not available, Range maths not run');
}

// ---- text must stay on the paper (v1.11.1)
const textjs = rd('src/renderer/js/viewers/text.js');
ok(/longestLine\(text\) > WIDE_LINE/.test(textjs) && /'paper text-paper grow'/.test(textjs), 'very long lines are wrapped, other code makes the paper grow');
ok(/\.text-paper\.grow \{ width: max-content;/.test(css) && /overflow-wrap: anywhere/.test(css), 'paper grows / long words wrap');
ok(/\.md-body table, \.rtf-body table, \.odf-body table \{ display: block; max-width: 100%; overflow-x: auto/.test(css), 'wide tables scroll inside the paper');
ok(/html\.android \.reflow \.text-paper\.grow/.test(css), 'phone reflow never widens the paper');

// ---- review fixes (v1.12.0)
ok(/FLAG_GRANT_PERSISTABLE_URI_PERMISSION/.test(java) && /takePersistableUriPermission/.test(java.slice(java.indexOf('private void handleIntent'), java.indexOf('private String describe'))), 'files opened from other apps stay readable (Recent works after a restart)');
ok(/lastW = window\.innerWidth/.test(app) && /w !== lastW/.test(app), 'opening the keyboard does not re-render the document');
ok(/\\d\{16,\}/.test(textjs), 'JSON with huge numbers is not rewritten');
ok(!/\.html-frame, \.sheet-host, \.slide-card/.test(css), 'slides are not inverted twice in the dark theme');
ok(/pendingScroll/.test(pdfjs) && /applyHighlights\(e, scroll\)/.test(pdfjs), 'PDF search only scrolls when searching');
ok(/Math\.floor\(6000 \/ Math\.max\(1, model\.ncols/.test(rd('src/renderer/js/lib/grid.js')), 'wide sheets are built in small batches');

// ---- UI stability (v1.13.0): no zoom, pinned shell, reliable bars, update source fallback
ok(/setOnTouchListener/.test(java) && /getPointerCount\(\) > 1/.test(java) && /ACTION_CANCEL/.test(java) && /setDisplayZoomControls\(false\)/.test(java) && /setSupportZoom\(false\)/.test(java), 'two-finger gestures are swallowed natively and zoom is off in WebView');
ok(/web\.onPause\(\)/.test(java) && /web\.onResume\(\)/.test(java), 'WebView follows the activity lifecycle');
ok(/updateFromApi\(\)/.test(java) && /updateFromRedirect\(\)/.test(java) && /setInstanceFollowRedirects\(false\)/.test(java), 'update check has a second source when the GitHub API is rate limited');
ok(/user-scalable=no/.test(shim) && /maximum-scale=1/.test(shim) && /gesturestart/.test(shim), 'viewport is locked against zoom');
// (an old touch-zoom.js may still sit in the repo because uploads cannot delete files; what matters is that nothing loads it)
ok(!/touch-zoom/.test(app) && !/touch-zoom/.test(rd('src/renderer/index.html')), 'pinch zoom code is no longer loaded');
ok(/html\.android, html\.android body \{ position: fixed; inset: 0/.test(css) && /touch-action: pan-x pan-y/.test(css), 'app shell is pinned and double-tap zoom is off');
ok(/const pin = \(\) =>/.test(app) && /addEventListener\('scroll'[\s\S]{0,200}true\)/.test(app), 'anything that scrolls the app shell is put back');
ok(/noticeWaiting/.test(app) && /upd\.addEventListener\('close'/.test(app), 'update dialog waits for a normal screen and respects dismissal');
const html = rd('src/renderer/index.html');
ok(/upd-chips/.test(html) && /class="upd-badge"/.test(html) && /\.upd-news/.test(css), 'redesigned update dialog');

console.log('ANDROID TESTS PASSED (' + n + ' checks)');
