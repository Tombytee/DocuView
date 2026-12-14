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
ok(perms.length === 1 && perms[0] === 'android.permission.INTERNET', 'only INTERNET permission: ' + perms);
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
for (const cb of ['__dvPicked', '__dvOpen', '__dvUpdate', '__dvBack']) {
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
// .gitignore is a hidden file and the GitHub web upload often skips it, so it is optional; if present it must protect the keys
if (fs.existsSync(path.join(root, '.gitignore'))) ok(/android\/app\/src\/main\/assets\//.test(rd('.gitignore')) && /\*\.keystore/.test(rd('.gitignore')), '.gitignore protects keys and generated assets');
else console.log('(no .gitignore in the repo - fine, it is optional)');
// index.html loads the shim before the app
const idx = rd('src/renderer/index.html');
ok(idx.indexOf('js/platform-android.js') > 0 && idx.indexOf('js/platform-android.js') < idx.indexOf('js/app.js'), 'shim loads before app.js');

console.log('ANDROID TESTS PASSED (' + n + ' checks)');
