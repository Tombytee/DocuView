# DocuView — Release guide (sabse simple)

Aapko sirf **GitHub par Release banani hai**. Baaki sab automatic:
version number set, build, files upload, aur users ko update.

## Har release ke steps
1. Claude se naya zip lo -> uski saari files repo me upload karo (purani replace) -> **Commit changes**.
2. GitHub -> **Releases** -> **Draft a new release**.
3. **Choose a tag** me `vX.Y.Z` likho (jaise `v1.0.0`, phir `v1.0.1`, `v2.0.0`) -> **Create new tag on publish**.
4. Title: `DocuView X.Y.Z`. (Files upload karne ki zaroorat NAHI.)
5. **Publish release** dabao.
6. **Actions** tab me "Build and release" chalega (5-8 min). Green tick ke baad Release page par
   files khud aa jayengi:
   `DocuView-Setup-X.Y.Z.exe`, `DocuView-Setup-X.Y.Z.exe.blockmap`, `latest.yml`, `DocuView-Portable-X.Y.Z.exe`.

Download link (hamesha latest): `https://github.com/Tombytee/DocuView/releases/latest`

Version `package.json` me haath se badalna nahi hai — workflow tag se set kar deta hai.
Installed users ko update apne aap milta hai.

## Rules
* Tag hamesha `v` + version, aur pichle se **bada** (1.0.0 -> 1.0.1 -> 1.1.0 -> 2.0.0).
* Repo **public** rahe.
* Agar Actions fail ho (red cross): us run ko kholo, error Claude ko bhejo. Release par files
  nahi aayengi; fix ke baad Release delete karke (tag bhi) dobara banao.

## Pehla release (v1.0.0)
1. Purana DocuView (1.3) PC par ho to pehle Settings -> Apps -> DocuView -> Uninstall.
2. Zip ki files repo me upload -> Commit.
3. Release banao, tag `v1.0.0` -> Publish.
4. Build ke baad Release se `DocuView-Setup-1.0.0.exe` download karke install karo. Settings -> About me `v1.0.0`.

## Update test
Release `v1.0.1` publish karo -> installed app: Settings -> About -> **Check for updates** ->
"Downloading…" -> "…is ready" -> app band karke thodi der baad kholo -> **"DocuView is Updated!"** card ek baar.
Gadbad ho to `%APPDATA%\DocuView\update.log`.

## Limits
* Sirf Installer wala install auto-update hota hai (Portable nahi).
* App unsigned hai: SmartScreen warning aa sakti hai; integrity SHA-512 se check hoti hai.
