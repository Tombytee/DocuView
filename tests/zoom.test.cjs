// Guards the zoom / scroll fix (v1.5.1): wide content must never be pushed out to the unscrollable left side.
const fs = require('fs'), path = require('path'), assert = require('assert');
const R = path.join(__dirname, '..', 'src', 'renderer');
const css = fs.readFileSync(path.join(R, 'css/styles.css'), 'utf8');
const rule = (sel) => (css.match(new RegExp('^' + sel.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}', 'm')) || [])[1] || '';

const pdf = rule('.pdf-pages');
assert(/width:\s*max-content/.test(pdf) && /min-width:\s*100%/.test(pdf), '.pdf-pages must grow with the widest page (max-content) and stay >=100%');
const img = rule('.img-host');
assert(/width:\s*max-content/.test(img) && /min-width:\s*100%/.test(img), '.img-host must grow with the image');
assert(/\.doc-host\s*\{[^}]*width:\s*max-content/.test(css), '.doc-host must be max-content wide');

// fit calculations use the real padding instead of magic numbers
for (const f of ['pdf', 'image', 'docx', 'pptx']) {
  const s = fs.readFileSync(path.join(R, 'js/viewers', f + '.js'), 'utf8');
  assert(/availSize\(viewer\)/.test(s), f + '.js must use availSize()');
  assert(!/clientWidth - 48|clientHeight - 32/.test(s), f + '.js still has hard-coded fit margins');
}
const u = fs.readFileSync(path.join(R, 'js/util.js'), 'utf8');
assert(/export function availSize/.test(u) && !/clientWidth - 48/.test(u), 'util.js availSize');

// zoom keeps the horizontal centre as well as the vertical position
const app = fs.readFileSync(path.join(R, 'js/app.js'), 'utf8');
assert(/viewer\.scrollLeft\s*=/.test(app), 'setZoom must restore scrollLeft');
assert(/viewer\.scrollLeft\s*=/.test(fs.readFileSync(path.join(R, 'js/viewers/pdf.js'), 'utf8')), 'pdf relayout must restore scrollLeft');
console.log('ZOOM TESTS PASSED');
