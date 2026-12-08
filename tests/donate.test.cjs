// Donation system checks: one UPI ID everywhere, QR image present, safe clipboard channel, gentle prompt limits.
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const UPI = 'subhamkumarprusty582-1@okicici';

const app = read('src/renderer/js/app.js'), html = read('src/renderer/index.html'), main = read('src/main/main.js'), pre = read('src/main/preload.js');
assert(app.includes(`const UPI_ID = '${UPI}'`), 'app UPI id');
assert(main.includes(`const UPI_ID = '${UPI}'`), 'main UPI id');
assert(html.includes(`<b id="upi-id">${UPI}</b>`), 'dialog shows the UPI id');
for (const f of ['README.md', 'docs/index.html']) assert(read(f).includes(UPI), f + ' shows the UPI id');
for (const f of ['src/renderer/index.html', 'docs/index.html', 'README.md']) assert(!/upi:\/\/pay\?[^"' ]*am=/.test(read(f)), 'no preset amounts');

// the QR is a real PNG, square, and the same file ships in the app and on the website
for (const f of ['src/renderer/assets/upi-qr.png', 'docs/assets/upi-qr.png']) {
  const b = fs.readFileSync(path.join(root, f));
  assert(b.slice(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), f + ' is a PNG');
  assert.strictEqual(b.readUInt32BE(16), b.readUInt32BE(20), f + ' is square');
  assert(b.length < 200000, f + ' stays small');
}
assert(fs.readFileSync(path.join(root, 'src/renderer/assets/upi-qr.png')).equals(fs.readFileSync(path.join(root, 'docs/assets/upi-qr.png'))), 'same QR everywhere');

// clipboard channel only accepts the UPI id
assert(/ipcMain\.handle\('clipboard:write'[\s\S]*?text !== UPI_ID\) return false/.test(main), 'clipboard channel is restricted');
assert(pre.includes("copyText: (t) => ipcRenderer.invoke('clipboard:write'"), 'preload exposes copyText');

// prompt is rare: max twice, thresholds 15 and 60, never during other UI
assert(/asked >= 2/.test(app) && /asked \? 60 : 15/.test(app), 'prompt limits');
assert(/if \(name !== 'home'\) \$\('#donate-prompt'\)\.hidden = true/.test(app), 'prompt hides when leaving home');
assert(/dialog\[open\]/.test(app), 'keyboard shortcuts ignore open dialogs');
assert(/data-donate/.test(html) && (html.match(/data-donate/g) || []).length >= 2, 'entry points present');
assert(!/sandbox:\s*false/.test(main), 'sandbox stays on');
console.log('DONATE TESTS PASSED');
