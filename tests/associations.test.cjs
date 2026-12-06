// Checks that the Windows "Open with" registration matches what the app really supports.
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const nsh = fs.readFileSync(path.join(root, 'build/installer.nsh'), 'utf8');
const app = fs.readFileSync(path.join(root, 'src/renderer/js/app.js'), 'utf8');

const kinds = app.match(/const EXT_KIND = \{([\s\S]*?)\};/)[1];
const supported = [...kinds.matchAll(/(\w+):\s*'/g)].map((m) => m[1]).sort();           // what the viewer can render
const registered = [...nsh.matchAll(/!insertmacro DV_EXT (\w+) (DocuView\.\w+)/g)].map((m) => m[1]).sort();
const unregistered = [...nsh.matchAll(/!insertmacro DV_UNEXT (\w+) (DocuView\.\w+)/g)].map((m) => m[1]).sort();

assert.deepStrictEqual(registered, supported, 'registered extensions must equal supported extensions');
assert.deepStrictEqual(unregistered, supported, 'uninstaller must remove every registered extension');
assert(!registered.includes('ppt'), '.ppt is not renderable and must not be registered');
const progIds = new Set([...nsh.matchAll(/!insertmacro DV_PROGID (DocuView\.\w+) /g)].map((m) => m[1]));
for (const m of nsh.matchAll(/!insertmacro DV_EXT \w+ (DocuView\.\w+)/g)) assert(progIds.has(m[1]), 'unknown ProgID ' + m[1]);
// never force the default app: nothing may write the default value of a ".ext" key
assert(!/Software\\Classes\\\.\$\{?\w+\}?"\s+""/.test(nsh) && !/Classes\\\.\w+" ""/.test(nsh), 'must not set default app for an extension');
assert(!/UserChoice/.test(nsh), 'must not touch UserChoice');
const pj = require(path.join(root, 'package.json'));
assert(!pj.build.win.fileAssociations, 'electron-builder fileAssociations would force defaults');
// icon sanity: ICO has a 256px frame and many small ones
const ico = fs.readFileSync(path.join(root, 'build/icon.ico'));
const n = ico.readUInt16LE(4); const sizes = [];
for (let i = 0; i < n; i++) sizes.push(ico[6 + i * 16] || 256);
for (const s of [16, 24, 32, 48, 64, 128, 256]) assert(sizes.includes(s), 'icon missing ' + s + 'px');
console.log('ASSOCIATIONS TESTS PASSED (' + registered.length + ' extensions, ICO sizes ' + sizes.join(',') + ')');
