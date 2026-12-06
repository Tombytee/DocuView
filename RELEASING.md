# DocuView — Release guide (sabse simple)

Aapko sirf **files GitHub par upload + Commit** karni hain. Baaki sab automatic.

## Har release (version Claude package.json me badhata hai)
1. Claude se naya zip lo, extract karo.
2. Repo -> **Add file -> Upload files** -> extract kiye folder ke andar ki saari cheezein (aur `.github` folder bhi) drag-drop -> **Commit changes**.
3. **Actions** tab me "Build and release" chalega (5-8 min). Green tick = ho gaya.
4. **Releases** me `vX.Y.Z` Release apne aap bani milegi, 4 files ke saath:
   `DocuView-Setup-X.Y.Z.exe`, `.blockmap`, `latest.yml`, `DocuView-Portable-X.Y.Z.exe`.

Version Claude `package.json` me set karke deta hai. Naya version hoga tabhi naya Release banega;
wahi version dobara upload karoge to kuch nahi hoga.
Download link: `https://github.com/Tombytee/DocuView/releases/latest`

## Agar Actions me kuch na chale
`.github` folder upload nahi hua hoga. Repo -> **Add file -> Create new file** -> naam me
`.github/workflows/build-windows.yml` likho (slash likhte hi folder ban jata hai) -> zip ke andar ki
`build-windows.yml` ka text paste -> Commit.

## Rules
* Version hamesha pichle se bada. Repo public rahe.
* Sirf Installer wala install auto-update hota hai (Portable nahi).
* Unsigned app: SmartScreen warning aa sakti hai.

## Windows "Open with" (v1.2.0+)
Installer DocuView ko "Open with" me add karta hai (PDF, Word, Excel, PPTX, ODT/ODS/ODP, RTF, CSV, TXT, MD, HTML, EPUB, images...). Default app **zabardasti set nahi hota**:
file par right-click -> Open with -> Choose another app -> DocuView -> (chaho to) "Always". Portable version me ye registration nahi hota.
