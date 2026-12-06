# DocuView — Release guide (simple)

Aapka flow: **Claude project taiyar karta hai → GitHub Actions build karta hai → aap files GitHub Release me upload karte ho → installed users ko update apne aap milta hai.**

## Har release me upload hone wali 4 files
| File | Kaam |
|---|---|
| `DocuView-Setup-X.Y.Z.exe` | Installer (auto-update isi se hota hai) |
| `DocuView-Setup-X.Y.Z.exe.blockmap` | Chhoti/fast update ke liye |
| `latest.yml` | **Sabse zaroori** — app isse naya version dhoondhta hai aur SHA-512 se verify karta hai |
| `DocuView-Portable-X.Y.Z.exe` | Portable (auto-update nahi hota, sirf download ke liye) |

`latest.yml` ka naam **bilkul waisa hi** rehna chahiye. Agar ye Release me nahi hai to updater kaam nahi karega.

## Steps (har baar yehi)
1. Claude se mile hue project ke saare files repo me upload karo (purani files replace). Commit karo.
2. GitHub -> **Actions** -> **Build Windows files** -> **Run workflow** -> (branch main) -> **Run workflow**.
3. 5-8 min baad green tick. Run kholo -> neeche **Artifacts** -> `DocuView-Windows` download karo -> zip extract karo.
4. GitHub -> **Releases** -> **Draft a new release**.
   * **Choose a tag**: `vX.Y.Z` likho (jaise `v1.0.0`) -> **Create new tag on publish**. Tag = `v` + wahi version jo file ke naam me hai.
   * Title: `DocuView X.Y.Z`. Chahe to notes likho.
   * Extract ki hui 4 files drag-drop karo.
   * **Set as the latest release** tick rakho. **Pre-release** aur **Draft** nahi — **Publish release** dabao.
5. Bas. Purane installed users ka app 15 sec baad ya 4 ghante me khud check karke background me download karega, aur app band karne par install ho jayega.

## Version rules
* Version Claude `package.json` me set karta hai. Aap haath se mat badlo.
* Har naya version pichle se **bada** hona chahiye (1.0.0 -> 1.0.1 -> 1.1.0 -> 2.0.0). Chhota/barabar version update nahi hota.
* Tag ka version aur file ke naam ka version same hona chahiye.
* Repo **public** rahe, Release **published** (draft nahi).

## Pehla release (v1.0.0) — abhi kya karna hai
1. Agar PC par purana DocuView (1.3 wala) installed hai to pehle **Settings -> Apps -> DocuView -> Uninstall** karo (purana version 1.0.0 se bada hai, isliye overwrite/update nahi hota). Data bachta hai.
2. Naya zip (v7) ke saare files repo me upload karo (`.github/workflows/build-windows.yml` bhi).
3. Actions -> Build Windows files -> Run workflow.
4. Artifacts se 4 files lo -> Releases -> tag `v1.0.0` -> upload -> Publish.
5. `DocuView-Setup-1.0.0.exe` apne PC par install karo. Settings -> About me `v1.0.0` dikhega. Ye hi "pehla updater wala" install hai — iske baad updates automatic.

## Update test (v1.0.1 ya v2.0.0 ke saath)
Naya release publish karo -> installed app me Settings -> About -> **Check for updates** -> "Downloading…" -> "…is ready" -> app band karo -> thodi der baad kholo -> **"DocuView is Updated!"** card ek baar. Gadbad ho to `%APPDATA%\DocuView\update.log` dekho.

## Limits
* Sirf Installer wala install auto-update hota hai (Portable nahi).
* App unsigned hai: SmartScreen warning aa sakti hai; update integrity SHA-512 se check hoti hai.
