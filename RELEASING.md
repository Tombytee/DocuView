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
