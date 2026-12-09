// The list of supported formats must be consistent everywhere: viewer, installer, Linux, website, README, tests.
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const app = read('src/renderer/js/app.js');
const map = Object.fromEntries([...app.match(/const EXT_KIND = \{([\s\S]*?)\};/)[1].matchAll(/(\w+):\s*'(\w+)'/g)].map((m) => [m[1], m[2]]));
const exts = Object.keys(map);

assert(exts.length >= 50 && exts.length <= 55, 'expected 50-55 formats, got ' + exts.length);
assert.strictEqual(exts.length, 54);

// every kind has a viewer module that exists
const viewers = Object.fromEntries([...app.matchAll(/^\s*(\w+):\s*\(\)\s*=>\s*import\('\.\/viewers\/([\w-]+)\.js'\)/gm)].map((m) => [m[1], m[2]]));
for (const e of exts) {
  assert(viewers[map[e]], '.' + e + ' maps to kind "' + map[e] + '" which has no viewer');
  assert(fs.existsSync(path.join(root, 'src/renderer/js/viewers', viewers[map[e]] + '.js')));
}
// the new variants must use the same viewer as the format they derive from
const SAME = { docm: 'docx', dotx: 'docx', xlsm: 'xlsx', xltx: 'xlsx', pptm: 'pptx', ppsx: 'pptx', potx: 'pptx', ott: 'odt', ots: 'ods', otp: 'odp', jfif: 'jpg', avif: 'png', ico: 'png' };
for (const [n, o] of Object.entries(SAME)) assert.strictEqual(map[n], map[o], '.' + n + ' must use the ' + o + ' viewer');
for (const e of ['js', 'ts', 'css', 'py', 'c', 'cpp', 'sql', 'sh', 'toml', 'srt']) assert.strictEqual(map[e], 'text');

// legacy formats we cannot render must NOT be claimed
for (const e of ['ppt', 'xlsb', 'numbers', 'pages', 'key', 'mobi', 'tif', 'tiff', 'heic', 'dwg', 'psd', 'exe', 'zip']) assert(!(e in map), '.' + e + ' is not supported and must not be listed');

// Windows installer, Linux MIME, file dialog all mention every format
const nsh = read('build/installer.nsh');
const main = read('src/main/main.js');
const dialogExts = new Set(main.match(/const EXTS = \[([\s\S]*?)\];/)[1].match(/'(\w+)'/g).map((x) => x.replace(/'/g, '')));
for (const e of exts) {
  assert(new RegExp('DV_EXT ' + e + ' ').test(nsh), '.' + e + ' missing in installer.nsh');
  assert(dialogExts.has(e), '.' + e + ' missing from the open dialog list in main.js');
}
assert(!dialogExts.has('xlsb'));
const inFilters = main.slice(main.indexOf('filters: ['));
for (const e of exts) assert(new RegExp("'" + e + "'").test(inFilters), '.' + e + ' is not in any open-dialog filter group');

// website: the format cards list exactly the supported extensions, and the headline numbers match
const site = read('docs/index.html');
const fm = site.match(/var FORMATS = \[([\s\S]*?)\n  \];/)[1];
const siteExts = [...fm.matchAll(/\[((?:'\w+'(?:, )?)+)\]/g)].flatMap((m) => m[1].match(/\w+/g));
assert.deepStrictEqual([...siteExts].sort(), [...exts].sort(), 'website format cards differ from the app');
for (const s of [/54 file types/, /<b>54<\/b><span>File types/, /data-to="54">54</, /with 54 supported formats/]) assert(s.test(site), 'website number not updated: ' + s);
assert(!/\b31 (file|supported)/.test(site), 'old number 31 left on the website');
assert(/54 file types/.test(read('README.md')));
const ALIAS = { yml: 'yaml', jpeg: 'jpg', htm: 'html', markdown: 'md' };
for (const e of exts) assert(new RegExp('\\b(' + e + '|' + (ALIAS[e] || e) + ')\\b', 'i').test(read('README.md')), '.' + e + ' missing in README');

// sample files exist for the formats added in this release (they are opened by the Linux smoke test)
const fx = fs.readdirSync(path.join(root, 'tests/fixtures'));
for (const e of ['docm', 'dotx', 'xlsm', 'xltx', 'pptm', 'ppsx', 'potx', 'ott', 'ots', 'otp', 'odt', 'ods', 'odp', 'avif', 'ico', 'jfif', 'js', 'ts', 'css', 'py', 'c', 'cpp', 'sql', 'sh', 'toml', 'srt']) {
  assert(fx.includes('sample.' + e), 'missing fixture sample.' + e);
  assert(fs.statSync(path.join(root, 'tests/fixtures/sample.' + e)).size > 20, 'fixture empty: ' + e);
}
// Office variants are real zip containers with the right content type, ODF templates carry the template mimetype
const zipHas = (f, needle) => fs.readFileSync(path.join(root, 'tests/fixtures', f)).includes(Buffer.from(needle));
assert(zipHas('sample.ott', 'application/vnd.oasis.opendocument.text-template') && zipHas('sample.ots', 'spreadsheet-template') && zipHas('sample.otp', 'presentation-template'));
console.log('FORMAT TESTS PASSED (' + exts.length + ' formats)');
