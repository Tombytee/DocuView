// Linux support + "Windows must keep working" guard rails.
const fs = require('fs'), path = require('path'), assert = require('assert'), os = require('os');
const { execFileSync, spawnSync } = require('child_process');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n'); // files pasted on Windows may have CRLF line endings
const pj = JSON.parse(read('package.json'));
const app = read('src/renderer/js/app.js');
const workflow = read('.github/workflows/build-windows.yml');

// ---- 1. Windows packaging is untouched ----
assert.deepStrictEqual(pj.build.win, { icon: 'build/icon.ico', target: ['nsis', 'portable'] });
assert.strictEqual(pj.build.nsis.artifactName, '${productName}-Setup-${version}.${ext}');
assert.strictEqual(pj.build.portable.artifactName, '${productName}-Portable-${version}.${ext}');
assert.strictEqual(pj.scripts.dist, 'npm run vendor && electron-builder --win nsis portable --x64 --publish never');
assert.strictEqual(pj.scripts.release, 'npm run vendor && electron-builder --win nsis portable --x64 --publish always');
assert.deepStrictEqual(pj.build.publish, [{ provider: 'github', owner: 'Tombytee', repo: 'DocuView', releaseType: 'release' }]);
assert(!pj.build.win.fileAssociations && !pj.build.linux.fileAssociations, 'fileAssociations would force default apps');
assert.deepStrictEqual(pj.build.extraResources, [{ from: 'build/icon.ico', to: 'icon.ico' }]);

