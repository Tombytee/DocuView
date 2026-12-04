// Copies the browser-side libraries out of node_modules into src/renderer/vendor.
// They are devDependencies, so they are NOT shipped twice inside the installer.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'src', 'renderer', 'vendor');
const nm = (p) => path.join(root, 'node_modules', p);

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

function copy(src, dest) {
  if (!fs.existsSync(src)) throw new Error(`Missing ${src}. Run "npm install" first.`);
  fs.cpSync(src, path.join(out, dest), { recursive: true });
}

copy(nm('pdfjs-dist/build/pdf.min.js'), 'pdf.min.js');
copy(nm('pdfjs-dist/build/pdf.worker.min.js'), 'pdf.worker.min.js');
copy(nm('pdfjs-dist/cmaps'), 'cmaps');
copy(nm('pdfjs-dist/standard_fonts'), 'standard_fonts');
copy(nm('pdfjs-dist/web/pdf_viewer.css'), 'pdf_viewer.css');
copy(nm('jszip/dist/jszip.min.js'), 'jszip.min.js');
copy(nm('docx-preview/dist/docx-preview.min.js'), 'docx-preview.min.js');
copy(nm('xlsx/dist/xlsx.full.min.js'), 'xlsx.full.min.js');
copy(nm('marked/lib/marked.umd.js'), 'marked.umd.js');
copy(nm('dompurify/dist/purify.min.js'), 'purify.min.js');
copy(nm('epubjs/dist/epub.min.js'), 'epub.min.js');

// pptx-preview is optional: without it the app uses its built-in simplified PPTX reader.
let wrote = false;
try {
  const pptxDist = nm('pptx-preview/dist');
  const umd = fs.readdirSync(pptxDist).find((f) => /umd.*\.js$/i.test(f) && !f.endsWith('.map'));
  if (umd) { copy(path.join(pptxDist, umd), 'pptx-preview.js'); wrote = true; }
} catch (e) { console.warn('pptx-preview not available, using fallback:', e.message); }
if (!wrote) fs.writeFileSync(path.join(out, 'pptx-preview.js'), '/* pptx-preview not installed */');

console.log('Vendor libraries copied to', out);
