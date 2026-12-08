<div align="center">

<img src="docs/icon.png" width="112" alt="DocuView logo">

# DocuView

**A fast, lightweight and modern document viewer for Windows.**
Open PDF, Word, Excel, PowerPoint, EPUB, Markdown, images and more — all locally, nothing is uploaded.

[![Download](https://img.shields.io/badge/Download-latest%20release-0b57d0?style=for-the-badge)](https://github.com/Tombytee/DocuView/releases/latest)
[![Website](https://img.shields.io/badge/Website-tombytee.github.io%2FDocuView-1e8e3e?style=for-the-badge)](https://tombytee.github.io/DocuView/)
[![License: MIT](https://img.shields.io/badge/License-MIT-5f6368?style=for-the-badge)](#license)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%7C%2011-0b57d0?style=for-the-badge)](https://github.com/Tombytee/DocuView/releases/latest)
[![Electron](https://img.shields.io/badge/Built%20with-Electron%2033-47848f?style=for-the-badge)](https://www.electronjs.org/)
[![Support](https://img.shields.io/badge/Support-via%20UPI-e0457b?style=for-the-badge)](https://tombytee.github.io/DocuView/#support)

<br>

<img src="docs/screenshots/home-light.png" width="860" alt="DocuView home screen">

</div>

## ✨ Highlights

- **Many formats, one app** — PDF, DOCX/DOC, XLSX/XLS/CSV, PPTX, ODT/ODS/ODP, RTF, EPUB, Markdown, HTML, text/JSON/XML and images.
- **Reading tools** — zoom, fit width/page, page navigation, rotate, search, full-screen reading mode, right-click menu.
- **Material 3 design** — clean flat UI with light and dark themes and theme-matched text selection.
- **Fast on low-end PCs** — engines load only when needed, pages render lazily, and a low-end mode switches animations off.
- **Private by design** — sandboxed renderer, strict Content-Security-Policy, scripts and external images in documents are blocked.
- **Automatic updates** — new versions download silently in the background and install when you close the app. No popups.
- **Windows integration** — appears in *Open with* for every supported format. DocuView never sets itself as the default app.

<table>
<tr>
<td><img src="docs/screenshots/document-dark.png" alt="Dark theme document"></td>
<td><img src="docs/screenshots/spreadsheet-dark.png" alt="Spreadsheet with search"></td>
</tr>
</table>

## ⬇️ Download and install

1. Open the [**latest release**](https://github.com/Tombytee/DocuView/releases/latest).
2. Download **`DocuView-Setup-x.y.z.exe`** (recommended — supports automatic updates and *Open with*) and run it.
   Or download **`DocuView-Portable-x.y.z.exe`** to run without installing (no auto-update).
3. Windows SmartScreen may warn because the app is not code-signed yet: click **More info → Run anyway**.

To make DocuView your default app for a type: right-click a file → **Open with → Choose another app → DocuView → Always**.

## 📄 Supported formats

| Format | Notes |
|---|---|
| PDF | Lazy page rendering, text layer, search, password prompt |
| DOCX | Pages, tables, images, headers/footers (complex layouts may differ from Word) |
| DOC (legacy) | Text only |
| XLSX, XLS, ODS, CSV, TSV | Sheets, merged cells, column widths, progressive rows (no charts) |
| PPTX, ODP | Slides (simplified reader as fallback). Legacy `.ppt` is not supported — save as `.pptx` |
| ODT, RTF | Approximate text, styles, lists, tables |
| EPUB | Continuous scroll, chapters, whole-book search (no DRM) |
| Markdown, HTML | Sanitised / sandboxed, scripts blocked |
| TXT, LOG, INI, JSON, YAML, XML | Plain text with XML syntax colouring |
| PNG, JPG, GIF, WEBP, BMP, SVG | Zoom and rotate |

<details>
<summary><b>⌨️ Keyboard shortcuts</b></summary>

`Ctrl+O` open · `Ctrl+F` find · `F3` / `Shift+F3` next / previous match · `Ctrl +/-` zoom · `Ctrl+0` fit width · `Ctrl+9` fit page ·
`Ctrl+1` actual size · `Ctrl+↑/↓` page · `Ctrl+G` go to page · `Ctrl+R` / `Ctrl+Shift+R` rotate · `F11` full screen ·
`Ctrl+Shift+D` dark/light · `Ctrl+A` select all · `Ctrl+W` close · `Ctrl+,` settings
</details>

## 🛠️ Build from source

Needs Node.js 20 on Windows (only to build; users need nothing).

```bash
npm install
npm start        # run in development
npm test         # unit tests
npm run dist     # dist/DocuView-Setup-x.y.z.exe and dist/DocuView-Portable-x.y.z.exe
```

No Windows PC? Push to GitHub — the **Build and release** workflow builds on `windows-latest` and publishes a Release automatically when the version in `package.json` is new. See [RELEASING.md](RELEASING.md).

<details>
<summary><b>Project layout</b></summary>

```
src/main/       Electron main process (window, file dialog, recent list, auto-updater)
src/renderer/   UI (index.html, css/, js/app.js)
  js/viewers/   one module per format family
  js/lib/       RTF/ODF converters, CSV parser, spreadsheet grid, slide reader
build/          icons and the Windows installer script (Open with registration)
scripts/        copies browser libraries from node_modules at build time
tests/          logic, updater and Windows-association tests
```
</details>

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

MIT © Subham Kumar Prusty
