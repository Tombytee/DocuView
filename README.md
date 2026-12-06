# DocuView

A lightweight Windows document viewer built with Electron. Everything is rendered locally; nothing is uploaded.

## Build the installer and portable .exe

You need Node.js 18+ (20 recommended) on **Windows**, once, to build. End users need nothing.

```
npm install
npm start          # run in development
npm run dist       # builds dist\DocuView-Setup-1.0.0.exe (installer) and dist\DocuView-Portable-1.0.0.exe
```

No Windows PC? Push this folder to a GitHub repo and run the **Build Windows installer** workflow
(Actions tab → Run workflow). The .exe files appear as a downloadable artifact. Pushing a tag like `v1.0.0` also attaches them to a Release.

The installer is per-user (no admin rights), lets you pick the folder, and registers "Open with" for
PDF, DOCX, XLSX, PPTX, EPUB and MD. Windows may show a SmartScreen warning because the app is not code-signed.

## Formats and how each is rendered

| Format | Engine | Fidelity / limits |
|---|---|---|
| PDF | pdf.js, lazily rendered pages + text layer | High. Password prompt supported. Links/forms are not interactive. Search matches within one text run. |
| DOCX | docx-preview | Good: pages, tables, images, headers/footers. Complex layouts (text boxes, SmartArt) may differ from Word. |
| DOC (legacy) | word-extractor | **Text only**, no formatting. |
| XLSX, XLS, ODS | SheetJS | Values as formatted in the file, merged cells, column widths, multiple sheets, rows loaded progressively. No charts/images/conditional formatting. |
| CSV, TSV | built-in parser | Delimiter auto-detected. |
| PPTX | pptx-preview, falling back to a built-in simplified reader | Fallback shows text, tables, pictures only. |
| ODP | built-in simplified reader | Text, tables, pictures only. |
| PPT (legacy) | not supported | Clear message asks the user to save as .pptx. |
| ODT | built-in converter | Approximate: headings, bold/italic/underline, lists, tables, images; no page layout. |
| RTF | built-in converter | Text styles, colours, alignment, simple tables. No embedded pictures, no multi-byte code pages. |
| TXT, JSON, LOG, XML, YAML | built-in | XML is syntax coloured. Files over 1.5 MB load progressively. |
| Markdown | marked + DOMPurify | GitHub-style; local/remote images are blocked. |
| HTML | sandboxed iframe | Scripts and external resources blocked. |
| EPUB | epub.js | Continuous scroll, chapter navigation, whole-book search. DRM-protected books cannot be opened. |
| PNG, JPG, GIF, WEBP, BMP, SVG | native | Zoom and rotate. |

Unsupported or damaged files show an explanatory message instead of crashing. Unknown extensions that contain text open as plain text.

## Shortcuts
Ctrl+O open · Ctrl+F find · F3 / Shift+F3 next/previous match · Ctrl+± zoom · Ctrl+0 fit width · Ctrl+9 fit page ·
Ctrl+1 actual size · Ctrl+↑/↓ page · Ctrl+G go to page · Ctrl+R / Ctrl+Shift+R rotate · F11 full screen ·
Ctrl+Shift+D dark/light · Ctrl+W close · Ctrl+, settings.

## Layout
```
src/main/       Electron main process (window, file dialog, recent list, legacy .doc extraction)
src/renderer/   UI (index.html, css/, js/app.js) 
  js/viewers/   one module per format family: render(file, viewer, ctx) -> controller
  js/lib/       RTF/ODF converters, CSV parser, spreadsheet grid, slide reader
scripts/        copy-vendor.js copies browser libraries from node_modules at build time
```
Performance: each rendering engine (pdf.js, SheetJS, EPUB, DOCX, ...) is loaded only when a document of that type is opened; PDF pages render lazily and are released when scrolled far away; spreadsheets and large text files load in chunks.
Security: sandboxed renderer, context isolation, strict Content-Security-Policy, no remote content.

## Testing status
`npm test` runs unit tests (RTF converter, CSV parser). The interface and the text/RTF/CSV/XML/HTML/image/error views were checked in headless Chromium with screenshots. PDF, DOCX, XLSX, PPTX, EPUB rendering depend on third-party libraries and must be verified with real files on Windows.

## Icons
`build/icon.ico` (16-256 px) is used for the installer, the exe and Start-menu shortcut; `src/main/icon.png` for the window. If Windows still shows an old icon after reinstalling, uninstall the old version first and restart Explorer (the icon cache).

## Startup speed
Files are served straight from disk, the window is shown immediately, V8 code cache is enabled, and the PDF stylesheet plus all engines load on demand. Note: the Portable .exe unpacks itself on every launch and is always slower to start than the installed version.

## Low-end PCs
On machines with 6 GB RAM or less (or 2 CPU threads or fewer) the app switches on Chromium's low-end device mode, starts with reduced motion, renders PDF pages at a lower pixel density and keeps fewer pages in memory. Nothing to configure.


## Automatic updates

Installed (NSIS) builds check GitHub Releases in the background (15 s after start, then every 4 h), download silently, verify the SHA-512 from `latest.yml`, and install when the app is closed. No dialogs; "Check for updates" is in Settings -> About. Portable and dev builds do not auto-update. Release steps: [RELEASING.md](RELEASING.md).
