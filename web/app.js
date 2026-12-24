// YFAppstore: the store UI. The same files run in the browser (apps.yfserver.de, public repo only, APK download)
// and inside the Android app "YFAppstore", which shows them in a WebView and provides window.YFNative:
//   YFNative.repos()      -> JSON [{id, base, index, notes}], both repos, index already verified against the repo key,
//     notes = changelogs.json {pkg: {versionCode: text}} ("Was ist neu", not signed, may be {})
//   YFNative.installed()  -> JSON {packageName: versionCode} of the store's apps that are installed
//   YFNative.install(pkg) / YFNative.open(pkg) / YFNative.check() (look for new versions now)
//   YFNative.installVersion(pkg, String(versionCode)): an older version (uninstalls a newer one first, Android asks;
//     the app is then held: no automatic updates until it is updated by hand). YFNative.uninstall(pkg)
//   YFNative.held()       -> JSON {packageName: versionCode} of the held apps (missing in store versions before 1.0.38)
//   YFNative.conflicts()  -> JSON [packageName] installed with another signing key than the store's version: Android
//     refuses the update, the app has to be uninstalled once (missing in older store versions)
//   YFNative.account()    -> JSON {user, loggedIn, error} for the private repo; login(user, pass) / logout()
//   YFNative.settings()   -> JSON {autoUpdate, wifiOnly, silentPossible, version}; setSetting(key, bool)
//   YFNative.statusBar()  -> status bar height in CSS px (the page draws behind it, store.css --st-top; since 1.0.65)
// and calls back window.yfStore.refresh() when repos or installed apps changed and
// window.yfStore.progress(pkg, fraction | 'confirm' | null) while an APK downloads and installs
// ('confirm': Android waits for the user to confirm the install).
// Windows: the store section of YFAppCenter shows https://apps.yfserver.de in a WebView2 (window.chrome.webview).
// It then lists only the Windows apps. The page posts {act: 'hello'} (send state), {act: 'install', repo} (download
// the installer from windows.json, check its SHA-256, run it silently) and {act: 'open', repo}; YFAppCenter answers
// with {installed: {repo: version}} and {repo, progress: 0..1 | 'install' | null, error?}.
(() => {
  const REPO = 'https://repo.yfserver.de/repo';
  const PRIVATE_REPO = 'https://repo.yfserver.de/private/repo';
  const STORE_APP = 'de.yfserver.apps';
  // Windows apps (they update themselves via Velopack, except those with manual: true; needs = SupportedOSPlatformVersion of the app). Version, size and installer come from repo/windows.json, written
  // by scripts/update.sh from windows.tsv. Each has a detail page #/win/<id>. shots: [full image, thumbnail, caption];
  // own ones in web/screens/, the portfolio's on yfserver.de (portfolio() below).
  // Screenshots of a portfolio project: yfserver-blog public/screens/<slug>-<n>.webp with 800 px thumbnails <slug>-<n>-800.webp
  function portfolio(slug, captions) {
    return captions.map((c, i) => [`https://yfserver.de/screens/${slug}-${i + 1}.webp`, `https://yfserver.de/screens/${slug}-${i + 1}-800.webp`, c]);
  }
  const WINDOWS = [
    { id: 'yfremote', repo: 'YannikFroehlich/YFRemote.Server', name: 'YFRemote', icon: 'icons/win-yfremote.png', color: '#6366f1',
      summary: 'Der Server zur App: Handy oder Tablet als Fernbedienung, Touchpad, Controller und zweiter Monitor für den PC.', link: 'https://yfserver.de/projects/yfremote/', needs: 'Windows 10 (1809) oder 11',
      description: 'Macht Handy oder Tablet zur Fernbedienung für den PC: Touchpad, Tastatur, Bildschirm, Controller, OBS und mehr, im Browser oder per Android-App. Ein Tablet dient auf Wunsch auch als zweiter Monitor oder Zeichentablett (Beta). Das Fenster steuert umgekehrt andere Geräte mit YFRemote. Der Server läuft im Infobereich, Zugriff bekommen nur gekoppelte Geräte.',
      shots: [
        ['screens/yfremote-desktop-1.webp', 'screens/yfremote-desktop-1.webp', 'Windows: andere Geräte fernsteuern, gespeicherte und im Netzwerk gefundene Geräte'],
        ['screens/yfremote-desktop-2.webp', 'screens/yfremote-desktop-2.webp', 'Windows: Adresse dieses PCs, neues Gerät per PIN oder QR-Code koppeln, gekoppelte Geräte'],
        ['screens/yfremote-desktop-3.webp', 'screens/yfremote-desktop-3.webp', 'Windows: Einstellungen für HTTPS, Autostart, Sperrbildschirm und Updates'],
        ['screens/yfremote-desktop-4.webp', 'screens/yfremote-desktop-4.webp', 'Windows: jede Meldung einzeln ein- und ausschalten'],
        ...portfolio('yfremote', [
        'Android-App mit gefundenen PCs, Fernbedienung mit Medienleiste und Touchpad',
        'Bildschirmansicht des PCs, virtuelle Tastatur und Live-Werte von CPU, GPU, RAM und Netzwerk',
        'Lautstärkemixer pro App, OBS-Steuerung und Präsentationsmodus',
        'Controller-Modus: das Handy wird zum Xbox-Controller für Spiele am PC',
        'Controller-Editor: jede Taste und jeder Stick lässt sich verschieben, skalieren oder ausblenden',
        'Eigene Tasten frei im Raster anordnen, Symbol wählen, Energie-Aktionen mit Rückfrage',
        'Einstellungen: Maus und Scrollen, Tabs ein- und ausblenden, Layout-Profile',
        'Drei Stile für dieselbe Oberfläche: Standard, Futuristisch, Minimalistisch',
        'Android-App: das Handy selbst fernsteuern lassen, Bluetooth-Controller, Verbindungsmenü',
        'Zweiter Monitor und Zeichentablett (Beta): Tablet als erweiterter Bildschirm oder Stift-Tablett für den PC',
      ])] },
    { id: 'yfremote-dev', repo: 'YannikFroehlich/YFRemote.Server', catalogKey: 'private:YannikFroehlich/YFRemote.Server', private: true,
      name: 'YFRemote Dev', icon: 'icons/win-yfremote.png', color: '#6366f1',
      summary: 'Develop-Vorabversion des Windows-Servers – parallel zur stabilen Version installierbar.',
      link: 'https://github.com/YannikFroehlich/YFRemote.Server/releases/tag/develop-build', needs: 'Windows 10 (1809) oder 11',
      description: 'Vorabversion (Branch develop) von YFRemote für Windows mit den neuesten Änderungen vor dem regulären Release. Installiert sich unter eigener ID (YFRemoteDev) parallel zur stabilen YFRemote-Version.' },
    { id: 'yftimetracker', repo: 'YannikFroehlich/YFTimeTracker', name: 'YFTimeTracker', icon: 'icons/win-yftimetracker.png', color: '#f97316',
      summary: 'Erfasst Spielzeit automatisch und erkennt alle gängigen Spiele-Launcher, komplett lokal.', link: 'https://github.com/YannikFroehlich/YFTimeTracker', needs: 'Windows 11 (22H2)',
      shots: [
        'Dashboard: laufendes Spiel, Spielzeit heute, diese Woche und insgesamt',
        'Statistiken: Spielzeit-Trend und Top-Spiele',
        'Zeitraumvergleich, Spielmuster und Kalender-Heatmap',
        'Jahresrückblick mit Monatsverlauf und Highlights',
        'Bibliothek mit Spielen aus allen Launchern, Tags und Favoriten',
        'Spieldetails mit Verlauf der letzten 30 Tage',
        'Sessions durchsuchen, ergänzen und als CSV exportieren',
      ].map((c, i) => [`screens/yftimetracker-${i + 1}.webp`, `screens/yftimetracker-${i + 1}.webp`, c]) },
    { id: 'yfappcenter', repo: 'YannikFroehlich/YFAppCenter', name: 'YFAppCenter', icon: 'icons/win-yfappcenter.png', color: '#8b5cf6',
      summary: 'Launcher, der Spiele aller Launcher und eigene Programme an einem Ort sammelt.', link: 'https://github.com/YannikFroehlich/YFAppCenter', needs: 'Windows 11',
      shots: [
        'Startseite mit Banner und laufendem Spiel',
        'Startseite mit Favoriten und eigenen Kategorien',
        'Spiele aus allen Launchern, filtern und sortieren',
        'Spielzeit aus YFTimeTracker: diese Woche, dieser Monat, insgesamt',
        'Eigene Programme und Verknüpfungen',
        'Store: meine Windows-Programme installieren und aktualisieren',
      ].map((c, i) => [`screens/yfappcenter-${i + 1}.webp`, `screens/yfappcenter-${i + 1}.webp`, c]) },
    { id: 'yfmirror', repo: 'YannikFroehlich/YFMirror', name: 'YFMirror', icon: 'icons/win-yfmirror.png', color: '#38bdf8',
      summary: 'Android-Handy oder -Tablet per USB oder WLAN auf dem PC anzeigen und steuern.', link: 'https://github.com/YannikFroehlich/YFMirror', needs: 'Windows 10 oder 11',
      description: 'Spiegelt Bild und Ton von Android-Geräten auf den PC und steuert sie mit Maus und Tastatur, per USB oder WLAN. Mit Profilen pro Gerät, einzelnen Apps in eigenem Fenster und der Handykamera als Bildquelle. Basiert auf scrcpy; auf dem Gerät muss nur USB-Debugging aktiviert sein.' },
    { id: 'labryothek', repo: 'YannikFroehlich/Labryothek-Godot', name: 'Labryothek', icon: 'icons/win-labryothek.png', color: '#d9a441', manual: true,
      summary: 'Horror-Labyrinth in 3D: mit der Fackel durch eine verfluchte Bibliothek, auf der Flucht vor dem Geist.', link: 'https://yfserver.de/projects/labryothek/', needs: 'Windows 10 oder 11',
      description: 'Finde in einer verfluchten Bibliothek das goldene Buch, bevor der Geist dich findet. Jedes Labyrinth ist neu, mit geschwungenen Gängen und eingerichteten Räumen, in drei Schwierigkeiten oder als Turm mit mehreren Etagen. Dazu Schlüssel und Türen, eine Fackel, die herunterbrennt, ein zweiter, blinder Geist, tägliche Labyrinthe, Karten-Codes und ein kurzes Tutorial. Sieben Sprachen, spielbar mit Maus und Tastatur oder Controller.',
      shots: portfolio('labryothek', [
        'Kaminzimmer mit Ledersessel und einer verschlossenen Tür',
        'Der Geist jagt durch den Gang, am Bildrand läuft Tinte herein',
        'Mondlicht fällt durch ein Fenster in einen langen Büchergang',
        'Archiv mit Schriftrollen, Karten und Kronleuchter',
        'Lesezimmer mit Globus, Leiter und Spinnweben',
        'Links die Spielfigur mit Fackel, rechts der Geist',
      ]) },
  ];
  let windows = {};
  let privateWindows = {};
  const winKey = (w) => w.catalogKey || w.repo;
  const winRelease = (w) => (w.private ? privateWindows[w.repo] : windows[w.repo]);
  const visibleWindows = () => WINDOWS.filter((w) => !w.private || privateWindows[w.repo]);
  let downloads = {};   // {pkg: {versionCode: n}} from repo.yfserver.de/stats.json (counted by the worker)
  let downloadsJson = '{}';
  // App colors as on yfserver.de; unknown apps get the neutral text color
  const COLORS = {
    'de.yfserver.yfremote': '#6366f1',
    'de.yfserver.yfremote.dev': '#6366f1',
    'io.github.yannikfroehlich.frontlineforge': '#ef4444',
    'de.yfserver.paint': '#ec4899',
    'de.yfserver.notes': '#29b6f6',
    'com.yfroe.songquiz': '#f59e0b',
    'de.yfserver.stadttycoon': '#b45309',
    'de.yfserver.blockypuzz': '#5b4fd6',
    'de.yfserver.stackyup': '#8b5cf6',
    'de.yfserver.lunora': '#c2a276',
    [STORE_APP]: '#22c55e',
  };
  // Android permissions in plain words; several technical ones share a label. null = internal, not shown.
  const PERMS = [
    [/\.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION$/, null],
    [/^android\.permission\.(INTERNET|ACCESS_NETWORK_STATE|ACCESS_WIFI_STATE)$/, 'Internet'],
    [/^android\.permission\.(REQUEST_INSTALL_PACKAGES|UPDATE_PACKAGES_WITHOUT_USER_ACTION|ENFORCE_UPDATE_OWNERSHIP)$/, 'Apps installieren und aktualisieren'],
    [/^android\.permission\.QUERY_ALL_PACKAGES$/, 'Installierte Apps sehen'],
    [/^android\.permission\.FOREGROUND_SERVICE/, 'Im Hintergrund weiterlaufen'],
    [/^android\.permission\.POST_NOTIFICATIONS$/, 'Benachrichtigungen'],
    [/^android\.permission\.RECEIVE_BOOT_COMPLETED$/, 'Beim Gerätestart starten'],
    [/^android\.permission\.VIBRATE$/, 'Vibration'],
    [/^android\.permission\.BLUETOOTH/, 'Bluetooth'],
    [/^android\.permission\.(RECORD_AUDIO|MODIFY_AUDIO_SETTINGS)$/, 'Mikrofon'],
    [/^android\.permission\.CAMERA$/, 'Kamera'],
    [/^android\.permission\.(ACCESS_FINE_LOCATION|ACCESS_COARSE_LOCATION)$/, 'Standort'],
    [/^android\.permission\.(READ|WRITE)_EXTERNAL_STORAGE$|^android\.permission\.READ_MEDIA_/, 'Fotos und Dateien'],
  ];
  const permissions = (manifest) => [...new Set([...(manifest.usesPermission || []), ...(manifest.usesPermissionSdk23 || [])]
    .map(({ name }) => { const hit = PERMS.find(([re]) => re.test(name)); return hit ? hit[1] : name.split('.').pop(); })
    .filter(Boolean))];
  const ANDROID = { 21: '5', 23: '6', 24: '7', 26: '8', 28: '9', 29: '10', 30: '11', 31: '12', 33: '13', 34: '14', 35: '15', 36: '16' };

  const native = window.YFNative;
  // Read here, not only pushed by the app: an inset change before the page loaded would otherwise be lost
  if (native?.statusBar) document.documentElement.style.setProperty('--st-top', `${native.statusBar()}px`);
  // Keep Android system bar icons & background in sync with the page's light/dark theme toggle
  if (native?.setTheme) {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const syncTheme = () => {
      const t = document.documentElement.dataset.theme;
      native.setTheme(t === 'dark' || (t !== 'light' && mq.matches));
    };
    syncTheme();
    new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    mq.addEventListener('change', syncTheme);
  }
  const win = !native && window.chrome?.webview;
  const SELF = 'YannikFroehlich/YFAppCenter'; // the host: updates itself, the store never runs its installer
  let winInstalled = {}; // repo -> installed version, from YFAppCenter
  const winBusy = {};    // repo -> download progress 0..1, or 'install'
  const winError = {};   // repo -> why the last install failed
  let winLoaded = false;
  const view = document.getElementById('view');
  const root = document.documentElement;
  document.body.classList.toggle('is-app', !!native);
  document.body.classList.toggle('is-win', !!win);
  // Google Analytics (yf-analytics.js runs after this file) only on the website, not in the Android app or YFAppCenter
  if (native || win) document.querySelector('script[data-id]')?.removeAttribute('data-id');

  // Web login for the private/develop repo (Android app uses native.account/login/logout instead)
  const WEB_AUTH_KEY = 'yfstore.private';
  const LOGIN_OPEN_KEY = 'yfstore.login';
  let webAuth = (() => { try { return JSON.parse(localStorage.getItem(WEB_AUTH_KEY) || 'null'); } catch { return null; } })();
  let webLoginError = null;
  const privateBlobs = new Map(); // url -> objectURL for private icons/screenshots in web mode

  function webAccount() {
    return { user: webAuth?.user || null, loggedIn: !!webAuth?.token, error: webLoginError };
  }
  function currentAccount() {
    return native ? JSON.parse(native.account()) : webAccount();
  }
  async function webBlobUrl(url) {
    if (!webAuth?.token || !url.startsWith(`${PRIVATE_REPO}/`)) return url;
    if (privateBlobs.has(url)) return privateBlobs.get(url);
    try {
      const r = await fetch(url, { headers: { Authorization: `Basic ${webAuth.token}` } });
      if (!r.ok) return url;
      const obj = URL.createObjectURL(await r.blob());
      privateBlobs.set(url, obj);
      return obj;
    } catch { return url; }
  }
  async function downloadPrivateWeb(url, fileName, btn) {
    if (!webAuth?.token) return;
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = 'Lädt …';
    try {
      const r = await fetch(url, { headers: { Authorization: `Basic ${webAuth.token}` } });
      if (r.status === 401) {
        webLoginError = 'Anmeldung abgelaufen – bitte erneut anmelden.';
        webAuth = null;
        localStorage.removeItem(WEB_AUTH_KEY);
        render();
        return;
      }
      if (!r.ok) throw new Error(r.status);
      const blob = await r.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } catch {
      alert('Download fehlgeschlagen.');
    } finally {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
  const repoChip = (app) => (app.repo === 'private' ? `<span class="yf-chip">${app.pkg.endsWith('.dev') ? 'develop' : 'privat'}</span>` : '');

  let apps = null;      // null = loading, [] = empty
  let failed = false;
  let installed = {};
  let held = {};        // packageName -> versionCode the user went back to (no automatic updates)
  let conflicts = [];   // installed with another signing key (native.conflicts)
  const busy = {};      // packageName -> download/install progress 0..1, or 'confirm'
  const justDone = {};  // packageName -> timestamp when install finished (for completion pulse)
  let query = '', category = ''; // search and category filter of the app list ('' = all)
  const CATEGORIES = { Games: 'Spiele', Graphics: 'Grafik', Office: 'Büro', System: 'System' };

  // ---------- data ----------
  const pick = (o) => o && (o.de ?? o['de-DE'] ?? o['en-US'] ?? Object.values(o)[0]);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // Downloads of one version, or of all versions of an app
  const dl = (pkg, code) => (code == null ? Object.values(downloads[pkg] || {}).reduce((a, b) => a + b, 0) : downloads[pkg]?.[code] || 0);
  const count = (n) => `${n} ${n === 1 ? 'Download' : 'Downloads'}`;
  const mb = (bytes) => `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0).replace('.', ',')} MB`;
  const date = (ms) => new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric' }).format(ms);
  const android = (sdk) => {
    const key = Object.keys(ANDROID).map(Number).filter((k) => k <= sdk).pop();
    return key ? `Android ${ANDROID[key]}+` : '';
  };

  function toApps(repos) {
    const list = [];
    for (const { id, base, index, notes = {} } of repos) {
      for (const [pkg, { metadata: m, versions }] of Object.entries(index.packages || {})) {
        const vs = Object.values(versions).sort((a, b) => b.manifest.versionCode - a.manifest.versionCode)
          .map((v) => ({ ...v, notes: notes[pkg]?.[v.manifest.versionCode] || pick(v.whatsNew) || '' }));
        if (!vs.length) continue;
        list.push({
          pkg, repo: id, base,
          name: pick(m.name) || pkg, summary: pick(m.summary) || '', description: pick(m.description) || '',
          icon: pick(m.icon)?.name ? base + pick(m.icon).name : 'icon.svg',
          shots: (pick(m.screenshots?.phone) || []).map((f) => base + f.name),
          categories: m.categories || [],
          source: m.sourceCode, web: m.webSite, updated: m.lastUpdated || vs[0].added,
          color: COLORS[pkg] || 'var(--yf-text)', versions: vs, latest: vs[0],
        });
      }
    }
    return list.sort((a, b) => (a.pkg === STORE_APP) - (b.pkg === STORE_APP) || b.updated - a.updated);
  }

  async function load() {
    failed = false;
    // Download counts are optional decoration: never block or fail the store on them
    fetch(`${REPO.replace(/\/repo$/, '')}/stats.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {}))
      .then((d) => {
        const next = JSON.stringify(d);
        if (next === downloadsJson) return;
        downloadsJson = next;
        downloads = d;
        // Do not wipe the DOM mid-progress/completion animation; next route change or refresh shows updated counts
        if (apps && !Object.keys(busy).length && !Object.values(justDone).some((t) => Date.now() - t < 1800)) render();
      }).catch(() => {});
    try {
      if (native) {
        installed = JSON.parse(native.installed() || '{}');
        held = JSON.parse(native.held?.() || '{}');
        conflicts = JSON.parse(native.conflicts?.() || '[]');
        const repos = JSON.parse(native.repos() || '[]');
        apps = repos.length ? toApps(repos) : null; // first start: nothing cached yet, the app fetches and calls refresh()
      } else {
        const res = await fetch(`${REPO}/index-v2.json`, { cache: 'no-cache' });
        if (!res.ok) throw new Error(res.status);
        // Changelogs are optional: the store works without them
        const notes = await fetch(`${REPO}/changelogs.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
        const repos = [{ id: 'public', base: REPO, index: await res.json(), notes }];
        if (webAuth?.token) {
          const auth = { Authorization: `Basic ${webAuth.token}` };
          const pres = await fetch(`${PRIVATE_REPO}/index-v2.json`, { cache: 'no-cache', headers: auth });
          if (pres.status === 401) {
            webLoginError = 'Benutzername oder Passwort stimmt nicht.';
            webAuth = null;
            localStorage.removeItem(WEB_AUTH_KEY);
          } else if (pres.ok) {
            webLoginError = null;
            const pnotes = await fetch(`${PRIVATE_REPO}/changelogs.json`, { cache: 'no-cache', headers: auth })
              .then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
            repos.push({ id: 'private', base: PRIVATE_REPO, index: await pres.json(), notes: pnotes });
          }
        }
        apps = toApps(repos);
        if (webAuth?.token) {
          await Promise.all(apps.filter((a) => a.repo === 'private').map(async (a) => {
            if (a.icon.startsWith(`${PRIVATE_REPO}/`)) a.icon = await webBlobUrl(a.icon);
          }));
        }
      }
    } catch (e) {
      console.error(e);
      failed = true;
    }
    if (!native) {
      // One more try after a moment: in YFAppCenter's WebView2 this request sometimes failed once as a CORS error
      const get = () => fetch(`${REPO}/windows.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)));
      windows = await get().catch(() => new Promise((ok) => setTimeout(ok, 1500)).then(get)).catch(() => ({}));
      if (webAuth?.token) {
        privateWindows = await fetch(`${PRIVATE_REPO}/windows.json`, { cache: 'no-cache', headers: { Authorization: `Basic ${webAuth.token}` } })
          .then((r) => {
            if (r.status === 401) {
              webLoginError = 'Benutzername oder Passwort stimmt nicht.';
              webAuth = null;
              localStorage.removeItem(WEB_AUTH_KEY);
              return {};
            }
            return r.ok ? r.json() : {};
          }).catch(() => ({}));
      } else {
        privateWindows = {};
      }
      winLoaded = true;
      if (win) win.postMessage({ act: 'hello', auth: webAuth?.token || null });
    }
    render();
  }

  // ---------- state of an app (only in the Android app) ----------
  function state(app) {
    const have = installed[app.pkg];
    if (busy[app.pkg] === 'confirm') return { key: 'busy', text: 'Wartet auf Bestätigung' };
    if (busy[app.pkg] >= 1) return { key: 'busy', text: 'Installiert …' };
    if (busy[app.pkg] != null) return { key: 'busy', text: `Lädt … ${Math.round(busy[app.pkg] * 100)} %` };
    if (have == null) return { key: 'new', text: 'Nicht installiert', action: 'Installieren' };
    if (conflicts.includes(app.pkg)) return { key: 'conflict', text: 'Andere Signatur · erst deinstallieren', action: 'Deinstallieren' };
    const name = (code) => app.versions.find((v) => v.manifest.versionCode === code)?.manifest.versionName || code;
    if (held[app.pkg] != null && have < app.latest.manifest.versionCode) return { key: 'held', text: `Bei ${name(have)} geblieben`, action: 'Aktualisieren' };
    if (have < app.latest.manifest.versionCode) return { key: 'update', text: `Update auf ${app.latest.manifest.versionName}`, action: 'Aktualisieren' };
    return { key: 'ok', text: `Installiert · ${app.latest.manifest.versionName}`, action: 'Öffnen' };
  }

  function actionButton(app, cls) {
    if (!native) {
      if (app.repo === 'private') {
        const fileName = `${app.pkg}_${app.latest.manifest.versionName}.apk`;
        return `<button class="${cls}" type="button" data-act="web-download" data-url="${esc(app.base + app.latest.file.name)}" data-name="${esc(fileName)}">APK herunterladen <span class="yf-faint">${mb(app.latest.file.size)}</span></button>`;
      }
      return `<a class="${cls}" href="${esc(app.base + app.latest.file.name)}" download>APK herunterladen <span class="yf-faint">${mb(app.latest.file.size)}</span></a>`;
    }
    const s = state(app);
    // Waiting for Android's confirmation: tappable, so a cancelled or hidden confirm screen can be opened again
    if (busy[app.pkg] === 'confirm') return `<button class="${cls} st-confirm" type="button" data-act="install" data-pkg="${esc(app.pkg)}">Bestätigen</button>`;
    if (s.key === 'busy') {
      const p = typeof busy[app.pkg] === 'number' ? Math.max(0, Math.min(1, busy[app.pkg])) : 1;
      const installing = typeof busy[app.pkg] === 'number' && busy[app.pkg] >= 1;
      return `<button class="${cls} st-busy${installing ? ' st-installing' : ''}" type="button" disabled data-busy-pkg="${esc(app.pkg)}" style="--p:${p}"><span class="st-fill" aria-hidden="true"></span><span class="st-lbl">${installing ? '<span class="st-spin" aria-hidden="true"></span>' : ''}<span class="st-txt">${esc(s.text)}</span></span></button>`;
    }
    const act = s.key === 'ok' ? 'open' : s.key === 'conflict' ? 'uninstall-conflict' : 'install';
    const doneCls = justDone[app.pkg] && Date.now() - justDone[app.pkg] < 1800 ? ' st-done' : '';
    const check = doneCls ? '<svg class="st-check" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.4l3.1 3.1 6.5-6.8"/></svg>' : '';
    return `<button class="${cls}${doneCls}" type="button" data-act="${act}" data-pkg="${esc(app.pkg)}">${check}<span>${esc(s.action)}</span></button>`;
  }

  // ---------- views ----------
  function overview() {
    if (win) return winOverview();
    if (failed) return `<section class="st-hero"><h1 class="yf-rise" style="--i:1">Apps.</h1>
      <p class="yf-notice yf-rise" style="--i:2">Der Store ist gerade nicht erreichbar.<button class="yf-link st-retry" type="button" data-act="retry">Erneut versuchen</button></p></section>`;
    if (!apps) return `<section class="st-hero"><h1 class="yf-rise" style="--i:1">Apps.</h1><p class="yf-sub yf-rise" style="--i:2">Wird geladen …</p></section>
      <div class="yf-grid">${'<div class="st-skel"></div>'.repeat(4)}</div>`;

    const shown = apps.filter((a) => native || a.pkg !== STORE_APP);
    const updates = native ? pending(shown) : []; // same count as the "Updates" box, downloading ones included
    const newest = Math.max(...apps.map((a) => a.updated));
    const storeApp = !native && apps.find((a) => a.pkg === STORE_APP);
    const eyebrow = updates.length
      ? `<span class="yf-dot is-warn"></span>${updates.length === 1 ? '1 Update verfügbar' : `${updates.length} Updates verfügbar`}`
      : `<span class="yf-dot"></span>${shown.length} Apps · zuletzt aktualisiert ${date(newest)}`;

    return `<section class="st-hero">
        <p class="yf-eyebrow yf-rise" style="--i:1">${eyebrow}</p>
        <h1 class="yf-rise" style="--i:2">Apps.</h1>
        <p class="yf-sub yf-rise" style="--i:3">${native ? 'Alles an einem Ort, Updates kommen von selbst.' : 'Meine Android-Apps, signiert und immer in der neuesten Version.'}</p>
        ${storeApp ? `<div class="st-get yf-rise" style="--i:4"><img src="${esc(storeApp.icon)}" alt=""><div><b>YFAppstore fürs Handy</b><span class="yf-muted">Alle Apps an einem Ort, Updates installieren sich von selbst.</span></div>${actionButton(storeApp, 'yf-btn is-primary is-inline')}</div>` : ''}
      </section>
      ${updatesList(shown)}
      ${native && pending(shown).length ? '<h2 class="st-h2 st-h2-apps yf-rise" style="--i:5">Alle Apps</h2>' : ''}
      ${finder(shown)}
      <main class="yf-grid">${shown.filter(matches).map(card).join('') || '<p class="yf-muted st-none">Keine App gefunden.</p>'}</main>
      ${!native && !query && !category ? windowsList() : ''}`;
  }

  // In YFAppCenter: only the Windows apps, with install state
  function winOverview() {
    if (!winLoaded) return `<section class="st-hero"><h1 class="yf-rise" style="--i:1">Programme.</h1><p class="yf-sub yf-rise" style="--i:2">Wird geladen …</p></section>`;
    if (!Object.keys(windows).length) return `<section class="st-hero"><h1 class="yf-rise" style="--i:1">Programme.</h1>
      <p class="yf-notice yf-rise" style="--i:2">Der Store ist gerade nicht erreichbar.<button class="yf-link st-retry" type="button" data-act="retry">Erneut versuchen</button></p></section>`;
    const list = visibleWindows();
    const ups = list.filter((w) => {
      const k = winKey(w), r = winRelease(w);
      return w.repo !== SELF && winInstalled[k] && r && newer(r.version, winInstalled[k]);
    }).length;
    return `<section class="st-hero">
        <p class="yf-eyebrow yf-rise" style="--i:1">${ups ? `<span class="yf-dot is-warn"></span>${ups === 1 ? '1 Update verfügbar' : `${ups} Updates verfügbar`}` : `<span class="yf-dot"></span>${list.length} Programme`}</p>
        <h1 class="yf-rise" style="--i:2">Programme.</h1>
        <p class="yf-sub yf-rise" style="--i:3">Mit einem Klick installieren, danach aktualisieren sich die meisten selbst.</p>
      </section>
      ${windowsList()}`;
  }

  // Version strings like 2.74.2 or 2.74.2-dev.123: true when a is newer than b
  const newer = (a, b) => {
    const split = (s) => {
      const [core, pre = ''] = String(s).split('-');
      const nums = core.split('.').map(Number);
      const dev = Number((pre.match(/\d+/) || [0])[0]);
      return { nums, pre, dev };
    };
    const x = split(a), y = split(b);
    for (let i = 0; i < 3; i++) if ((x.nums[i] || 0) !== (y.nums[i] || 0)) return (x.nums[i] || 0) > (y.nums[i] || 0);
    if (x.pre && y.pre) return x.dev > y.dev;
    return !x.pre && !!y.pre;
  };

  // State text and button of a Windows app inside YFAppCenter
  function winState(w, r) {
    const k = winKey(w);
    const have = winInstalled[k], p = winBusy[k];
    const act = (a, text) => `<button class="yf-chip st-chip-act" type="button" data-act="win-${a}" data-repo="${esc(k)}">${text}</button>`;
    if (p != null) {
      const installing = p === 'install';
      const frac = installing ? 1 : Math.max(0, Math.min(1, Number(p) || 0));
      const text = installing ? 'Installiert …' : `Lädt … ${Math.round(frac * 100)} %`;
      return { text, button: `<button class="yf-chip st-chip-act st-busy${installing ? ' st-installing' : ''}" type="button" disabled data-busy-repo="${esc(k)}" style="--p:${frac}"><span class="st-fill" aria-hidden="true"></span><span class="st-lbl">${installing ? '<span class="st-spin" aria-hidden="true"></span>' : ''}<span class="st-txt">${text}</span></span></button>` };
    }
    if (!r) return { text: 'Download auf der Website', button: `<a class="yf-chip st-chip-act" href="${esc(w.link)}">Website ↗</a>` };
    const error = winError[k] ? `Fehlgeschlagen: ${winError[k]}` : '';
    if (w.repo === SELF) return { text: have ? `Installiert · ${have}` : 'Läuft gerade', button: '' };
    if (!have) return { text: error || 'Nicht installiert', button: act('install', 'Installieren') };
    if (newer(r.version, have)) return { text: error || `Update auf ${r.version}`, button: act('install', 'Aktualisieren'), update: true };
    return { text: `Installiert · ${have}`, button: act('open', 'Öffnen') };
  }

  // Website: the Windows apps with the newest installer from windows.json. In YFAppCenter: install, update, open.
  function windowsList() {
    const cards = visibleWindows().map((w) => {
      const k = winKey(w);
      const r = winRelease(w);
      const s = win ? winState(w, r) : null;
      const button = s ? s.button : r
        ? `<a class="yf-chip st-chip-act" href="${esc(r.url)}">Installer <span class="yf-faint">${mb(r.size)}</span></a>`
        : `<a class="yf-chip st-chip-act" href="${esc(w.link)}">Website ↗</a>`;
      const dot = s ? `<span class="yf-dot${s.update ? ' is-warn' : winInstalled[k] ? '' : ' st-off'}"></span>` : '';
      return `<article class="yf-app" style="--app: ${w.color}">
          <img src="${esc(w.icon)}" alt="">
          <div><a class="yf-app-name" href="#/win/${esc(w.id)}">${esc(w.name)}</a><span class="yf-app-desc">${esc(w.summary)}</span></div>
          <span class="yf-app-go" aria-hidden="true">→</span>
          <div class="yf-app-foot">
            <span class="yf-app-state">${dot}${s ? esc(s.text) : r ? `${esc(r.version)} · ${date(Date.parse(r.date))}` : 'Download auf der Website'}</span>
            <span class="yf-spacer"></span>${w.private ? '<span class="yf-chip">develop</span>' : ''}${button}
          </div>
        </article>`;
    }).join('');
    if (win) return `<div class="yf-grid">${cards}</div>`;
    return `<h2 class="st-h2 st-h2-win">Für Windows</h2>
      <p class="yf-small yf-muted st-win-note">Installieren sich mit dem Installer, danach aktualisieren sich die meisten selbst. Alle auf einmal: <a class="yf-link" href="https://github.com/YannikFroehlich/YFAppCenter">YFAppCenter</a> hat einen Store-Bereich.</p>
      <div class="yf-grid">${cards}</div>`;
  }

  // Detail page of a Windows app: like detail() for Android, with screenshots, facts and the install button
  function winDetail(w) {
    const r = winRelease(w);
    const s = win ? winState(w, r) : null;
    const main = s ? s.button.replace('yf-chip st-chip-act', 'yf-btn is-primary is-inline')
      : r ? `<a class="yf-btn is-primary is-inline" href="${esc(r.url)}">Installer herunterladen <span class="yf-faint">${mb(r.size)}</span></a>` : '';
    const shots = (w.shots || []).map(([full, thumb, c]) => `<a href="${esc(full)}" target="_blank" rel="noopener"><img src="${esc(thumb)}" alt="${esc(c)}" title="${esc(c)}" loading="lazy"></a>`).join('');
    const facts = [
      r && ['Version', esc(r.version)],
      r && ['Größe', mb(r.size)],
      r && ['Aktualisiert', date(Date.parse(r.date))],
      ['Benötigt', `${esc(w.needs)}, 64 Bit`],
      s && ['Status', esc(s.text)],
      ['Quellcode', `<a class="yf-link" href="https://github.com/${esc(w.repo)}">GitHub ↗</a>`],
      !w.link.startsWith('https://github.com/') && ['Projekt', `<a class="yf-link" href="${esc(w.link)}">${esc(w.link.replace(/^https:\/\//, ''))} ↗</a>`],
    ].filter(Boolean);
    return `<a class="yf-back yf-rise" style="--i:1" href="#/">${win ? 'Alle Programme' : 'Alle Apps'}</a>
      <section class="st-head yf-rise" style="--i:2">
        <img src="${esc(w.icon)}" alt="">
        <div><h1>${esc(w.name)}</h1><p class="yf-sub">${esc(w.summary)}</p></div>
      </section>
      <div class="st-actions yf-rise" style="--i:3">${main}<span class="yf-chip">Windows</span>${w.private ? '<span class="yf-chip">develop</span>' : ''}</div>
      ${shots ? `<div class="st-shots yf-rise" style="--i:4">${shots}</div>` : ''}
      <div class="st-body">
        <article class="yf-prose st-desc yf-rise" style="--i:4"><p>${linkify(w.description || w.summary)}</p>
          <p class="yf-muted">${w.manual ? 'Neue Versionen gibt es hier und im Store von YFAppCenter.' : `Nach der ersten Installation aktualisiert sich ${esc(w.name)} selbst.`}</p></article>
        <dl class="st-facts yf-rise" style="--i:5">${facts.map(([k, val]) => `<dt>${k}</dt><dd>${val}</dd>`).join('')}</dl>
      </div>`;
  }

  // Search (name, summary, description) and category filter above the app list
  const fold = (t) => String(t).toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''); // "Ü" finds "u"
  const matches = (a) => (!category || a.categories.includes(category))
    && fold(`${a.name} ${a.summary} ${a.description}`).includes(fold(query.trim()));
  function finder(list) {
    const cats = [...new Set(list.flatMap((a) => a.categories))].sort((a, b) => (CATEGORIES[a] || a).localeCompare(CATEGORIES[b] || b, 'de'));
    const seg = (key, text) => `<button type="button" class="${category === key ? 'is-on' : ''}" data-act="category" data-cat="${esc(key)}" aria-pressed="${category === key}">${esc(text)}</button>`;
    return `<div class="st-find yf-rise" style="--i:5">
        <label class="st-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
          <input type="search" data-search value="${esc(query)}" placeholder="Apps durchsuchen" aria-label="Apps durchsuchen" autocomplete="off" enterkeyhint="search"></label>
        ${cats.length > 1 ? `<div class="yf-seg st-cats">${seg('', 'Alle')}${cats.map((c) => seg(c, CATEGORIES[c] || c)).join('')}</div>` : ''}
      </div>`;
  }

  // Apps with a newer version, including those whose update is downloading right now (they stay in the list until done)
  const pending = (list) => list.filter((a) => installed[a.pkg] != null && held[a.pkg] == null && installed[a.pkg] < a.latest.manifest.versionCode);

  // "Was ist neu" of every version between the installed one and the newest, under its update row
  function news(app) {
    const vs = app.versions.filter((v) => v.manifest.versionCode > installed[app.pkg] && v.notes);
    if (!vs.length) return '';
    const body = vs.map((v) => (vs.length > 1 ? `<h4>${esc(v.manifest.versionName)}</h4>` : '') + notesHtml(v.notes)).join('');
    return `<details class="st-notes st-up-notes"><summary>Was ist neu</summary><div class="yf-prose">${body}</div></details>`;
  }

  // App only: "Updates" box on the start page, one row per app with old -> new version and its own button
  function updatesList(list) {
    const ups = native ? pending(list) : [];
    if (!ups.length) return '';
    const from = (a) => a.versions.find((v) => v.manifest.versionCode === installed[a.pkg])?.manifest.versionName;
    const all = ups.filter((a) => busy[a.pkg] == null).length;
    return `<section class="st-updates yf-rise" style="--i:4">
        <div class="st-updates-head"><h2>Updates <span class="yf-faint">${ups.length}</span></h2>
          ${all > 1 ? '<button class="yf-btn is-primary is-inline" type="button" data-act="update-all">Alle aktualisieren</button>' : ''}</div>
        ${ups.map((a) => `<div class="st-up${busy[a.pkg] != null ? ' is-busy' : ''}" data-card-pkg="${esc(a.pkg)}" style="--app: ${a.color}">
          <a href="#/${esc(a.pkg)}"><img src="${esc(a.icon)}" alt=""></a>
          <a class="st-up-text" href="#/${esc(a.pkg)}"><b>${esc(a.name)}</b>
            <span class="yf-faint">${from(a) ? `${esc(from(a))} → ` : ''}${esc(a.latest.manifest.versionName)} · ${mb(a.latest.file.size)}</span></a>
          ${actionButton(a, 'yf-btn is-inline st-up-btn')}
        </div>${news(a)}`).join('')}
      </section>`;
  }

  // Android app only: the popups behind the shield (login for the private repo) and gear (settings) icons
  const popHead = (title) => `<div class="st-pop-head"><h2>${title}</h2>
      <button class="yf-icon-btn" type="button" data-act="close-pop" title="Schließen" aria-label="Schließen">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;

  function loginPanel() {
    const acc = currentAccount();
    return popHead('Private & Develop-Apps') + (acc.loggedIn
      ? `<p class="st-line">Angemeldet als <b>${esc(acc.user)}</b>. Private &amp; Develop-Apps erscheinen in der Übersicht.
          <button class="yf-link st-retry" type="button" data-act="logout">Abmelden</button></p>
         ${acc.error ? `<p class="yf-notice">${esc(acc.error)}</p>` : ''}`
      : `<form class="st-login" data-form="login" autocomplete="on">
          <p class="yf-sub">Mit Benutzer und Passwort des privaten Repos anmelden, um Develop- und private Apps zu sehen.</p>
          ${acc.error ? `<p class="yf-notice">${esc(acc.error)}</p>` : ''}
          <div class="yf-field"><label for="st-user">Benutzer</label><input id="st-user" name="user" autocomplete="username" autocapitalize="none" placeholder=" " required></div>
          <div class="yf-field"><label for="st-pass">Passwort</label><input id="st-pass" name="pass" type="password" autocomplete="current-password" placeholder=" " required></div>
          <button class="yf-btn is-primary" type="submit">Anmelden</button>
        </form>`);
  }

  function settingsPanel() {
    const set = JSON.parse(native.settings());
    const toggle = (key, title, hint) => `<label class="yf-switch st-toggle"><input type="checkbox" role="switch" data-set="${key}"${set[key] ? ' checked' : ''}>
        <span><b>${title}</b><span class="yf-muted">${hint}</span></span></label>`;
    return popHead('Einstellungen')
      + toggle('autoUpdate', 'Updates automatisch installieren', set.silentPossible ? 'Mit Fortschritt in der Benachrichtigung. Apps, die nicht über YFAppstore kamen, fragt Android einmal.' : 'Braucht Android 12; hier kommt stattdessen eine Benachrichtigung.')
      + toggle('wifiOnly', 'Nur im WLAN', 'Im Hintergrund nur über WLAN nach Updates suchen und laden.')
      + historyList()
      + `<p class="yf-small yf-faint">YFAppstore ${esc(set.version)} · sucht alle 30 Minuten nach Updates</p>`;
  }

  // Last installs and failures with their reason (YFNative.history, missing in older store versions)
  function historyList() {
    if (typeof native.history !== 'function') return '';
    let list = [];
    try { list = JSON.parse(native.history() || '[]').reverse().slice(0, 10); } catch { return ''; }
    if (!list.length) return '';
    const when = (t) => new Date(t).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
    return `<h3 class="st-hist-h">Verlauf</h3><ul class="st-hist">${list.map((h) => {
      const app = (apps || []).find((a) => a.pkg === h.pkg);
      const ver = app?.versions.find((v) => v.manifest.versionCode === h.code)?.manifest.versionName || '';
      const what = h.ok ? (h.auto ? 'automatisch aktualisiert' : 'installiert') : 'fehlgeschlagen';
      return `<li><span class="yf-dot${h.ok ? '' : ' is-warn'}"></span><span><b>${esc(app?.name || h.pkg)} ${esc(ver)}</b> ${what}
        <span class="yf-faint">· ${when(h.t)}</span>${!h.ok && h.msg ? `<span class="yf-muted st-hist-msg">${esc(h.msg)}</span>` : ''}</span></li>`;
    }).join('')}</ul>`;
  }

  function card(app, i) {
    const s = native ? state(app) : null;
    const dot = s ? `<span class="yf-dot${s.key === 'update' ? ' is-warn' : s.key === 'new' ? ' st-off' : ''}"></span>` : '';
    return `<article class="yf-app yf-rise${busy[app.pkg] != null ? ' is-busy' : ''}" data-card-pkg="${esc(app.pkg)}" style="--i:${i + 5}; --app: ${app.color}">
        <img src="${esc(app.icon)}" alt="">
        <div><a class="yf-app-name" href="#/${esc(app.pkg)}">${esc(app.name)}</a><span class="yf-app-desc">${esc(app.summary)}</span></div>
        <span class="yf-app-go" aria-hidden="true">→</span>
        <div class="yf-app-foot">
          <span class="yf-app-state">${dot}<span data-state-pkg="${esc(app.pkg)}">${esc(s ? s.text : app.latest.manifest.versionName)}</span></span>
          <span class="yf-spacer"></span>
          ${repoChip(app)}
          ${native && s.action && s.key !== 'ok' ? actionButton(app, 'yf-chip st-chip-act') : `<span class="yf-hide-sm">${mb(app.latest.file.size)}</span>`}
        </div>
      </article>`;
  }

  // Plain text from the metadata: https URLs become links
  const linkify = (t) => esc(t).replace(/https:\/\/[^\s<]*[^\s<.,)]/g, (u) => `<a href="${u}">${u.replace(/^https:\/\//, '')}</a>`);

  // "Was ist neu" of a version (release notes or commit subjects, see scripts/update.sh): a small Markdown subset,
  // blocks of "- "/"* " lines become lists, "### " a heading, **bold** and `code` inline.
  function notesHtml(text) {
    const inline = (t) => linkify(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
    return text.trim().split(/\n\s*\n/).map((block) => {
      const lines = block.trim().split('\n').filter((l) => !/^-{3,}$/.test(l.trim())); // "---" separators
      if (!lines.length) return '';
      block = lines.join('\n');
      if (/^#+ /.test(lines[0]) && lines.length === 1) return `<h4>${inline(lines[0].replace(/^#+ /, ''))}</h4>`;
      if (lines.every((l) => /^\s*[-*] /.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*] /, ''))}</li>`).join('')}</ul>`;
      return `<p>${inline(block.trim())}</p>`;
    }).join('');
  }

  // A version in the list: what is new, and (app) "Installieren" for another version than the installed one
  function versionRow(app, ver, i) {
    const code = ver.manifest.versionCode, have = native ? installed[app.pkg] : null;
    const notes = ver.notes;
    let act = '';
    if (!native) {
      if (app.repo === 'private') {
        const fileName = `${app.pkg}_${ver.manifest.versionName}.apk`;
        act = `<button class="yf-chip st-chip-act" type="button" data-act="web-download" data-url="${esc(app.base + ver.file.name)}" data-name="${esc(fileName)}">APK</button>`;
      } else act = `<a class="yf-chip st-chip-act" href="${esc(app.base + ver.file.name)}" download>APK</a>`;
    }
    else if (have === code) act = '<span class="yf-chip">installiert</span>';
    else if (i > 0 && app.pkg !== STORE_APP && typeof native.installVersion === 'function' && busy[app.pkg] == null) {
      act = `<button class="yf-chip st-chip-act" type="button" data-act="install-version" data-pkg="${esc(app.pkg)}" data-code="${code}" data-name="${esc(ver.manifest.versionName)}">Diese installieren</button>`;
    }
    return `<li class="yf-post st-ver">
        <span class="yf-post-t">${esc(ver.manifest.versionName)}</span>
        <span class="yf-post-d">${mb(ver.file.size)} · ${android(ver.manifest.usesSdk?.minSdkVersion)}${dl(app.pkg, ver.manifest.versionCode) ? ` · ${count(dl(app.pkg, ver.manifest.versionCode))}` : ''}</span>
        <time>${date(ver.added)}</time>
        ${notes ? `<details class="st-notes"${i === 0 ? ' open' : ''}><summary>Was ist neu</summary><div class="yf-prose">${notesHtml(notes)}</div></details>` : ''}
        ${act ? `<div class="st-ver-act">${act}</div>` : ''}
      </li>`;
  }

  function detail(app) {
    const v = app.latest;
    const facts = [
      ['Version', `${esc(v.manifest.versionName)} <span class="yf-faint">(${v.manifest.versionCode})</span>`],
      ['Größe', mb(v.file.size)],
      dl(app.pkg) && ['Downloads', String(dl(app.pkg)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')],
      ['Aktualisiert', date(v.added)],
      ['Benötigt', android(v.manifest.usesSdk?.minSdkVersion) || '–'],
      ['Paket', `<code>${esc(app.pkg)}</code>`],
      app.source && ['Quellcode', `<a class="yf-link" href="${esc(app.source)}">GitHub ↗</a>`],
      app.web && ['Projekt', `<a class="yf-link" href="${esc(app.web)}">${esc(app.web.replace(/^https:\/\//, ''))} ↗</a>`],
    ].filter(Boolean);
    // Plain text from the metadata: blank lines are paragraphs, https URLs become links
    const paragraphs = app.description.split(/\n\s*\n/).map((p) => `<p>${linkify(p.trim())}</p>`).join('');
    const perms = permissions(v.manifest);
    return `<a class="yf-back yf-rise" style="--i:1" href="#/">Alle Apps</a>
      <section class="st-head yf-rise" style="--i:2">
        <img src="${esc(app.icon)}" alt="">
        <div>
          <h1>${esc(app.name)}</h1>
          <p class="yf-sub">${esc(app.summary)}</p>
        </div>
      </section>
      <div class="st-actions yf-rise" style="--i:3">
        ${actionButton(app, 'yf-btn is-primary is-inline')}
        ${native && installed[app.pkg] != null && app.pkg !== STORE_APP && typeof native.uninstall === 'function' && !conflicts.includes(app.pkg)
          ? `<button class="yf-btn is-inline st-uninstall" type="button" data-act="uninstall" data-pkg="${esc(app.pkg)}">Deinstallieren</button>` : ''}
        ${app.repo === 'private' ? '<span class="yf-chip">privat</span>' : ''}
      </div>
      ${native && held[app.pkg] != null && installed[app.pkg] < v.manifest.versionCode
        ? '<p class="yf-small yf-faint st-held yf-rise" style="--i:3">Ältere Version installiert: automatische Updates sind für diese App pausiert, bis du sie aktualisierst.</p>' : ''}
      ${app.shots.length ? `<div class="st-shots yf-rise" style="--i:4">${app.shots.map((src) => `<a href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="Screenshot" loading="lazy"></a>`).join('')}</div>` : ''}
      <div class="st-body">
        <article class="yf-prose st-desc yf-rise" style="--i:4">${paragraphs}</article>
        <dl class="st-facts yf-rise" style="--i:5">${facts.map(([k, val]) => `<dt>${k}</dt><dd>${val}</dd>`).join('')}</dl>
      </div>
      <h2 class="st-h2 yf-rise" style="--i:6">Berechtigungen</h2>
      <p class="st-perms yf-rise" style="--i:6">${perms.length ? perms.map((p) => `<span class="yf-chip">${esc(p)}</span>`).join('') : '<span class="yf-muted">Keine besonderen Berechtigungen</span>'}</p>
      <h2 class="st-h2 yf-rise" style="--i:6">Versionen</h2>
      <ul class="yf-posts st-versions yf-rise" style="--i:7">${app.versions.map((ver, i) => versionRow(app, ver, i)).join('')}</ul>`;
  }

  // ---------- render + routing ----------
  const glow = (c) => (c ? root.style.setProperty('--yf-glow', `color-mix(in srgb, ${c} 38%, transparent)`) : root.style.removeProperty('--yf-glow'));
  let lastRoute = null;

  function render() {
    const pkg = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    const w = pkg.startsWith('win/') && visibleWindows().find((x) => `win/${x.id}` === pkg);
    const app = !w && pkg && apps?.find((a) => a.pkg === pkg);
    // Typing in the search re-renders the list: keep the focus and cursor in the new input
    const typing = document.activeElement?.matches?.('[data-search]') ? document.activeElement.selectionStart : null;
    view.innerHTML = w ? winDetail(w) : app ? detail(app) : overview();
    const search = typing != null && view.querySelector('[data-search]');
    if (search) { search.focus(); search.setSelectionRange(typing, typing); }
    document.querySelector('[data-pop="login"]')?.classList.toggle('is-on', !!currentAccount().loggedIn);
    if (!native && app?.repo === 'private' && webAuth?.token) {
      view.querySelectorAll('.st-shots a').forEach(async (a) => {
        const raw = a.getAttribute('href');
        if (!raw?.startsWith(`${PRIVATE_REPO}/`)) return;
        const blobUrl = await webBlobUrl(raw);
        a.href = blobUrl;
        const img = a.querySelector('img');
        if (img) img.src = blobUrl;
      });
    }
    renderPop();
    document.title = app || w ? `${(app || w).name} · YFAppstore` : 'YFAppstore';
    glow(app || w ? (app || w).color : null);
    // Card spotlight and light color, as yfserver.js does for static cards
    view.querySelectorAll('.yf-app').forEach((c) => {
      c.addEventListener('pointermove', (e) => {
        const r = c.getBoundingClientRect();
        c.style.setProperty('--mx', `${e.clientX - r.left}px`);
        c.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
      c.addEventListener('pointerenter', () => glow(getComputedStyle(c).getPropertyValue('--app').trim()));
      c.addEventListener('pointerleave', () => glow(null));
    });
    // Only replay the entrance animation when the page changes, not on every progress update
    const route = app ? app.pkg : w ? pkg : '';
    if (route === lastRoute) view.querySelectorAll('.yf-rise').forEach((el) => el.classList.remove('yf-rise'));
    else scrollTo(0, 0);
    lastRoute = route;
  }

  // Screenshots open full screen in the page instead of the browser: swipe between them, tap or Back closes.
  // The history entry makes Android's Back (WebView goBack) close the viewer instead of leaving the page.
  const zoom = document.createElement('dialog');
  zoom.className = 'st-zoom';
  document.body.append(zoom);
  // shown: the viewer owns a history entry. Cleared as soon as closing starts, so a second tap during the
  // close animation does not go back once more (that left the detail page). Taps during the opening
  // animation are ignored too, so a double tap on a thumbnail opens the viewer instead of closing it again.
  let shown = false;
  zoom.addEventListener('click', () => {
    if (shown && !zoom.getAnimations().some((a) => a.playState === 'running')) history.back();
  });
  zoom.addEventListener('cancel', (e) => { e.preventDefault(); if (shown) history.back(); });
  addEventListener('popstate', () => shown && closeZoom());
  let thumbs = [];

  // The big image grows out of its thumbnail (and shrinks back into it), the backdrop fades.
  function fly(img, thumb, back) {
    const a = thumb.getBoundingClientRect(), b = img.getBoundingClientRect();
    const s = a.width / b.width;
    const frames = [{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${s})`, borderRadius: `${14 / s}px` }, { transform: 'none', borderRadius: '18px' }];
    const opts = { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420, easing: 'cubic-bezier(.22, 1, .36, 1)', direction: back ? 'reverse' : 'normal', fill: 'both' };
    zoom.animate([{ backgroundColor: 'rgb(0 0 0 / 0)' }, {}], opts);
    return img.animate(frames, opts).finished;
  }

  async function openZoom(i) {
    if (shown || zoom.open) return;
    shown = true;
    zoom.innerHTML = thumbs.map((t) => `<div><img src="${esc(t.src)}" alt="Screenshot"></div>`).join('');
    const img = zoom.children[i].firstChild;
    await img.decode().catch(() => {});
    history.pushState(null, '');
    zoom.showModal();
    zoom.scrollLeft = i * zoom.clientWidth;
    thumbs[i].style.visibility = 'hidden';
    await fly(img, thumbs[i]);
  }

  async function closeZoom() {
    shown = false;
    const i = Math.round(zoom.scrollLeft / zoom.clientWidth);
    thumbs.forEach((t, j) => { t.style.visibility = j === i ? 'hidden' : ''; });
    thumbs[i].scrollIntoView({ block: 'nearest', inline: 'nearest' }); // swiped to another shot: bring its thumbnail into view first
    await fly(zoom.children[i].firstChild, thumbs[i], true);
    zoom.close();
    zoom.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    thumbs[i].style.visibility = '';
  }

  // Login and settings popups (app only). Like the viewer they own a history entry, so Back closes them.
  // While a dialog is open the page behind it does not scroll (store.css).
  const pop = document.createElement('dialog');
  pop.className = 'st-pop';
  document.body.append(pop);
  let popKind = null, popHtml = '', popShown = false;

  // Re-rendered after refresh/progress only when its content changed, so typing in the login form survives.
  function renderPop() {
    if (!pop.open) return;
    const html = popKind === 'login' ? loginPanel() : settingsPanel();
    if (html !== popHtml) pop.innerHTML = `<div class="st-pop-body">${popHtml = html}</div>`; // padding sits on the body, so a tap on the dialog itself is outside the panel
  }

  function openPop(kind) {
    if ((kind !== 'login' && !native) || pop.open || shown) return;
    if (kind === 'login' && !native) {
      // Google Analytics must not share the page with the password: this key blocks it (data-skip in index.html),
      // and if it is already loaded, the page reloads without it and opens the login again.
      localStorage.setItem(LOGIN_OPEN_KEY, '1');
      if (window.gtag) { sessionStorage.setItem(LOGIN_OPEN_KEY, '1'); location.reload(); return; }
    }
    popKind = kind;
    popHtml = '';
    popShown = true;
    history.pushState(null, '');
    pop.showModal();
    renderPop();
  }

  pop.addEventListener('click', (e) => { if (e.target === pop && popShown) history.back(); }); // tap beside the panel
  pop.addEventListener('cancel', (e) => { e.preventDefault(); if (popShown) history.back(); });
  addEventListener('popstate', () => { if (popShown) { popShown = false; pop.close(); localStorage.removeItem(LOGIN_OPEN_KEY); } });
  document.querySelectorAll('[data-pop]').forEach((b) => b.addEventListener('click', () => openPop(b.dataset.pop)));

  const onClick = (e) => {
    const shot = e.target.closest('.st-shots a');
    if (shot) {
      e.preventDefault();
      thumbs = [...shot.parentElement.querySelectorAll('img')];
      openZoom(thumbs.indexOf(shot.querySelector('img')));
      return;
    }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    e.preventDefault();
    const { act, pkg } = b.dataset;
    if (act === 'retry') { apps = null; render(); load(); }
    else if (act === 'win-install' || act === 'win-open') {
      delete winError[b.dataset.repo];
      win?.postMessage({ act: act.slice(4), repo: b.dataset.repo, auth: webAuth?.token || null });
    } else if (act === 'install') native?.install(pkg);
    else if (act === 'open') native?.open(pkg);
    else if (act === 'uninstall') {
      if (confirm(`${apps.find((a) => a.pkg === pkg)?.name || pkg} deinstallieren? Die Daten der App gehen dabei verloren.`)) native?.uninstall(pkg);
    } else if (act === 'uninstall-conflict') {
      const name = apps.find((a) => a.pkg === pkg)?.name || pkg;
      if (confirm(`${name} ist mit einem anderen Schlüssel signiert als die Version im Store, deshalb lässt Android kein Update zu.

${name} jetzt deinstallieren? Die Daten der App gehen dabei verloren; sichere sie vorher, falls die App das anbietet. Danach kannst du ${name} hier neu installieren.`)) native?.uninstall(pkg);
    } else if (act === 'install-version') {
      const app = apps.find((a) => a.pkg === pkg), newer = installed[pkg] > Number(b.dataset.code);
      const msg = `${app.name} ${b.dataset.name} installieren?`
        + (newer ? `\n\nAndroid kann keine ältere Version über eine neuere installieren: ${app.name} wird zuerst deinstalliert, die Daten der App gehen dabei verloren.` : '')
        + '\n\nAutomatische Updates sind danach für diese App pausiert, bis du sie wieder aktualisierst.';
      if (confirm(msg)) native.installVersion(pkg, b.dataset.code);
    } else if (act === 'update-all') apps.filter((a) => state(a).key === 'update').forEach((a) => native.install(a.pkg));
    else if (act === 'category') { category = b.dataset.cat; render(); }
    else if (act === 'web-download') downloadPrivateWeb(b.dataset.url, b.dataset.name, b);
    else if (act === 'logout') {
      if (native) native.logout();
      else {
        webAuth = null;
        webLoginError = null;
        localStorage.removeItem(WEB_AUTH_KEY);
        for (const u of privateBlobs.values()) URL.revokeObjectURL(u);
        privateBlobs.clear();
        load();
      }
    }
    else if (act === 'close-pop' && popShown) history.back();
  };
  const onSubmit = (e) => {
    if (e.target.dataset.form !== 'login') return;
    e.preventDefault();
    const f = new FormData(e.target);
    const user = String(f.get('user')).trim(), pass = String(f.get('pass'));
    if (native) native.login(user, pass);
    else {
      webAuth = { user, token: btoa(`${user}:${pass}`) };
      webLoginError = null;
      localStorage.setItem(WEB_AUTH_KEY, JSON.stringify(webAuth));
      load();
    }
    e.target.reset();
  };
  view.addEventListener('input', (e) => { if (e.target.matches('[data-search]')) { query = e.target.value; render(); } });
  const onChange = (e) => {
    const key = e.target.dataset?.set;
    if (key) native?.setSetting(key, e.target.checked);
  };
  for (const el of [view, pop]) {
    el.addEventListener('click', onClick);
    el.addEventListener('submit', onSubmit);
    el.addEventListener('change', onChange);
  }
  addEventListener('hashchange', render);
  localStorage.removeItem(LOGIN_OPEN_KEY); // left over when the page was closed with the login open
  if (sessionStorage.getItem(LOGIN_OPEN_KEY)) { sessionStorage.removeItem(LOGIN_OPEN_KEY); openPop('login'); }

  // Pull to refresh (app only). The page sinks back and blurs while a frosted glass pill drops in from the top;
  // four app-colored dots spread out into a row, lit by a glow in the app colors. Released past the trigger point,
  // the dots bounce in a wave while the app checks the repos; then the pill shows the result ("Alles aktuell" /
  // "2 Updates verfügbar") and glides away while the page returns to focus.
  // Explicit state machine: 'idle' | 'pulling' | 'waiting' | 'result' | 'returning'.
  // Body classes mirror the state (ptr-pull, ptr-waiting, ptr-result, ptr-back) plus --ptr-d (px) and --ptr-p (0..1).
  const ptr = document.createElement('div');
  ptr.className = 'st-ptr';
  ptr.setAttribute('role', 'status');
  const MAX = 140, PULL = 84, REST = 92, SLOP = 10; // px: max pull, trigger point, resting height, gesture threshold
  const body = document.body;
  const PTR_CLASSES = ['ptr-pull', 'ptr-back', 'ptr-waiting', 'ptr-result', 'ptr-ready', 'ptr-has-updates'];
  let ptrState = 'idle', gesture = null, frame = 0, since = 0;
  let waitTimer = 0, minWaitTimer = 0, resultTimer = 0, backTimer = 0;

  const clearPtrTimers = () => {
    clearTimeout(waitTimer); waitTimer = 0;
    clearTimeout(minWaitTimer); minWaitTimer = 0;
    clearTimeout(resultTimer); resultTimer = 0;
    clearTimeout(backTimer); backTimer = 0;
    cancelAnimationFrame(frame); frame = 0;
  };
  const label = (t) => { const el = ptr.querySelector('.st-ptr-t'); if (el) el.textContent = t; };
  const setPull = (d) => {
    const clamped = Math.max(0, Math.min(d, MAX));
    body.style.setProperty('--ptr-d', `${clamped}px`);
    body.style.setProperty('--ptr-p', String(Math.min(clamped / PULL, 1)));
    if (ptrState === 'pulling') {
      const ready = clamped >= PULL;
      if (ready !== body.classList.contains('ptr-ready')) {
        body.classList.toggle('ptr-ready', ready);
        if (ready) navigator.vibrate?.(8);
        label(ready ? 'Loslassen zum Aktualisieren' : 'Ziehen zum Aktualisieren');
      }
    }
  };
  const resetIdle = () => {
    clearPtrTimers();
    ptrState = 'idle';
    body.classList.remove(...PTR_CLASSES);
    body.style.setProperty('--ptr-d', '0px');
    body.style.setProperty('--ptr-p', '0');
  };
  const setPhase = (next, cls) => {
    clearPtrTimers();
    ptrState = next;
    body.classList.remove('ptr-pull', 'ptr-back', 'ptr-waiting', 'ptr-result', 'ptr-ready');
    if (cls) body.classList.add(cls);
  };
  const glideBack = (instant = false) => {
    if (instant) { resetIdle(); return; }
    setPhase('returning', 'ptr-back');
    setPull(0);
    // Remove ptr-back after the glide-home transition so .yf-wrap drops will-change/filter cleanly
    backTimer = setTimeout(() => {
      backTimer = 0;
      if (ptrState === 'returning') resetIdle();
    }, 520);
  };
  // Four app-colored dots that spread from one point into a row as you pull, bounce in a wave while checking,
  // and morph into a result checkmark badge on completion.
  function fill() {
    const list = (apps || []).filter((a) => a.pkg !== STORE_APP).slice(0, 5);
    const dotColors = list.length ? list.map((a) => a.color) : ['#22c55e', '#29b6f6', '#ec4899', '#6366f1'];
    // --glow (color stops) on the container: the pill's glow and the aura at the top edge (store.css) both use it
    ptr.style.setProperty('--glow', [...list, list[0] || { color: 'var(--yf-brand)' }].map((a) => a.color).join(', '));
    body.classList.remove('ptr-has-updates');
    ptr.innerHTML = `<div class="st-ptr-pill">
        <div class="st-ptr-icons">
          ${[0, 1, 2, 3].map((i) => `<span style="--x:${(i - 1.5) * 20}px; --i:${i}; --c:${esc(dotColors[i % dotColors.length])}"><i></i></span>`).join('')}
          <div class="st-ptr-badge" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8.4l3.1 3.1 6.5-6.8"/></svg></div>
        </div>
        <span class="st-ptr-t">Ziehen zum Aktualisieren</span></div>`;
  }
  function finish() {
    if (ptrState !== 'waiting') return;
    const n = pending(apps || []).length;
    body.classList.toggle('ptr-has-updates', n > 0);
    label(n ? (n === 1 ? '1 Update verfügbar' : `${n} Updates verfügbar`) : 'Alles aktuell');
    setPhase('result', 'ptr-result');
    resultTimer = setTimeout(() => {
      resultTimer = 0;
      if (ptrState === 'result') glideBack();
    }, 1150);
  }
  const abortPull = (instant = false) => {
    const wasActive = Boolean(gesture?.active);
    const prevD = gesture?.d ?? 0;
    gesture = null;
    if (wasActive && ptrState === 'pulling') glideBack(instant || prevD <= 1);
  };
  const findTouch = (list, id) => {
    for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
    return null;
  };
  const hasScrolledParent = (el) => {
    for (let cur = el; cur && cur !== document.body && cur !== document.documentElement; cur = cur.parentElement) {
      if (cur.scrollTop > 0) return true;
    }
    return false;
  };
  if (native) {
    body.append(ptr);
    addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { abortPull(); return; }
      if (ptrState !== 'idle' && ptrState !== 'returning') { gesture = null; return; }
      if (scrollY > 0 || document.querySelector('dialog[open]') || hasScrolledParent(e.target)) { gesture = null; return; }
      const t = e.touches[0];
      gesture = { id: t.identifier, x: t.clientX, y: t.clientY, d: 0, active: false };
    }, { passive: true });
    addEventListener('touchmove', (e) => {
      if (!gesture) return;
      if (e.touches.length !== 1) { abortPull(); return; }
      const t = findTouch(e.touches, gesture.id);
      if (!t) { abortPull(); return; }
      const dx = t.clientX - gesture.x, dy = t.clientY - gesture.y;
      if (!gesture.active) {
        if (scrollY > 0 || dy < -4 || (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 6)) { gesture = null; return; }
        if (dy < SLOP) return;
        gesture.active = true;
        gesture.y = t.clientY;
        gesture.d = 0;
        fill();
        setPhase('pulling', 'ptr-pull');
        setPull(0);
        if (e.cancelable) e.preventDefault();
        return;
      }
      if (e.cancelable) e.preventDefault();
      // Rubber band: follows 1:1 at first, harder the further it goes, never beyond MAX.
      // Pulling back up (dy <= 0) smoothly collapses the indicator to 0 without fighting page scroll.
      gesture.d = dy > 0 ? MAX * (1 - Math.exp(-dy / 180)) : 0;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (ptrState === 'pulling' && gesture?.active) setPull(gesture.d); });
    }, { passive: false });
    addEventListener('touchend', (e) => {
      if (!gesture) return;
      if (e.touches.length > 0 && !findTouch(e.changedTouches, gesture.id)) return;
      const wasActive = gesture.active, finalD = gesture.d;
      gesture = null;
      if (!wasActive || ptrState !== 'pulling') return;
      cancelAnimationFrame(frame); frame = 0;
      if (finalD >= PULL) {
        setPhase('waiting', 'ptr-waiting');
        setPull(REST);
        label('Suche nach Updates …');
        since = performance.now();
        waitTimer = setTimeout(finish, 15000);
        native.check();
      } else glideBack(finalD <= 1);
    });
    addEventListener('touchcancel', () => abortPull());
    addEventListener('scroll', () => { if (scrollY > 0 && ptrState === 'pulling') abortPull(true); }, { passive: true });
    addEventListener('hashchange', () => { if (ptrState === 'pulling') abortPull(true); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && ptrState === 'pulling') abortPull(true); });
  }

  function patchBusyButton(b, frac, installing, txt) {
    b.style.setProperty('--p', String(frac));
    b.classList.toggle('st-installing', installing);
    const lbl = b.querySelector('.st-lbl');
    if (lbl) {
      let spin = lbl.querySelector('.st-spin');
      if (installing && !spin) {
        spin = document.createElement('span');
        spin.className = 'st-spin';
        spin.setAttribute('aria-hidden', 'true');
        lbl.prepend(spin);
      } else if (!installing && spin) spin.remove();
      const t = lbl.querySelector('.st-txt');
      if (t) t.textContent = txt; else lbl.textContent = txt;
    } else b.textContent = txt;
  }

  window.yfStore = {
    refresh() {
      const done = load();
      // Keep the wave on screen for at least 0.9 s, so a fast check does not just flash.
      if (ptrState === 'waiting' && !minWaitTimer) {
        done.then(() => {
          if (ptrState !== 'waiting' || minWaitTimer) return;
          minWaitTimer = setTimeout(() => {
            minWaitTimer = 0;
            if (ptrState === 'waiting') finish();
          }, Math.max(0, 900 - (performance.now() - since)));
        });
      }
      return done;
    },
    progress(pkg, fraction) {
      const prev = busy[pkg];
      if (fraction == null) {
        delete busy[pkg];
        if (prev != null) justDone[pkg] = Date.now();
        if (native) {
          installed = JSON.parse(native.installed() || '{}');
          held = JSON.parse(native.held?.() || '{}');
          conflicts = JSON.parse(native.conflicts?.() || '[]');
        }
        render();
        return;
      }
      busy[pkg] = fraction;
      // Update existing progress buttons in place so GPU scaleX fill and shimmer animations never reset!
      if (typeof fraction === 'number' && typeof prev === 'number') {
        const escPkg = CSS.escape(pkg);
        const btns = document.querySelectorAll(`[data-busy-pkg="${escPkg}"]`);
        if (btns.length) {
          const frac = Math.max(0, Math.min(1, fraction));
          const installing = fraction >= 1;
          const txt = installing ? 'Installiert …' : `Lädt … ${Math.round(frac * 100)} %`;
          for (const b of btns) patchBusyButton(b, frac, installing, txt);
          for (const s of document.querySelectorAll(`[data-state-pkg="${escPkg}"]`)) s.textContent = txt;
          for (const c of document.querySelectorAll(`[data-card-pkg="${escPkg}"]`)) c.classList.add('is-busy');
          return;
        }
      }
      render();
    },
  };

  if (win) {
    win.addEventListener('message', ({ data: m }) => {
      if (m.installed) winInstalled = m.installed;
      if (m.repo) {
        const prev = winBusy[m.repo];
        if (m.progress == null) delete winBusy[m.repo]; else winBusy[m.repo] = m.progress;
        if (m.error) winError[m.repo] = m.error;
        if (m.progress != null && prev != null && !m.error) {
          const btns = document.querySelectorAll(`[data-busy-repo="${CSS.escape(m.repo)}"]`);
          if (btns.length) {
            const installing = m.progress === 'install';
            const frac = installing ? 1 : Math.max(0, Math.min(1, Number(m.progress) || 0));
            const txt = installing ? 'Installiert …' : `Lädt … ${Math.round(frac * 100)} %`;
            for (const b of btns) patchBusyButton(b, frac, installing, txt);
            return;
          }
        }
      }
      render();
    });
    win.postMessage({ act: 'hello', auth: webAuth?.token || null });
  }

  render();
  load();
})();
