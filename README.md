<div align="center">

<img src="docs/icon.png" width="112" alt="DocuView logo">

# DocuView

**A fast, lightweight and modern document viewer for Windows and Linux.**
Open PDF, Word, Excel, PowerPoint, EPUB, Markdown, images and more — all locally, nothing is uploaded.

[![Download](https://img.shields.io/badge/Download-latest%20release-0b57d0?style=for-the-badge)](https://github.com/Tombytee/DocuView/releases/latest)
[![Website](https://img.shields.io/badge/Website-tombytee.github.io%2FDocuView-1e8e3e?style=for-the-badge)](https://tombytee.github.io/DocuView/)
[![License: MIT](https://img.shields.io/badge/License-MIT-5f6368?style=for-the-badge)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20Linux-0b57d0?style=for-the-badge)](https://github.com/Tombytee/DocuView/releases/latest)
[![Electron](https://img.shields.io/badge/Built%20with-Electron%2033-47848f?style=for-the-badge)](https://www.electronjs.org/)
[![Support](https://img.shields.io/badge/Support-via%20UPI-e0457b?style=for-the-badge)](https://tombytee.github.io/DocuView/#support)

<br>

<img src="docs/screenshots/home-light.png" width="860" alt="DocuView home screen">

</div>

## ✨ Highlights

- **54 file types, one app** — PDF, Word, Excel, PowerPoint (incl. slide shows and templates), OpenDocument, RTF, EPUB, Markdown, HTML, CSV, text/JSON/YAML/XML, source code and images.
- **Reading tools** — zoom, fit width/page, page navigation, rotate, search, full-screen reading mode, right-click menu. Text, code, tables and pictures always stay on the page: long lines wrap or the page widens, and nothing runs out of the paper.
- **Continue where you left off** — DocuView remembers the page (or position) and zoom of each document and takes you back there when you open it again. Turn it off or forget everything in Settings.
- **Pin and search your files** — pin the documents you use most so they stay at the top of Home and Recent, and search your recent files by name or folder.
- **Command palette** — press `Ctrl+K`, type what you want ("dark", "rotate", a file name) and press Enter. **Document details** (`Ctrl+I`) shows type, size, pages and location.
- **Winter effects ❄️** — a soft snowfall drifts along the top of the window (real six-armed snowflakes, out-of-focus flakes up close, a gentle breeze, and a faint icy glow at the top edge). The **Browse files** button wears ice: frost on its edges, a little snow cap and glossy icicles. Click it and the ice cracks and shatters into flying shards, snow clumps and sparkles, then freezes over again. On by default; switch it off with the snowflake button in the sidebar (or in Settings). It rests while you read a document, stops when the window is hidden, and shows only still frost when your system asks for reduced motion or on low-end PCs.
- **Material 3 design** — clean flat UI with light and dark themes and theme-matched text selection.
- **Fast on low-end PCs** — engines load only when needed, pages render lazily, and a low-end mode switches animations off.
- **Private by design** — sandboxed renderer, strict Content-Security-Policy, scripts and external images in documents are blocked.
- **Automatic updates** — new versions download silently in the background. When one is ready, press **Install update** in Settings, or it installs by itself when you close the app. No popups.
- **System integration** — appears in *Open with* for every supported format on Windows and Linux. DocuView never sets itself as the default app.

<table>
<tr>
<td><img src="docs/screenshots/document-dark.png" alt="Dark theme document"></td>
<td><img src="docs/screenshots/spreadsheet-dark.png" alt="Spreadsheet with search"></td>
</tr>
</table>

## ⬇️ Download and install

Open the [**latest release**](https://github.com/Tombytee/DocuView/releases/latest) and pick your system:

### 🪟 Windows 10 / 11
1. Download **`DocuView-Setup-x.y.z.exe`** (recommended — supports automatic updates and *Open with*) and run it.
   Or download **`DocuView-Portable-x.y.z.exe`** to run without installing (no auto-update).
2. Windows SmartScreen may warn because the app is not code-signed yet: click **More info → Run anyway**.

### 🐧 Linux (64-bit)
| File | For | How |
|---|---|---|
| **`DocuView-Linux-x.y.z.AppImage`** (recommended) | Most distributions | Right-click → *Properties* → *Allow executing as program* (or `chmod +x DocuView-Linux-*.AppImage`), then double-click. **Updates itself.** |
| **`DocuView-Linux-x.y.z.deb`** | Ubuntu, Debian, Linux Mint | `sudo apt install ./DocuView-Linux-x.y.z.deb`. Adds DocuView to your app menu and *Open with*. Download new versions by hand. |

> The AppImage needs FUSE 2 on some systems (`sudo apt install libfuse2` on Ubuntu 22.04+; the package is `libfuse2t64` on Ubuntu 24.04). Or run it with `--appimage-extract-and-run`.

To make DocuView your default app for a type: right-click a file → **Open with → Choose another app → DocuView → Always**.

## 📄 Supported formats

**54 file types.** Everything is shown read-only. Macros and scripts are never run.

| Format | Notes |
|---|---|
| PDF | Lazy page rendering, text layer, search, password prompt |
| DOCX, DOCM, DOTX | Pages, tables, images, headers/footers (complex layouts may differ from Word) |
| DOC (legacy) | Text only |
| XLSX, XLSM, XLTX, XLS, ODS, OTS, CSV, TSV | Sheets, merged cells, column widths, progressive rows (no charts) |
| PPTX, PPSX, PPTM, POTX, ODP, OTP | Slides and slide shows (simplified reader as fallback). Legacy `.ppt` is not supported — save as `.pptx` |
| ODT, OTT, RTF | Approximate text, styles, lists, tables |
| EPUB | Continuous scroll, chapters, whole-book search (no DRM) |
| Markdown, HTML | Sanitised / sandboxed, scripts blocked |
| TXT, LOG, INI, JSON, YAML, TOML, XML, SRT | Plain text; JSON is pretty-printed; XML, YAML, TOML and INI are colour-coded |
| JS, TS, CSS, PY, C, CPP, SQL, SH | Syntax colouring for reading code (never executed) |
| PNG, JPG, JFIF, GIF, WEBP, AVIF, BMP, ICO, SVG | Zoom and rotate |

<details>
<summary><b>⌨️ Keyboard shortcuts</b></summary>

`Ctrl+O` open · `Ctrl+K` command palette · `Ctrl+I` document details · `Ctrl+F` find · `F3` / `Shift+F3` next / previous match · `Ctrl +/-` zoom · `Ctrl+0` fit width · `Ctrl+9` fit page ·
`Ctrl+1` actual size · `Ctrl+↑/↓` page · `Ctrl+G` go to page · `Ctrl+R` / `Ctrl+Shift+R` rotate · `F11` full screen ·
`Ctrl+Shift+D` dark/light · `Ctrl+A` select all · `Ctrl+W` close · `Ctrl+,` settings
</details>

## 🛠️ Build from source

Needs Node.js 20 (only to build; users need nothing). Windows packages are built on Windows, Linux packages on Linux.

```bash
npm install
npm start        # run in development
npm test         # unit tests
npm run dist     # (on Windows) dist/DocuView-Setup-x.y.z.exe and dist/DocuView-Portable-x.y.z.exe
npm run dist:linux  # (on Linux) dist/DocuView-Linux-x.y.z.AppImage and .deb
```

No Windows or Linux PC? Push to GitHub — the **Build and release** workflow builds on `windows-latest`, then on `ubuntu-latest` (it also opens sample PDF/Word/Excel files in the real Linux app as a test), and publishes everything into one Release when the version in `package.json` is new. See [RELEASING.md](RELEASING.md).

<details>
<summary><b>Project layout</b></summary>

```
src/main/       Electron main process (window, file dialog, recent list, auto-updater)
src/renderer/   UI (index.html, css/, js/app.js)
  js/viewers/   one module per format family
  js/lib/       RTF/ODF converters, CSV parser, spreadsheet grid, slide reader
build/          icons and the Windows installer script (Open with registration)
src/main/smoke.js  CI-only self test used by the Linux build
scripts/        copies browser libraries from node_modules at build time
tests/          logic, updater, feedback, Windows-association and Linux packaging tests (+ fixtures/ for the smoke test)
```
</details>

## 🐞 Feedback and bug reports

Found a bug, have an idea, or a question? Use the built-in form: **Settings → Help & feedback** (or press `F1`). It opens a ready-filled GitHub issue in your browser, and you send it with one click.

- You see exactly what will be sent before it goes. Nothing is sent automatically.
- File names, folders and document contents are never included. Only the app version, your system version and, if you allow it, the type of file (for example `.pdf`).
- If a file will not open, the error screen has a **Report this problem** button.
- **No GitHub account?** Press **Send by email**. It opens your email app with the report filled in, addressed to `aiwebnix@gmail.com`. If you use Gmail in the browser, the next screen has an **Open Gmail** button. You can also message the developer on Instagram or Threads.

## 💖 Support DocuView

DocuView is free, has no ads and never tracks you. If it saves you time, a small tip over UPI helps keep it updated. It is completely optional.

<table>
<tr>
<td width="220" align="center"><img src="docs/assets/upi-qr.png" width="200" alt="UPI QR code to support DocuView"></td>
<td>

**Scan with any UPI app** (Google Pay, PhonePe, Paytm, BHIM and more) or use the UPI ID:

`subhamkumarprusty582-1@okicici`

You choose the amount. Thank you! The same QR code is inside the app under **Settings → Support** and on the [website](https://tombytee.github.io/DocuView/#support).

</td>
</tr>
</table>

## 👨‍💻 Developer

<table>
<tr>
<td width="110" align="center"><img src="docs/developer.webp" width="96" alt="Subham Kumar Prusty"></td>
<td>

**Subham Kumar Prusty** (Tombytee) 🇮🇳
*Vibe-coded with AI, crafted by an independent AI-assisted developer passionate about building useful software.*

[GitHub](https://github.com/Tombytee) · [Instagram](https://www.instagram.com/im.xubhh/) · [Threads](https://www.threads.com/@tombytee) · [YouTube](https://youtube.com/@tom-bytee?si=EruP5ilb7CCxVFnC)

</td>
</tr>
</table>

## License

[MIT](LICENSE) © Subham Kumar Prusty
