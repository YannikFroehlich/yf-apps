# yf-apps

Own F-Droid repositories for Yannik's Android apps, plus (later) the web store at apps.yfserver.de.
Plan and background: `PLAN-app-store.md` in yfserver-infra.

| Repo | URL for the F-Droid client | Apps |
|---|---|---|
| public | `https://repo.yfserver.de/repo` | YFRemote, Frontline Forge |
| private (user + password) | `https://repo.yfserver.de/private/repo` | YF Paint, SongQuiz |

Repo key fingerprint (SHA-256, both repos): `0185EEC3AEB9C166BFF3AC52B9FE6FB4284D4F3205F811072D06FF3A0F960E1B`.
Link for the client: `https://repo.yfserver.de/repo?fingerprint=0185EEC3AEB9C166BFF3AC52B9FE6FB4284D4F3205F811072D06FF3A0F960E1B`.

## How it works

- `apps.tsv` lists every app: repo, GitHub repository, APK asset pattern of its latest release.
- `.github/workflows/update.yml` runs every 2 hours, on every push and by hand. `scripts/update.sh` downloads the newest APK
  of each app, and only if a version is new: syncs the published APKs from R2, runs `fdroid update` (signs the index with the
  repo key) and uploads the result. `archive_older: 3` keeps the 3 newest versions per app.
- R2 buckets `yf-apps` (public repo) and `yf-apps-private`, both private buckets. `worker/` (Cloudflare Worker
  `yf-apps-repo`, custom domain `repo.yfserver.de`) serves `/repo/*` from the first and `/private/repo/*` from the second,
  the latter only with HTTP Basic auth (user `REPO_USER` in `wrangler.toml`, password secret `REPO_PASSWORD`).
- Metadata per app: `<repo>/metadata/<applicationId>.yml` (name, summary, description, links). Icons come from the APKs.

## Web store and app UI (`web/`)

- One static UI for both: the web store at **https://apps.yfserver.de** (Cloudflare Pages project `yf-apps-web`, Git integration, build `sh web/build.sh`, output `dist`; every push deploys) and, unchanged, the Android app "yfserver Apps" (Phase 4), which shows `web/` from its assets in a WebView.
- `app.js` reads `index-v2.json` live from repo.yfserver.de (the worker sends CORS for the public repo), so a new release shows up without a deploy. In the browser: public apps, APK download. In the app: both repos and install/update through `window.YFNative` (contract at the top of `app.js`).
- Design: copy of the yfserver design system in `web/yfserver/` (source `yfserver-infra/design/`, copy again after a change); store additions in `store.css` (prefix `st-`). `build.sh` puts content hashes on the CSS/JS links. Local preview: yfserver-infra `.claude/launch.json` → `apps-web` (port 4324).
- App colors live in `COLORS` in `app.js`; icons and screenshots come from `<repo>/metadata/<applicationId>/en-US/` (`icon.png`, `phoneScreenshots/*.jpg`; fdroid takes PNG/JPEG only and no longer extracts icons from APKs).

## Secrets (repository secrets of this repo, never in git)

| Secret | What |
|---|---|
| `FDROID_KEYSTORE_BASE64`, `FDROID_KEYSTORE_PASSWORD` | repo signing key (PKCS12, alias `yfapps`). Clients pin its fingerprint: losing it means every phone has to add the repo again. Keep an offline copy. |
| `APPS_READ_TOKEN` | fine-grained GitHub token, read-only "Contents" on the app repos (private releases). Expires, renew it. |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | R2 API token, "Object Read & Write" on the two buckets. |

## Adding an app

1. The app's release workflow must publish a signed APK (same key every time) with a growing `versionCode`.
2. Add a line to `apps.tsv` and `public/metadata/<applicationId>.yml` (or `private/`).
3. Push; the workflow publishes it.

## Worker

```powershell
cd worker
npx wrangler deploy
npx wrangler secret put REPO_PASSWORD
```
