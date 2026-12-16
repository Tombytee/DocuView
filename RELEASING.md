# DocuView — Release guide (sabse simple)

Aapko sirf **files GitHub par upload + Commit** karni hain. Baaki sab automatic.

## Har release (version Claude package.json me badhata hai)
1. Claude se naya zip lo, extract karo.
2. Repo -> **Add file -> Upload files** -> extract kiye folder ke andar ki saari cheezein (aur `.github` folder bhi) drag-drop -> **Commit changes**.
3. **Actions** tab me "Build and release" chalega (5-8 min). Green tick = ho gaya.
4. **Releases** me `vX.Y.Z` Release apne aap bani milegi. Pehle Windows ki 4 files:
   `DocuView-Setup-X.Y.Z.exe`, `.blockmap`, `latest.yml`, `DocuView-Portable-X.Y.Z.exe`.
5. Uske baad **Linux** job chalta hai (5-10 min): AppImage ko real window me test karta hai (PDF, Word, Excel...
   kholkar), pass hone par Release me 3 files jodta hai: `DocuView-Linux-X.Y.Z.AppImage`, `DocuView-Linux-X.Y.Z.deb`,
   `latest-linux.yml`. Actions me do jobs dikhenge: **Windows** aur **Linux**.
   Agar Linux job fail ho jaye to Windows Release safe rehta hai; **Actions -> Build and release -> Re-run failed jobs**
   dabao ya dobara commit karo: Linux files tab tak add hoti rahengi jab tak Release me `latest-linux.yml` na ho.

6. **Android** job bhi Windows ke baad chalta hai (Linux ka intezar nahi karta, 6-10 min): APK banata hai, signature aur
   andar ki files check karta hai, phir Release me `DocuView-Android-X.Y.Z.apk` jodta hai. Actions me ab teen jobs:
   **Windows**, **Linux**, **Android**. Android job fail ho to Windows/Linux safe rehte hain; "Re-run failed jobs" dabao.

Version Claude `package.json` me set karke deta hai. Naya version hoga tabhi naya Release banega;
wahi version dobara upload karoge to kuch nahi hoga.
Download link: `https://github.com/Tombytee/DocuView/releases/latest`

## Agar Actions me kuch na chale
`.github` folder upload nahi hua hoga. Repo -> **Add file -> Create new file** -> naam me
`.github/workflows/build-windows.yml` likho (slash likhte hi folder ban jata hai) -> zip ke andar ki
`build-windows.yml` ka text paste -> Commit.

## Rules
* Version hamesha pichle se bada. Repo public rahe.
* Auto-update: Windows Installer aur Linux AppImage. Portable aur .deb apne aap update nahi hote.
  Android: app khud nahi badalti; naya version milne par app batati hai aur APK download khol deti hai (user install karta hai).
* Unsigned app: SmartScreen warning aa sakti hai.

## Windows "Open with" (v1.2.0+)
Installer DocuView ko "Open with" me add karta hai (PDF, Word, Excel, PPTX, ODT/ODS/ODP, RTF, CSV, TXT, MD, HTML, EPUB, images...). Default app **zabardasti set nahi hota**:
file par right-click -> Open with -> Choose another app -> DocuView -> (chaho to) "Always". Portable version me ye registration nahi hota.

## Linux (v1.4.0+)
* Formats: **AppImage** (auto-update) aur **.deb** (Ubuntu/Debian/Mint). Sirf x64.
* Window Linux par normal system frame use karti hai (Windows jaisa custom title bar nahi).
* Sandbox: .deb me Chromium sandbox on rehta hai. AppImage me kuch systems (Ubuntu 24.04) par user-namespaces band hote hain,
  tab launcher apne aap `--no-sandbox` lagata hai (warna app start hi nahi hoti). Ye `scripts/linux-afterpack.js` me hai.
* "Open with": .deb me DocuView supported file types ke liye dikhta hai, default app zabardasti set nahi hota.
* Local test (Linux par): `npm install && npm run dist:linux`.

## Android (v1.8.0+)  -- EK BAAR KA SETUP (signing key)
APK ko ek **signing key** se sign karna padta hai. Har update usi key se sign hona chahiye, warna Android update install
nahi karega (user ko app uninstall karke dobara lagani padegi). Key Claude ne alag se 3 files me di hai (docuview.keystore, ANDROID_KEYSTORE_BASE64.txt, ANDROID_KEYSTORE_PASSWORD.txt).

1. GitHub repo -> **Settings -> Secrets and variables -> Actions -> New repository secret**.
2. Pehla secret: Name `ANDROID_KEYSTORE_BASE64`, Secret = `ANDROID_KEYSTORE_BASE64.txt` ka poora text (ek lambi line).
3. Doosra secret: Name `ANDROID_KEYSTORE_PASSWORD`, Secret = `ANDROID_KEYSTORE_PASSWORD.txt` ka text.
4. `docuview.keystore` file ko **kisi safe jagah (Google Drive private + pen drive)** me backup rakho. Ye key kho gayi to
   purane users ko update nahi mil payega. Isko GitHub repo me kabhi upload mat karna.

Secrets nahi hone par Android job saaf error ke saath fail hota hai (Windows/Linux Release safe rehta hai). Secrets
daalne ke baad **Actions -> Build and release -> Re-run failed jobs** dabao, APK usi Release me judd jayega.

* Alias hamesha `docuview`. Package name `com.subham.docuview` kabhi mat badalna.
* versionCode = major*10000 + minor*100 + patch (1.8.0 -> 10800). Version hamesha badhta rahe.
* Android update: app khulte hi GitHub ka latest release check karta hai, dialog dikhata hai, APK DownloadManager se download hota hai, user system screen par install confirm karta hai. Naye release ka APK naam hamesha `DocuView-Android-X.Y.Z.apk` aur tag `vX.Y.Z` hona chahiye, warna update download nahi hoga.
* Phone par pehli install: browser/Files app ko "Install unknown apps" allow karna padta hai; Play Protect warning aa sakti hai.
* Android par `.doc` (purani binary Word) nahi khulti (desktop par khulti hai). Baaki 53 types khulte hain.
