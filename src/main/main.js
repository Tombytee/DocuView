const os = require('os');
const { app, BrowserWindow, ipcMain, dialog, protocol, shell, Menu, nativeImage, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

// Low-end detection: <= 6 GB RAM or <= 2 CPU threads -> lighter rendering and Chromium low-end mode.
const LOW_END = os.totalmem() <= 6 * 1024 ** 3 || os.cpus().length <= 2;
if (LOW_END) app.commandLine.appendSwitch('enable-low-end-device-mode');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

// Lets Windows group taskbar buttons / show the right icon and name in the Start menu.
app.setAppUserModelId('com.subham.docuview');

const ROOT = path.join(__dirname, '..', 'renderer');
// Window/taskbar icon: the multi-size .ico (crisp at every DPI); falls back to the PNG.
const ICON_ICO = app.isPackaged ? path.join(process.resourcesPath, 'icon.ico') : path.join(__dirname, '..', '..', 'build', 'icon.ico');
const ICON_PNG = path.join(__dirname, 'icon.png');
// Windows uses the multi-size .ico; Linux window managers want the PNG (an .ico is not reliably supported there).
const ICON = process.platform !== 'win32' ? ICON_PNG : (fs.existsSync(ICON_ICO) ? ICON_ICO : ICON_PNG);
const EXTS = [
  'pdf', 'docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'txt', 'rtf', 'odt', 'ods', 'odp', 'csv', 'tsv',
  'md', 'markdown', 'html', 'htm', 'xml', 'epub', 'json', 'log', 'ini', 'yml', 'yaml',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg',
  'docm', 'dotx', 'xlsm', 'xltx', 'pptm', 'ppsx', 'potx', 'ott', 'ots', 'otp',
  'avif', 'ico', 'jfif',
  'js', 'ts', 'css', 'py', 'c', 'cpp', 'sql', 'sh', 'toml', 'srt',
];
const MAX_BYTES = 600 * 1024 * 1024;
const THEMES = {
  light: { bg: '#f8f9ff', bar: '#f8f9ff', symbol: '#191c20' },
  dark: { bg: '#202124', bar: '#202124', symbol: '#e8eaed' },
};
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

let win = null;

const userFile = (n) => path.join(app.getPath('userData'), n);
function readJson(name, fallback) {
  try { return JSON.parse(fs.readFileSync(userFile(name), 'utf8')); } catch { return fallback; }
}
function writeJson(name, data) {
  try { fs.mkdirSync(app.getPath('userData'), { recursive: true }); fs.writeFileSync(userFile(name), JSON.stringify(data)); } catch { /* ignore */ }
}
const readRecent = () => readJson('recent.json', []);
const writeRecent = (l) => writeJson('recent.json', l.slice(0, 30));

// ---------- automatic updates (installed build only; portable/dev builds report "unsupported") ----------
const { createUpdater, isUpdateSupported } = require('./updater');
function updateLog(msg) {
  try {
    const f = userFile('update.log');
    if (fs.existsSync(f) && fs.statSync(f).size > 200 * 1024) fs.writeFileSync(f, '');
    fs.appendFileSync(f, `${new Date().toISOString()} ${msg}\n`);
  } catch { /* ignore */ }
}
const updater = createUpdater({
  app, ipcMain,
  getWindow: () => win,
  readJson, writeJson,
  supported: isUpdateSupported({ isPackaged: app.isPackaged, platform: process.platform, env: process.env }),
  announce: app.isPackaged,
  loadAutoUpdater: () => require('electron-updater').autoUpdater, // loaded lazily: no startup cost
  log: updateLog,
});

const { fileFromArgv: findFile } = require('./argv');
const fileFromArgv = (argv) => findFile(argv, app.isPackaged);

function createWindow() {
  const theme = THEMES[readJson('theme.json', { t: 'light' }).t] || THEMES.light;
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 760, minHeight: 520,
    show: true, // show the window frame instantly (themed background) instead of waiting for the first paint
    backgroundColor: theme.bg,
    title: 'DocuView',
    icon: nativeImage.createFromPath(ICON),
    // Windows: our own title bar with the system caption buttons on top of it.
    // Linux: the normal system window frame (works the same on every desktop, X11 and Wayland).
    ...(process.platform === 'win32' ? {
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: theme.bar, symbolColor: theme.symbol, height: 48 },
    } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: true,
      additionalArguments: [`--docuview-low-end=${LOW_END ? 1 : 0}`, `--docuview-version=${app.getVersion()}`],
      v8CacheOptions: 'bypassHeatCheck', // cache compiled JS from the first run -> faster next start
    },
  });
  win.webContents.once('did-finish-load', () => updater.announceIfUpdated());
  if (process.env.DOCUVIEW_SMOKE) win.webContents.once('did-finish-load', () => require('./smoke').run(win, app));
  win.loadURL('app://local/index.html');
  win.webContents.on('context-menu', (_e, p) => showContextMenu(p));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('render-process-gone', () => { if (win) win.reload(); });
  win.on('enter-full-screen', () => win && win.webContents.send('fullscreen-changed', true));
  win.on('leave-full-screen', () => win && win.webContents.send('fullscreen-changed', false));
  win.webContents.on('found-in-page', (_e, r) =>
    win && win.webContents.send('find:result', { active: r.activeMatchOrdinal, total: r.matches }));
  win.on('closed', () => { win = null; });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const f = fileFromArgv(argv);
    if (f) win.webContents.send('open-path', f);
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null); // no default menu bar: lighter and cleaner
    protocol.handle('app', async (req) => {
      try {
        const url = new URL(req.url);
        const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
        const full = path.normalize(path.join(ROOT, rel));
        if (!full.startsWith(ROOT)) return new Response('Forbidden', { status: 403 });
        const data = await fs.promises.readFile(full); // direct read: faster than net.fetch for many small files
        return new Response(data, { headers: { 'content-type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream' } });
      } catch {
        return new Response('Not found', { status: 404 });
      }
    });
    createWindow();
    updater.start();
  });

  app.on('window-all-closed', () => app.quit());
}

