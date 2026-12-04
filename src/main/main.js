const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

const ROOT = path.join(__dirname, '..', 'renderer');
const EXTS = [
  'pdf', 'docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'txt', 'rtf', 'odt', 'ods', 'odp', 'csv', 'tsv',
  'md', 'markdown', 'html', 'htm', 'xml', 'epub', 'json', 'log', 'ini', 'yml', 'yaml',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg',
];
const MAX_BYTES = 600 * 1024 * 1024;

let win = null;

function fileFromArgv(argv) {
  const args = argv.slice(app.isPackaged ? 1 : 2);
  return args.find((a) => !a.startsWith('-') && fs.existsSync(a) && fs.statSync(a).isFile()) || null;
}

const recentFile = () => path.join(app.getPath('userData'), 'recent.json');
function readRecent() {
  try { return JSON.parse(fs.readFileSync(recentFile(), 'utf8')); } catch { return []; }
}
function writeRecent(list) {
  try { fs.writeFileSync(recentFile(), JSON.stringify(list.slice(0, 30))); } catch { /* ignore */ }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 760, minHeight: 520,
    show: false,
    backgroundColor: '#f7f7f7',
    title: 'DocuView',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#f7f7f7', symbolColor: '#1b1b1b', height: 48 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  Menu_off();
  win.once('ready-to-show', () => win.show());
  win.loadURL('app://local/index.html');
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('enter-full-screen', () => win.webContents.send('fullscreen-changed', true));
  win.on('leave-full-screen', () => win.webContents.send('fullscreen-changed', false));
  win.webContents.on('found-in-page', (_e, r) =>
    win.webContents.send('find:result', { active: r.activeMatchOrdinal, total: r.matches }));
  win.on('closed', () => { win = null; });
}

function Menu_off() {
  const { Menu } = require('electron');
  Menu.setApplicationMenu(null); // no default menu bar: lighter, cleaner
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
    protocol.handle('app', (req) => {
      const url = new URL(req.url);
      const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
      const full = path.normalize(path.join(ROOT, rel));
      if (!full.startsWith(ROOT)) return new Response('Forbidden', { status: 403 });
      return net.fetch(pathToFileURL(full).toString());
    });
    createWindow();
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
      { name: 'Word', extensions: ['docx', 'doc'] },
      { name: 'Excel / CSV', extensions: ['xlsx', 'xls', 'ods', 'csv', 'tsv'] },
      { name: 'PowerPoint', extensions: ['pptx', 'ppt', 'odp'] },
      { name: 'Text / Markdown / Web', extensions: ['txt', 'md', 'html', 'htm', 'xml', 'rtf', 'json'] },
      { name: 'E-books', extensions: ['epub'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('file:read', async (_e, p) => {
  if (typeof p !== 'string') throw new Error('Invalid path');
  let st;
  try { st = await fs.promises.stat(p); } catch { throw new Error('NOT_FOUND'); }
  if (!st.isFile()) throw new Error('NOT_FOUND');
  if (st.size > MAX_BYTES) throw new Error('TOO_LARGE');
  const data = await fs.promises.readFile(p);
  return {
    path: p,
    name: path.basename(p),
    ext: path.extname(p).slice(1).toLowerCase(),
    size: st.size,
    data,
  };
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
ipcMain.on('theme:set', (_e, color, symbol) => {
  if (win && process.platform === 'win32') {
    try { win.setTitleBarOverlay({ color, symbolColor: symbol, height: 48 }); } catch { /* ignore */ }
  }
});
ipcMain.on('find:start', (_e, text, opts) => {
  if (win && text) win.webContents.findInPage(text, { forward: opts.forward !== false, findNext: !!opts.findNext, matchCase: false });
});
ipcMain.on('find:stop', () => { if (win) win.webContents.stopFindInPage('clearSelection'); });
ipcMain.on('open-external', (_e, url) => {
  try {
    const u = new URL(url);
    if (['http:', 'https:', 'mailto:'].includes(u.protocol)) shell.openExternal(u.toString());
  } catch { /* ignore */ }
});