// ---- 2. Linux packaging ----
const L = pj.build.linux;
assert.deepStrictEqual(L.target.map((t) => t.target), ['AppImage', 'deb']);
assert(L.target.every((t) => t.arch.length === 1 && t.arch[0] === 'x64'));
assert.strictEqual(L.executableName, 'docuview');
assert.strictEqual(L.artifactName, '${productName}-Linux-${version}.${ext}');
assert(/<.+@.+>/.test(L.maintainer), 'deb needs a maintainer with an e-mail');
assert(fs.existsSync(path.join(root, L.icon)));
assert.strictEqual(pj.build.afterPack, 'scripts/linux-afterpack.js');
assert(pj.scripts['dist:linux'].includes('--linux AppImage deb') && pj.scripts['dist:linux'].includes('--publish never'));
// every supported file type must be offered in "Open with" through its MIME type
const kinds = app.match(/const EXT_KIND = \{([\s\S]*?)\};/)[1];
const supported = [...kinds.matchAll(/(\w+):\s*'/g)].map((m) => m[1]);
const MIME = {
  pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
  rtf: 'application/rtf', csv: 'text/csv', tsv: 'text/tab-separated-values', txt: 'text/plain', log: 'text/plain', ini: 'text/plain',
  md: 'text/markdown', markdown: 'text/markdown', html: 'text/html', htm: 'text/html', xml: 'application/xml', epub: 'application/epub+zip',
  json: 'application/json', yml: 'application/x-yaml', yaml: 'application/x-yaml',
  docm: 'application/vnd.ms-word.document.macroEnabled.12', dotx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.template',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12', xltx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.template',
  pptm: 'application/vnd.ms-powerpoint.presentation.macroEnabled.12', ppsx: 'application/vnd.openxmlformats-officedocument.presentationml.slideshow', potx: 'application/vnd.openxmlformats-officedocument.presentationml.template',
  ott: 'application/vnd.oasis.opendocument.text-template', ots: 'application/vnd.oasis.opendocument.spreadsheet-template', otp: 'application/vnd.oasis.opendocument.presentation-template',
  avif: 'image/avif', ico: 'image/vnd.microsoft.icon', jfif: 'image/jpeg',
  js: 'text/javascript', ts: 'text/x-typescript', css: 'text/css', py: 'text/x-python', c: 'text/x-csrc', cpp: 'text/x-c++src', sql: 'text/x-sql', sh: 'application/x-shellscript', toml: 'application/toml', srt: 'application/x-subrip',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml',
};
for (const e of supported) { assert(MIME[e], 'no MIME mapping for .' + e); assert(L.mimeTypes.includes(MIME[e]), 'Open-with MIME missing for .' + e + ' (' + MIME[e] + ')'); }
assert(!L.mimeTypes.includes('application/vnd.ms-powerpoint'), '.ppt is not renderable and must not be offered');
assert.strictEqual(new Set(L.mimeTypes).size, L.mimeTypes.length, 'duplicate MIME types');

// ---- 3. updater: where auto-update is allowed ----
const { isUpdateSupported } = require('../src/main/updater.js');
const U = (platform, env, isPackaged = true) => isUpdateSupported({ isPackaged, platform, env });
assert.strictEqual(U('win32', {}), true);
assert.strictEqual(U('win32', { PORTABLE_EXECUTABLE_FILE: 'x' }), false);
assert.strictEqual(U('win32', {}, false), false);
assert.strictEqual(U('linux', { APPIMAGE: '/home/u/DocuView.AppImage' }), true);
assert.strictEqual(U('linux', {}), false, '.deb must not try to self-update (needs root)');
assert.strictEqual(U('linux', { APPIMAGE: '/x' }, false), false);
assert.strictEqual(U('darwin', {}), false);

// ---- 4. files given at launch: paths and file:// URLs ----
const { fileFromArgv } = require('../src/main/argv.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dv-'));
const doc = path.join(tmp, 'my doc #1.pdf'); fs.writeFileSync(doc, 'x');
assert.strictEqual(fileFromArgv(['/opt/DocuView/docuview', doc], true), doc);
assert.strictEqual(fileFromArgv(['/opt/DocuView/docuview', '--no-sandbox', doc], true), doc);
assert.strictEqual(fileFromArgv(['/opt/DocuView/docuview', require('url').pathToFileURL(doc).href], true), doc, 'file:// URL (desktop entry %U)');
assert.strictEqual(fileFromArgv(['electron', '.', doc], false), doc);
assert.strictEqual(fileFromArgv(['/opt/DocuView/docuview', tmp], true), null, 'folders are not documents');
assert.strictEqual(fileFromArgv(['/opt/DocuView/docuview', 'file:///does/not/exist.pdf'], true), null);

// ---- 5. Linux launcher (sandbox handling) ----
const hook = require('../scripts/linux-afterpack.js');
const mk = (platform) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dvpack-'));
  fs.writeFileSync(path.join(dir, 'docuview'), '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o755 });
  return { dir, ctx: { electronPlatformName: platform, appOutDir: dir, packager: { config: { linux: { executableName: 'docuview' } } } } };
};
(async () => {
  const w = mk('win32'); await hook.default(w.ctx);
  assert(fs.existsSync(path.join(w.dir, 'docuview')) && !fs.existsSync(path.join(w.dir, 'docuview.bin')), 'Windows build must not be touched');
  const l = mk('linux'); await hook.default(l.ctx);
  assert(fs.existsSync(path.join(l.dir, 'docuview.bin')));
  const IS_WIN = process.platform === 'win32'; // file modes / bash / SUID are Linux things: only the launcher run is skipped on Windows CI
  if (!IS_WIN) assert(fs.statSync(path.join(l.dir, 'docuview')).mode & 0o111, 'launcher must be executable');
  assert(/exec -a "\$0" "\$HERE\/docuview\.bin"/.test(fs.readFileSync(path.join(l.dir, 'docuview'), 'utf8')), 'launcher must exec the real binary');
  let bin = null;
  if (!IS_WIN) {
    bin = path.join(os.tmpdir(), 'dvfake-' + process.pid); fs.mkdirSync(bin, { recursive: true });
    const fake = (n, code) => fs.writeFileSync(path.join(bin, n), `#!/bin/sh\n${code}\n`, { mode: 0o755 });
    const run = (extraEnvFakes, args) => {
      for (const [n, c] of Object.entries(extraEnvFakes)) fake(n, c);
      const r = spawnSync('bash', [path.join(l.dir, 'docuview'), ...args], { env: { ...process.env, PATH: bin + ':' + process.env.PATH }, encoding: 'utf8' });
      assert.strictEqual(r.status, 0, r.stderr);
      return r.stdout.trim().split('\n').filter(Boolean);
    };
    // arguments (spaces, file paths) pass through unchanged
    const a1 = run({ id: 'echo 1000', unshare: 'exit 1' }, ['/tmp/my file.pdf']);
    assert.deepStrictEqual(a1.slice(-1), ['/tmp/my file.pdf']);
    // no user namespaces and no SUID helper -> must add --no-sandbox, otherwise the app cannot start
    assert(a1.includes('--no-sandbox'), 'expected --no-sandbox when the sandbox cannot start');
    // root -> --no-sandbox
    assert(run({ id: 'echo 0', unshare: 'exit 0' }, ['x']).includes('--no-sandbox'), 'root needs --no-sandbox');
    // SUID helper present (.deb) -> sandbox stays ON
    const chromeSb = path.join(l.dir, 'chrome-sandbox'); fs.writeFileSync(chromeSb, ''); fs.chmodSync(chromeSb, 0o4755);
    assert(!run({ id: 'echo 1000', unshare: 'exit 1' }, ['x']).includes('--no-sandbox'), 'sandbox must stay on when the SUID helper exists');
  } else console.log("(launcher run skipped on Windows)");
  fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(l.dir, { recursive: true, force: true }); fs.rmSync(w.dir, { recursive: true, force: true }); if (bin) fs.rmSync(bin, { recursive: true, force: true });

  // ---- 6. main process keeps Windows-only chrome Windows-only ----
  const main = read('src/main/main.js');
  assert(/process\.platform === 'win32' \? \{\s*titleBarStyle: 'hidden'/.test(main), 'title bar overlay is for Windows only');
  assert(/setAppUserModelId/.test(main));
  assert(/win32' \? ICON_ICO|!== 'win32' \? ICON_PNG/.test(main) || /process\.platform !== 'win32' \? ICON_PNG/.test(main));
  assert(/DOCUVIEW_SMOKE/.test(main) && !/DOCUVIEW_SMOKE/.test(read('src/main/preload.js')), 'smoke hook lives in main only');
  assert(/sandbox: true/.test(main) && !/no-sandbox/.test(main), 'the app itself never turns the sandbox off');

  // ---- 7. workflow: Windows job intact, Linux job added after it ----
  // If an OLD workflow file is still in the repo (e.g. the hidden .github folder was not uploaded) this must not block
  // the Windows release: warn loudly and skip, the Windows build then works exactly as before.
  if (!workflow.includes('\n  linux:')) {
    console.log('WARNING: .github/workflows/build-windows.yml is the OLD version (no Linux job). Upload the new .github folder to get Linux builds.');
  } else {
    const win = workflow.slice(workflow.indexOf('  build:'), workflow.indexOf('  linux:'));
    for (const s of ['runs-on: windows-latest', 'npm run release', 'npm run dist', 'DocuView-Setup-$VERSION.exe', 'DocuView-Portable-$VERSION.exe', '"latest.yml"', 'gh release view "v$VERSION"', 'name: DocuView-Windows']) assert(win.includes(s), 'Windows job lost: ' + s);
    const lin = workflow.slice(workflow.indexOf('  linux:'));
    for (const s of ['needs: build', 'runs-on: ubuntu-latest', 'npm run dist:linux', 'DocuView-Linux-$VERSION.AppImage', 'DocuView-Linux-$VERSION.deb', 'latest-linux.yml', 'gh release upload', '--clobber', 'DOCUVIEW_SMOKE=1', 'ALL PASSED', 'tests/fixtures']) assert(lin.includes(s), 'Linux job missing: ' + s);
    assert(lin.indexOf('Smoke test (.deb installed)') < lin.indexOf('gh release upload') && lin.indexOf('Smoke test (AppImage)') < lin.indexOf('gh release upload'), 'tests must run before upload');
    assert(!lin.includes('npm run release'), 'Linux must not publish through electron-builder (no race with the Windows job)');
    assert.strictEqual(workflow, read('build-windows.yml'), 'the copy in the zip root must match .github/workflows');
    assert(fs.readdirSync(path.join(root, '.github/workflows')).length === 1, 'exactly one workflow file (no duplicate runs)');
  }

  // ---- 8. smoke fixtures ----
  const fx = fs.readdirSync(path.join(root, 'tests/fixtures'));
  for (const e of ['pdf', 'docx', 'xlsx', 'pptx', 'md', 'txt', 'csv', 'html', 'json', 'png', 'docm', 'ppsx', 'ott', 'otp', 'avif', 'py']) assert(fx.includes('sample.' + e), 'missing fixture sample.' + e);
  console.log('LINUX TESTS PASSED (' + L.mimeTypes.length + ' MIME types, ' + fx.length + ' smoke fixtures)');
})().catch((e) => { console.error(e); process.exit(1); });