// ---------- IPC ----------
ipcMain.handle('file:initial', () => fileFromArgv(process.argv));

ipcMain.handle('file:dialog', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Open document',
    properties: ['openFile'],
    filters: [
      { name: 'All supported documents', extensions: EXTS },
      { name: 'PDF', extensions: ['pdf'] },
      { name: 'Word', extensions: ['docx', 'docm', 'dotx', 'doc', 'odt', 'ott'] },
      { name: 'Excel / CSV', extensions: ['xlsx', 'xlsm', 'xltx', 'xls', 'ods', 'ots', 'csv', 'tsv'] },
      { name: 'PowerPoint', extensions: ['pptx', 'ppsx', 'pptm', 'potx', 'ppt', 'odp', 'otp'] },
      { name: 'Text / Markdown / Web', extensions: ['txt', 'md', 'markdown', 'html', 'htm', 'xml', 'rtf', 'json', 'srt'] },
      { name: 'Source code / config', extensions: ['js', 'ts', 'css', 'py', 'c', 'cpp', 'sql', 'sh', 'toml', 'yml', 'yaml', 'ini', 'log'] },
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'jfif', 'gif', 'webp', 'avif', 'bmp', 'ico', 'svg'] },
      { name: 'E-books', extensions: ['epub'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('file:read', async (_e, p) => {
  if (typeof p !== 'string' || !p) throw new Error('NOT_FOUND');
  let st;
  try { st = await fs.promises.stat(p); } catch { throw new Error('NOT_FOUND'); }
  if (!st.isFile()) throw new Error('NOT_FOUND');
  if (st.size > MAX_BYTES) throw new Error('TOO_LARGE');
  const data = await fs.promises.readFile(p);
  return { path: p, name: path.basename(p), ext: path.extname(p).slice(1).toLowerCase(), size: st.size, data };
});

ipcMain.handle('file:readdoc', async (_e, p) => {
  const WordExtractor = require('word-extractor');
  const doc = await new WordExtractor().extract(p);
  return { text: [doc.getBody(), doc.getFootnotes && doc.getFootnotes()].filter(Boolean).join('\n\n') };
});

ipcMain.handle('recent:get', () => readRecent());
ipcMain.handle('recent:add', (_e, entry) => {
  const list = readRecent().filter((r) => r.path !== entry.path);
  list.unshift({ ...entry, openedAt: Date.now() });
  writeRecent(list);
  return list;
});
ipcMain.handle('recent:remove', (_e, p) => { const l = readRecent().filter((r) => r.path !== p); writeRecent(l); return l; });
ipcMain.handle('recent:clear', () => { writeRecent([]); return []; });

ipcMain.on('win:fullscreen', (_e, on) => { if (win) win.setFullScreen(!!on); });
ipcMain.on('theme:set', (_e, mode) => {
  const t = THEMES[mode] ? mode : 'light';
  writeJson('theme.json', { t });
  if (!win) return;
  win.setBackgroundColor(THEMES[t].bg);
  if (process.platform === 'win32') {
    try { win.setTitleBarOverlay({ color: THEMES[t].bar, symbolColor: THEMES[t].symbol, height: 48 }); } catch { /* ignore */ }
  }
});
ipcMain.on('find:start', (_e, text, opts) => {
  if (win && text) win.webContents.findInPage(text, { forward: opts.forward !== false, findNext: !!opts.findNext, matchCase: false });
});
ipcMain.on('find:stop', () => { if (win) win.webContents.stopFindInPage('clearSelection'); });
// ---------- right-click menu (native, works inside documents and embedded frames) ----------
let docOpen = false;
ipcMain.on('ctx:doc', (_e, v) => { docOpen = !!v; });
function showContextMenu(p) {
  if (!win) return;
  const sendCmd = (cmd) => win && win.webContents.send('menu:cmd', cmd);
  const sel = (p.selectionText || '').trim();
  const t = [];
  if (p.isEditable) {
    const f = p.editFlags || {};
    t.push({ role: 'cut', enabled: !!f.canCut }, { role: 'copy', enabled: !!f.canCopy }, { role: 'paste', enabled: !!f.canPaste },
      { type: 'separator' }, { role: 'selectAll' });
  } else {
    let link = '';
    try { const u = new URL(p.linkURL || ''); if (['http:', 'https:', 'mailto:'].includes(u.protocol)) link = u.toString(); } catch { /* none */ }
    if (link) {
      t.push({ label: 'Open link in browser', click: () => shell.openExternal(link) },
        { label: 'Copy link address', click: () => clipboard.writeText(link) }, { type: 'separator' });
    }
    if (sel || docOpen) t.push({ label: 'Copy', accelerator: 'Ctrl+C', registerAccelerator: false, enabled: !!sel, click: () => clipboard.writeText(sel) });
    if (docOpen && p.mediaType === 'image') t.push({ label: 'Copy image', click: () => win && win.webContents.copyImageAt(p.x, p.y) });
    if (docOpen) {
      t.push({ label: 'Select all', accelerator: 'Ctrl+A', registerAccelerator: false, click: () => {
        const inner = p.frame && win && p.frame !== win.webContents.mainFrame;
        if (inner) p.frame.executeJavaScript('document.getSelection().selectAllChildren(document.body)').catch(() => {});
        else sendCmd('selectAll');
      } });
      t.push({ type: 'separator' },
        { label: 'Find in document', accelerator: 'Ctrl+F', registerAccelerator: false, click: () => sendCmd('find') },
        { type: 'separator' },
        { label: 'Zoom in', accelerator: 'Ctrl+Plus', registerAccelerator: false, click: () => sendCmd('zoomIn') },
        { label: 'Zoom out', accelerator: 'Ctrl+-', registerAccelerator: false, click: () => sendCmd('zoomOut') },
        { label: 'Fit width', accelerator: 'Ctrl+0', registerAccelerator: false, click: () => sendCmd('fitWidth') });
    }
  }
  if (!t.length) return;
  try { Menu.buildFromTemplate(t).popup({ window: win }); } catch (err) {
    // never let a menu problem break the app: retry without keyboard hints
    try { Menu.buildFromTemplate(t.map(({ accelerator, registerAccelerator, ...rest }) => rest)).popup({ window: win }); } catch { /* ignore */ }
  }
}

// The only text the UI may place on the clipboard through this channel is the donation UPI ID.
const UPI_ID = 'subhamkumarprusty582-1@okicici';
ipcMain.handle('clipboard:write', (_e, text) => {
  if (text !== UPI_ID) return false;
  clipboard.writeText(UPI_ID);
  return true;
});
// ---- feedback: diagnostics, opening the pre-filled GitHub issue, and a copy fallback
const ISSUE_BASE = 'https://github.com/Tombytee/DocuView/issues/new';
ipcMain.handle('feedback:diag', () => {
  let install = 'Development';
  if (app.isPackaged) {
    if (process.platform === 'win32') install = process.env.PORTABLE_EXECUTABLE_FILE ? 'Portable' : 'Installer';
    else install = process.env.APPIMAGE ? 'AppImage' : '.deb package';
  }
  return {
    version: app.getVersion(), install, arch: process.arch, os: `${os.type()} ${os.release()}`,
    electron: process.versions.electron, chrome: process.versions.chrome, language: app.getLocale(), lowEnd: LOW_END,
  };
});
// Only a "new issue" page of this repository can be opened through this channel.
ipcMain.handle('feedback:open', async (_e, url) => {
  if (typeof url !== 'string' || url.length > 8000 || !url.startsWith(ISSUE_BASE + '?')) return false;
  try { await shell.openExternal(url); return true; } catch { return false; }
});
// Email option: only a mail to the developer, either a mailto: link or a Gmail compose page.
const MAIL_TO = 'aiwebnix@gmail.com';
const GMAIL_BASE = 'https://mail.google.com/mail/?view=cm&fs=1';
ipcMain.handle('feedback:mail', async (_e, url) => {
  const okMail = typeof url === 'string' && url.length <= 2100 && url.startsWith(`mailto:${MAIL_TO}?`);
  const okGmail = typeof url === 'string' && url.length <= 6200 && url.startsWith(`${GMAIL_BASE}&to=${encodeURIComponent(MAIL_TO)}&`);
  if (!okMail && !okGmail) return false;
  try { await shell.openExternal(url); return true; } catch { return false; }
});
ipcMain.handle('feedback:copy', (_e, text) => {
  if (typeof text !== 'string' || !text || text.length > 30000) return false;
  clipboard.writeText(text);
  return true;
});
ipcMain.on('open-external', (_e, url) => {
  try {
    const u = new URL(url);
    if (['http:', 'https:', 'mailto:'].includes(u.protocol)) shell.openExternal(u.toString());
  } catch { /* ignore */ }
});
