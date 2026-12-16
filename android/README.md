# DocuView for Android

A small native Java app (`MainActivity.java`) that shows the **same viewer** as the desktop app (`src/renderer`) in a
WebView. The page runs from the APK's assets over a private `https://appassets.androidplatform.net` origin, so the
desktop code and its strict Content-Security-Policy work unchanged. `src/renderer/js/platform-android.js` is the only
glue: it gives the viewer the same `window.api` the Electron preload provides, backed by the native bridge.

Native side: file picker (system "Open document"), *Open with* / *Share*, Back button, status-bar colours, copy,
safe external links, and the update check (GitHub API, called natively because the page may not use the network).

## Build locally
Needs JDK 17, the Android SDK (platform 34, build-tools 34.0.0) and Gradle 8.7.

```bash
npm install
npm run android:prepare            # copies src/renderer (+ vendor libraries) into android/app/src/main/assets
cd android
gradle assembleDebug               # debug APK, signed with the local debug key (for your own testing only)
```

Release builds are made by GitHub Actions and signed with the key stored in repository Secrets. Never commit a
`.keystore` file.

## Version
The app updates itself through `DownloadManager` + `FileProvider` (`res/xml/update_paths.xml`); it needs the `REQUEST_INSTALL_PACKAGES` permission and only accepts the release URL `https://github.com/Tombytee/DocuView/releases/download/vX.Y.Z/DocuView-Android-X.Y.Z.apk`.

`versionName` is the version in `package.json`; `versionCode = major*10000 + minor*100 + patch` (1.8.0 -> 10800).
