# DocuView — Release Guide

**The simplest release process**

You only need to upload files to GitHub and commit the changes. Everything else happens automatically.

## 1. How to Publish a New Release

Claude updates the version in `package.json` before preparing the new ZIP.

1. Download the new ZIP from Claude and extract it.
2. Open your GitHub repository.
3. Click **Add file → Upload files**.
4. Drag and drop all files and folders from the extracted directory, including the `.github` folder.
5. Click **Commit changes**.

That's it! GitHub Actions handles the rest.

### What Happens Automatically?

**Step 1 — Windows Build**

- Open the **Actions** tab.
- The **Build and release** workflow starts automatically.
- The Windows build usually takes 5–8 minutes.
- Once it succeeds, a new GitHub Release (`vX.Y.Z`) is created.

The first four Windows files will appear in the Release:

| File | Purpose |
|---|---|
| `DocuView-Setup-X.Y.Z.exe` | Windows installer |
| `DocuView-Setup-X.Y.Z.exe.blockmap` | Update support |
| `latest.yml` | Auto-update metadata |
| `DocuView-Portable-X.Y.Z.exe` | Portable version |

**Step 2 — Linux Build**

After the Windows build, the Linux job starts automatically. It usually takes 5–10 minutes.

The Linux job performs real-window tests on the AppImage, opening sample files such as PDF, Word and Excel documents.

If all tests pass, three additional files are added to the same GitHub Release:

- `DocuView-Linux-X.Y.Z.AppImage`
- `DocuView-Linux-X.Y.Z.deb`
- `latest-linux.yml`

You will see two jobs in GitHub Actions: **Windows** and **Linux**.

**Important:** If the Linux job fails, the Windows Release remains safe. You can retry by going to:

**Actions → Build and release → Re-run failed jobs**

Alternatively, you can commit again. The Linux files will be added when the job succeeds. The process is complete once `latest-linux.yml` appears in the Release.

### Download Link

https://github.com/Tombytee/DocuView/releases/latest

## 2. If GitHub Actions Doesn't Start

The `.github` folder may not have been uploaded correctly.

To fix it manually:

1. Open your repository.
2. Click **Add file → Create new file**.
3. Enter this filename:

   `.github/workflows/build-windows.yml`

4. Open the extracted ZIP and locate `build-windows.yml`.
5. Copy its entire contents and paste them into the GitHub editor.
6. Click **Commit changes**.

GitHub will create the required folders automatically.

## 3. Important Release Rules

- Always use a version number higher than the previous release.
- Keep the GitHub repository public.
- A new release is created only when the version changes.
- Uploading the same version again will not create another release.
- Windows Installer and Linux AppImage support automatic updates.
- Windows Portable and Linux `.deb` do not update automatically.
- Since the application is unsigned, Windows SmartScreen warnings may appear.

## 4. Windows — "Open with" Integration (v1.2.0+)

The Windows installer automatically registers DocuView in the **Open with** menu for supported file types, including:

PDF, Word, Excel, PowerPoint, ODT, ODS, ODP, RTF, CSV, TXT, Markdown, HTML, EPUB and images.

DocuView does **not** force itself as the default application.

To open a file with DocuView:

1. Right-click the file.
2. Select **Open with → Choose another app**.
3. Select **DocuView**.
4. Optionally select **Always** if you want to make it the default app for that file type.

**Note:** The Portable version does not register these file associations.

## 5. Linux Support (v1.4.0+)

### Supported Packages

| Package | Details |
|---|---|
| AppImage | Supports automatic updates |
| `.deb` | For Ubuntu, Debian and Linux Mint |

- Supported architecture: **x64 only**.
- Linux uses the normal system window frame instead of the custom Windows-style title bar.

### Sandbox Behaviour

- The `.deb` package keeps the Chromium sandbox enabled.
- On some systems, such as Ubuntu 24.04, user namespaces may be disabled.
- In such cases, the AppImage launcher automatically adds `--no-sandbox` to prevent the application from failing to start.
- This behaviour is implemented in `scripts/linux-afterpack.js`.

### Linux "Open with" Integration

The `.deb` package registers DocuView for supported file types.

It does not force DocuView to become the default application.

### Build Locally on Linux

Run these commands from the project directory:

```bash
npm install
npm run dist:linux
```

---

**That's all!** Upload the extracted project files, commit the changes, and let GitHub Actions build and publish the Windows and Linux releases automatically.
