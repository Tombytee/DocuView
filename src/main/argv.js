'use strict';
// Finds the document a launch asks for: "DocuView.exe file.pdf", a file manager passing a path,
// or (Linux desktop entries use %U) a file:///path URL. Pure and testable: fs/url are injected.
const nodeFs = require('fs');
const { fileURLToPath } = require('url');

function fileFromArgv(argv, isPackaged, fs = nodeFs, toPath = fileURLToPath) {
  const args = argv.slice(isPackaged ? 1 : 2);
  for (const raw of args) {
    if (!raw || raw.startsWith('-')) continue;
    let a = raw;
    if (/^file:\/\//i.test(a)) { try { a = toPath(a); } catch { continue; } }
    try { if (fs.existsSync(a) && fs.statSync(a).isFile()) return a; } catch { /* ignore */ }
  }
  return null;
}

module.exports = { fileFromArgv };
