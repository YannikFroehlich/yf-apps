# yf-apps

Own F-Droid repositories for Yannik's Android apps (public repo: no secrets in files, they are repository secrets), plus (later) the web store at apps.yfserver.de.
Plan and background: `PLAN-app-store.md` in yfserver-infra.

| Repo | URL for the F-Droid client | Apps |
|---|---|---|
| public | `https://repo.yfserver.de/repo` | YFRemote, YFFrontlineForge, YFPaint, YFNotes, YFSongQuiz, YFTownTycoon, YFBlockPuzz, YFStackyUp, Labryothek, Lunora |
| private (user + password) | `https://repo.yfserver.de/private/repo` | YFRemote Dev, Lunora-Dev (both from the release `develop-build` of their repo) |

Repo key fingerprint (SHA-256, both repos): `0185EEC3AEB9C166BFF3AC52B9FE6FB4284D4F3205F811072D06FF3A0F960E1B`.
Link for the client: `https://repo.yfserver.de/repo?fingerprint=0185EEC3AEB9C166BFF3AC52B9FE6FB4284D4F3205F811072D06FF3A0F960E1B`.

## How it works

- `apps.tsv` lists every app: repo, GitHub repository, APK asset pattern of its latest release.
- `.github/workflows/update.yml` runs every 15 minutes, on every push and by hand (repo is public, so Actions minutes are free). GitHub's own schedule skips runs for hours, so the worker's cron trigger starts it every 15 minutes through the API (worker secret `GH_DISPATCH_TOKEN`, see Worker); the GitHub schedule stays as a fallback. `scripts/update.sh` downloads the newest APK
  of each app, and only if a version is new: syncs the published APKs from R2, runs `fdroid update` (signs the index with the
  repo key) and uploads the result. `archive_older: 3` keeps the 3 newest versions per app.
- R2 buckets `yf-apps` (public repo) and `yf-apps-private`, both private buckets. `worker/` (Cloudflare Worker
  `yf-apps-repo`, custom domain `repo.yfserver.de`) serves `/repo/*` from the first and `/private/repo/*` from the second,
  the latter only with HTTP Basic auth (user `REPO_USER` in `wrangler.toml`, password secret `REPO_PASSWORD`).
- Metadata per app: `<repo>/metadata/<applicationId>.yml` (name, category, links) and the texts in `<applicationId>/de-DE/` and `en-US/`: `summary.txt` (at most 80 characters) and `description.txt`. Leave `Summary` and `Description` out of the yml, fdroid would ignore the translations then.

## Web store and app UI (`web/`)

- One static UI for both: the web store at **https://apps.yfserver.de** (Cloudflare Pages project `yf-apps-web`, Git integration, build `sh web/build.sh`, output `dist`; every push deploys) and, unchanged, the Android app "YFAppstore" (Phase 4), which shows `web/` from its assets in a WebView.
- `app.js` reads `index-v2.json` live from repo.yfserver.de (the worker sends CORS for the public repo), so a new release shows up without a deploy. In the browser: public apps, APK download. In the app: both repos and install/update through `window.YFNative` (contract at the top of `app.js`).
- Design: copy of the yfserver design system in `web/yfserver/` (source `yfserver-infra/design/`, copy again after a change); form fields (`yf-field`, `yf-switch`) from the YFComponents repo, `web/yfserver/yf-components.css` (v0.7.1, unchanged copy, loaded first, its script is not needed here); store additions in `store.css` (prefix `st-`). `build.sh` puts content hashes on the CSS/JS links. Local preview: yfserver-infra `.claude/launch.json` → `apps-web` (port 4324).
- Two languages: German is written in `app.js` as `t('…')`, English is in `i18n.js` with the German text as key. `node --test "web/*.test.mjs"` fails when one is missing. German browsers and phones get German, all others English; the website has a DE/EN switch. Texts of the Android shell: `tr(de, en)` in `Repos.kt`.
- App colors live in `COLORS` in `app.js`; icons and screenshots come from `<repo>/metadata/<applicationId>/en-US/` (`icon.png`, `phoneScreenshots/*.jpg`; fdroid takes PNG/JPEG only and no longer extracts icons from APKs).

## Windows apps (website and YFAppCenter)

`windows.tsv` lists Windows apps: GitHub repo, regex of the installer asset (`[.]` instead of `\.`) and the key the
installer writes under `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall` (Velopack: the packId).
`scripts/update.sh` writes `repo/windows.json` (newest version, date, size, download URL, `sha256` = GitHub's asset
digest, `key`) on every run; `web/windows-apps.json` holds name, text, icon (`web/icons/win-*.png`), color, link and
screenshots (German; English texts in `web/i18n.js`). Website and YFAppCenter both read the two files.

