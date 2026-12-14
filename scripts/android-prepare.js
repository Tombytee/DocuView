// Prepares the Android build: copies the same renderer (HTML/CSS/JS + vendor libraries) that the desktop app uses
// into the Android project's assets. Run by CI before Gradle; safe to run locally too (npm run android:prepare).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const src = path.join(root, 'src', 'renderer');
const dst = path.join(root, 'android', 'app', 'src', 'main', 'assets');

// 1. vendor libraries (pdf.js, mammoth-style readers, ...) are generated from node_modules
execFileSync(process.execPath, [path.join(__dirname, 'copy-vendor.js')], { stdio: 'inherit' });

// 2. fresh copy of the renderer
fs.rmSync(dst, { recursive: true, force: true });
fs.mkdirSync(dst, { recursive: true });
fs.cpSync(src, dst, { recursive: true });

// 3. sanity: the pieces the app cannot start without
const need = ['index.html', 'css/styles.css', 'js/app.js', 'js/platform-android.js', 'vendor/pdf.min.js', 'vendor/pdf.worker.min.js'];
const missing = need.filter((f) => !fs.existsSync(path.join(dst, f)));
if (missing.length) { console.error('Android assets incomplete, missing: ' + missing.join(', ')); process.exit(1); }
const count = (function walk(d) { return fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? walk(path.join(d, e.name)) : 1), 0); })(dst);
console.log('Android assets ready: ' + count + ' files in ' + path.relative(root, dst));