- **Website:** section "Für Windows" with the installer download; each app has a detail page `#/win/<id>` (facts, install button, screenshot strip with the same large view as the Android apps, `yf-lightbox.js` of the design system). Screenshots come from yfserver.de (`yfserver-blog/public/screens/<slug>-<n>.webp` plus `-800` thumbnails), or from `web/screens/` (YFRemote for Windows, YFTimeTracker and YFAppCenter with demo data), listed with captions in `shots` of `web/windows-apps.json`.
- **YFAppCenter:** its "Store" section is native and reads `https://apps.yfserver.de/windows-apps.json` live, so keep its
  field names stable. YFAppCenter reads the installed versions from the registry, downloads the installer, checks its
  SHA-256 and runs it with `--silent`. Versions before the native store show the website in a WebView2: the page detects
  `window.chrome.webview` and talks to them by `postMessage` (contract at the top of `app.js`). It only accepts installers from a release of a `YannikFroehlich/*` repo listed in
  `windows.json` (`Store.cs` in YFAppCenter). After the first install the apps update themselves (Velopack, YFMirror with its own updater; Labryothek only through the store); the
  store shows "Update auf …" and can run the newer installer right away.

## Android app "YFAppstore" (`android/`)

- Kotlin, `de.yfserver.apps`, minSdk 29. `MainActivity` shows `../web` from the assets (WebViewAssetLoader, `https://appassets.androidplatform.net/assets/`) and provides `window.YFNative` (contract at the top of `web/app.js`).
- `Repos.kt`: fetches `entry.jar`, accepts it only when signed with the pinned repo key (`FINGERPRINT`), checks `index-v2.json` against the hash in `entry.json` and refuses an older timestamp (rollback). The verified index is cached (offline). The repo password is only ever sent to `/private/repo/`; private icons go through `shouldInterceptRequest`.
- `Installer.kt`: APK download, SHA-256 against the index, `PackageInstaller` (Android 12+: `USER_ACTION_NOT_REQUIRED`, 14+: update ownership). `UpdateJob.kt`: JobScheduler every 30 min (Wi-Fi only by default) installs all updates with a progress notification per app (silent for apps it installed itself, Android asks once for the others); with auto-update off it only notifies. `Account.kt`: private repo login, encrypted with an Android Keystore key.
- Build locally: `cd android; .\gradlew.bat assembleDebug` (needs `local.properties` with `sdk.dir`). Release: `.github/workflows/release-app.yml` on changes in `android/` or `web/` builds the signed APK (versionCode = commit count), replaces release `latest` (`yfserver-apps.apk`) and runs the store update, so the app updates itself through its own store.

## Secrets (repository secrets of this repo, never in git)

| Secret | What |
|---|---|
| `FDROID_KEYSTORE_BASE64`, `FDROID_KEYSTORE_PASSWORD` | repo signing key (PKCS12, alias `yfapps`). Clients pin its fingerprint: losing it means every phone has to add the repo again. Keep an offline copy. |
| `APPS_READ_TOKEN` | fine-grained GitHub token, read-only "Contents" on the app repos (private releases). Expires, renew it. |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | R2 API token, "Object Read & Write" on the two buckets. |
| `APP_KEYSTORE_BASE64`, `APP_KEYSTORE_PASSWORD` | release key of the app "YFAppstore" (PKCS12, alias `yfserverapps`). Losing it means the app cannot update itself anymore. Keep an offline copy. |

## Adding an app

1. The app's release workflow must publish a signed APK (same key every time) with a growing `versionCode`.
2. Add a line to `apps.tsv` and `public/metadata/<applicationId>.yml` (or `private/`), with the texts in both languages (`<applicationId>/de-DE/`, `en-US/`).
3. Push; the workflow publishes it.

## Download counts

The worker counts every full GET of an APK (no IPs, no cookies) in the D1 database `yf-apps-stats` (binding `STATS`,
table in `worker/schema.sql`). `https://repo.yfserver.de/stats.json` returns `{pkg: {versionCode: n}}` for the public
repo (`/private/stats.json` behind the login for the private one); the store shows the totals on the detail page and per
version. Reset: `npx wrangler d1 execute yf-apps-stats --remote --command "DELETE FROM downloads"`.

New versions feed: `https://yfserver.de/changelog.xml` (blog, `/en/changelog.xml` in English), linked in the store's
head and footer.

## "Was ist neu" texts

`update.sh` stores the raw notes of every version (release notes or commit subjects). The worker's cron turns one of
them per run into a short German and English text (`worker/notes.js`, Cloudflare Workers AI, free daily allocation that
Lunora uses too; public repo, newest five versions per app). Notes already written in German stay as they are and are
only translated. A text written by hand wins: put `changelogs/<pkg>/<versionCode>.de` (and `.en`) into the bucket.
`<versionCode>.skip` marks a version the AI gave no usable answer for; delete it to try again.
Test: `node --test "worker/*.test.mjs"`.

## Worker

`.github/workflows/worker.yml` deploys `worker/` on every push to main that changes it (or by hand under
Actions → Deploy worker). It needs the repository secret `CLOUDFLARE_API_TOKEN`, a Cloudflare API token from the
template "Edit Cloudflare Workers". By hand (PowerShell blocks `npx.ps1`, so `npx.cmd`):

```powershell
cd worker
npx.cmd wrangler deploy
npx.cmd wrangler secret put REPO_PASSWORD
npx.cmd wrangler secret put GH_DISPATCH_TOKEN
```

`GH_DISPATCH_TOKEN`: fine-grained GitHub token, repository `yf-apps` only, permission "Actions: Read and write". The worker's
cron (every 15 min) uses it to start the "Update repos" workflow. Without it the cron does nothing. Expires, renew it.
