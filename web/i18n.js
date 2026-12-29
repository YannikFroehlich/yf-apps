// English texts of the store. The German text in the code is the key: t('Alle Apps') is "All apps" on English
// pages; {0}, {1} … are filled with the further arguments. German for German browsers and phones, English for all
// others; the DE/EN switch of the website overrides that (localStorage yfstore.lang).
// Every t('…') and every text of a Windows app in app.js needs an entry here: node --test "web/*.test.mjs".
(() => {
  const EN = {
    // index.html
    'Projekte': 'Projects',
    'Private & Develop-Apps': 'Private & develop apps',
    'Einstellungen': 'Settings',
    'signiert': 'signed',
    'Neue Versionen': 'New versions',
    'Impressum': 'Legal notice',
    'Datenschutz': 'Privacy',
    'Cookie-Einstellungen': 'Cookie settings',
    'Die Android-Apps von Yannik Fröhlich, immer in der neuesten Version.': 'The Android apps by Yannik Fröhlich, always in the latest version.',

    // Permissions, categories
    'Internet': 'Internet',
    'Apps installieren und aktualisieren': 'Install and update apps',
    'Installierte Apps sehen': 'See installed apps',
    'Im Hintergrund weiterlaufen': 'Keep running in the background',
    'Benachrichtigungen': 'Notifications',
    'Beim Gerätestart starten': 'Start when the device starts',
    'Vibration': 'Vibration',
    'Bluetooth': 'Bluetooth',
    'Mikrofon': 'Microphone',
    'Kamera': 'Camera',
    'Standort': 'Location',
    'Fotos und Dateien': 'Photos and files',
    'Spiele': 'Games',
    'Grafik': 'Graphics',
    'Büro': 'Office',
    'System': 'System',

    // State and buttons
    'Lädt …': 'Loading …',
    'Lädt … {0} %': 'Loading … {0}%',
    'Installiert …': 'Installing …',
    'Wartet auf Bestätigung': 'Waiting for confirmation',
    'Bestätigen': 'Confirm',
    'Nicht installiert': 'Not installed',
    'Installieren': 'Install',
    'Andere Signatur · erst deinstallieren': 'Different signature · uninstall first',
    'Deinstallieren': 'Uninstall',
    'Bei {0} geblieben': 'Staying on {0}',
    'Aktualisieren': 'Update',
    'Update auf {0}': 'Update to {0}',
    'Installiert · {0}': 'Installed · {0}',
    'Öffnen': 'Open',
    'APK herunterladen': 'Download APK',
    'Installer herunterladen': 'Download installer',
    'Download auf der Website': 'Download on the website',
    'Fehlgeschlagen: {0}': 'Failed: {0}',
    'Läuft gerade': 'Running now',
    'privat': 'private',
    'installiert': 'installed',
    'Diese installieren': 'Install this one',

    // Overview
    'Der Store ist gerade nicht erreichbar.': 'The store cannot be reached right now.',
    'Erneut versuchen': 'Try again',
    'Wird geladen …': 'Loading …',
    '1 Update verfügbar': '1 update available',
    '{0} Updates verfügbar': '{0} updates available',
    '{0} Apps · zuletzt aktualisiert {1}': '{0} apps · last updated {1}',
    '{0} Programme': '{0} programs',
    'Alles an einem Ort, Updates kommen von selbst.': 'Everything in one place, updates arrive on their own.',
    'Meine Android-Apps, signiert und immer in der neuesten Version.': 'My Android apps, signed and always in the latest version.',
    'YFAppstore fürs Handy': 'YFAppstore for your phone',
    'Alle Apps an einem Ort, Updates installieren sich von selbst.': 'All apps in one place, updates install themselves.',
    'Alle Apps': 'All apps',
    'Alle Programme': 'All programs',
    'Keine App gefunden.': 'No app found.',
    'Programme.': 'Programs.',
    'Mit einem Klick installieren, danach aktualisieren sich die meisten selbst.': 'Install with one click, after that most of them update themselves.',
    'Für Windows': 'For Windows',
    'Installieren sich mit dem Installer, danach aktualisieren sich die meisten selbst. Alle auf einmal: {0} hat einen Store-Bereich.': 'Set up with the installer, after that most of them update themselves. All at once: {0} has a store section.',
    'Apps durchsuchen': 'Search apps',
    'Alle': 'All',
    'Alle aktualisieren': 'Update all',
    'Was ist neu': "What's new",

    // Detail page
    'Größe': 'Size',
    'Aktualisiert': 'Updated',
    'Benötigt': 'Requires',
    '{0}, 64 Bit': '{0}, 64-bit',
    'Quellcode': 'Source code',
    'Projekt': 'Project',
    'Paket': 'Package',
    'Neue Versionen gibt es hier und im Store von YFAppCenter.': 'New versions appear here and in the store of YFAppCenter.',
    'Nach der ersten Installation aktualisiert sich {0} selbst.': 'After the first installation {0} updates itself.',
    'Berechtigungen': 'Permissions',
    'Keine besonderen Berechtigungen': 'No special permissions',
    'Versionen': 'Versions',
    'Ältere Version installiert: automatische Updates sind für diese App pausiert, bis du sie aktualisierst.': 'Older version installed: automatic updates are paused for this app until you update it.',

    // Login, settings
    'Schließen': 'Close',
    'Angemeldet als {0}. Private & Develop-Apps erscheinen in der Übersicht.': 'Signed in as {0}. Private & develop apps appear in the overview.',
    'Abmelden': 'Sign out',
    'Mit Benutzer und Passwort des privaten Repos anmelden, um Develop- und private Apps zu sehen.': 'Sign in with the user and password of the private repo to see develop and private apps.',
    'Benutzer': 'User',
    'Passwort': 'Password',
    'Anmelden': 'Sign in',
    'Benutzername oder Passwort stimmt nicht.': 'User name or password is wrong.',
    'Anmeldung abgelaufen – bitte erneut anmelden.': 'Your login has expired, please sign in again.',
    'Download fehlgeschlagen.': 'Download failed.',
    'Updates automatisch installieren': 'Install updates automatically',
    'Mit Fortschritt in der Benachrichtigung. Apps, die nicht über YFAppstore kamen, fragt Android einmal.': 'With progress in the notification. For apps that did not come from YFAppstore, Android asks once.',
    'Braucht Android 12; hier kommt stattdessen eine Benachrichtigung.': 'Needs Android 12; here you get a notification instead.',
    'Nur im WLAN': 'Wi-Fi only',
    'Im Hintergrund nur über WLAN nach Updates suchen und laden.': 'Look for and download updates in the background over Wi-Fi only.',
    'sucht alle 30 Minuten nach Updates': 'looks for updates every 30 minutes',
    'Verlauf': 'History',
    'automatisch aktualisiert': 'updated automatically',
    'fehlgeschlagen': 'failed',

    // Questions
    '{0} deinstallieren? Die Daten der App gehen dabei verloren.': 'Uninstall {0}? The data of the app will be lost.',
    '{0} ist mit einem anderen Schlüssel signiert als die Version im Store, deshalb lässt Android kein Update zu.\n\n{0} jetzt deinstallieren? Die Daten der App gehen dabei verloren; sichere sie vorher, falls die App das anbietet. Danach kannst du {0} hier neu installieren.': '{0} is signed with a different key than the version in the store, so Android does not allow an update.\n\nUninstall {0} now? The data of the app will be lost; back it up first if the app offers that. Afterwards you can install {0} here again.',
    '{0} installieren?': 'Install {0}?',
    'Android kann keine ältere Version über eine neuere installieren: {0} wird zuerst deinstalliert, die Daten der App gehen dabei verloren.': 'Android cannot install an older version over a newer one: {0} is uninstalled first, and the data of the app will be lost.',
    'Automatische Updates sind danach für diese App pausiert, bis du sie wieder aktualisierst.': 'After that, automatic updates are paused for this app until you update it again.',

    // Pull to refresh
    'Loslassen zum Aktualisieren': 'Release to refresh',
    'Ziehen zum Aktualisieren': 'Pull to refresh',
    'Alles aktuell': 'Everything up to date',
    'Suche nach Updates …': 'Looking for updates …',

    // Windows apps
    'Windows 10 (1809) oder 11': 'Windows 10 (1809) or 11',
    'Windows 11 (22H2)': 'Windows 11 (22H2)',
    'Windows 11': 'Windows 11',
    'Windows 10 oder 11': 'Windows 10 or 11',
    'Der Server zur App: Handy oder Tablet als Fernbedienung, Touchpad, Controller und zweiter Monitor für den PC.': 'The server for the app: phone or tablet as a remote, touchpad, controller and second monitor for the PC.',
    'Macht Handy oder Tablet zur Fernbedienung für den PC: Touchpad, Tastatur, Bildschirm, Controller, OBS und mehr, im Browser oder per Android-App. Ein Tablet dient auf Wunsch auch als zweiter Monitor oder Zeichentablett (Beta). Das Fenster steuert umgekehrt andere Geräte mit YFRemote. Der Server läuft im Infobereich, Zugriff bekommen nur gekoppelte Geräte.': 'Turns a phone or tablet into a remote for the PC: touchpad, keyboard, screen, controller, OBS and more, in the browser or with the Android app. A tablet can also be a second monitor or drawing tablet (beta). The other way round, the window controls other devices with YFRemote. The server runs in the notification area, and only paired devices get access.',
    'Windows: andere Geräte fernsteuern, gespeicherte und im Netzwerk gefundene Geräte': 'Windows: control other devices, saved ones and those found on the network',
    'Windows: Adresse dieses PCs, neues Gerät per PIN oder QR-Code koppeln, gekoppelte Geräte': 'Windows: address of this PC, pair a new device by PIN or QR code, paired devices',
    'Windows: Einstellungen für HTTPS, Autostart, Sperrbildschirm und Updates': 'Windows: settings for HTTPS, autostart, lock screen and updates',
    'Windows: jede Meldung einzeln ein- und ausschalten': 'Windows: switch every notification on and off on its own',
    'Android-App mit gefundenen PCs, Fernbedienung mit Medienleiste und Touchpad': 'Android app with the PCs it found, remote with media bar, and touchpad',
    'Bildschirmansicht des PCs, virtuelle Tastatur und Live-Werte von CPU, GPU, RAM und Netzwerk': 'Screen view of the PC, virtual keyboard and live CPU, GPU, RAM and network stats',
    'Lautstärkemixer pro App, OBS-Steuerung und Präsentationsmodus': 'Per-app volume mixer, OBS control and presentation mode',
    'Controller-Modus: das Handy wird zum Xbox-Controller für Spiele am PC': 'Controller mode: the phone becomes an Xbox controller for PC games',
    'Controller-Editor: jede Taste und jeder Stick lässt sich verschieben, skalieren oder ausblenden': 'Controller editor: every button and stick can be moved, resized or hidden',
    'Eigene Tasten frei im Raster anordnen, Symbol wählen, Energie-Aktionen mit Rückfrage': 'Arrange your own buttons on a grid, pick an icon, power actions with confirmation',
    'Einstellungen: Maus und Scrollen, Tabs ein- und ausblenden, Layout-Profile': 'Settings: mouse and scrolling, show and hide tabs, layout profiles',
    'Drei Stile für dieselbe Oberfläche: Standard, Futuristisch, Minimalistisch': 'Three styles for the same interface: Standard, Futuristic, Minimal',
    'Android-App: das Handy selbst fernsteuern lassen, Bluetooth-Controller, Verbindungsmenü': 'Android app: let the phone itself be remote-controlled, Bluetooth controller, connection menu',
    'Zweiter Monitor und Zeichentablett (Beta): Tablet als erweiterter Bildschirm oder Stift-Tablett für den PC': 'Second monitor and drawing tablet (beta): a tablet as an extended screen or pen tablet for the PC',
    'Develop-Vorabversion des Windows-Servers – parallel zur stabilen Version installierbar.': 'Develop preview of the Windows server, can be installed next to the stable version.',
    'Vorabversion (Branch develop) von YFRemote für Windows mit den neuesten Änderungen vor dem regulären Release. Installiert sich unter eigener ID (YFRemoteDev) parallel zur stabilen YFRemote-Version.': 'Preview (branch develop) of YFRemote for Windows with the latest changes before the regular release. Installs under its own ID (YFRemoteDev) next to the stable YFRemote version.',
    'Erfasst Spielzeit automatisch und erkennt alle gängigen Spiele-Launcher, komplett lokal.': 'Tracks play time automatically and detects all common game launchers, fully local.',
    'Dashboard: laufendes Spiel, Spielzeit heute, diese Woche und insgesamt': 'Dashboard: running game, play time today, this week and overall',
    'Statistiken: Spielzeit-Trend und Top-Spiele': 'Statistics: play time trend and top games',
    'Zeitraumvergleich, Spielmuster und Kalender-Heatmap': 'Period comparison, play patterns and calendar heatmap',
    'Jahresrückblick mit Monatsverlauf und Highlights': 'Year in review with monthly trend and highlights',
    'Bibliothek mit Spielen aus allen Launchern, Tags und Favoriten': 'Library with games from every launcher, tags and favourites',
    'Spieldetails mit Verlauf der letzten 30 Tage': 'Game details with the last 30 days',
    'Sessions durchsuchen, ergänzen und als CSV exportieren': 'Search, add and export sessions as CSV',
    'Launcher, der Spiele aller Launcher und eigene Programme an einem Ort sammelt.': 'Launcher that collects games from every launcher and your own programs in one place.',
    'Startseite mit Banner und laufendem Spiel': 'Start page with banner and running game',
    'Startseite mit Favoriten und eigenen Kategorien': 'Start page with favourites and your own categories',
    'Spiele aus allen Launchern, filtern und sortieren': 'Games from every launcher, filter and sort',
    'Spielzeit aus YFTimeTracker: diese Woche, dieser Monat, insgesamt': 'Play time from YFTimeTracker: this week, this month, overall',
    'Eigene Programme und Verknüpfungen': 'Your own programs and shortcuts',
    'Store: meine Windows-Programme installieren und aktualisieren': 'Store: install and update my Windows programs',
    'Android-Handy oder -Tablet per USB oder WLAN auf dem PC anzeigen und steuern.': 'Show and control an Android phone or tablet on the PC over USB or Wi-Fi.',
    'Spiegelt Bild und Ton von Android-Geräten auf den PC und steuert sie mit Maus und Tastatur, per USB oder WLAN. Mit Profilen pro Gerät, einzelnen Apps in eigenem Fenster und der Handykamera als Bildquelle. Basiert auf scrcpy; auf dem Gerät muss nur USB-Debugging aktiviert sein.': 'Mirrors picture and sound of Android devices to the PC and controls them with mouse and keyboard, over USB or Wi-Fi. With profiles per device, single apps in their own window and the phone camera as a video source. Based on scrcpy; the device only needs USB debugging turned on.',
    'Horror-Labyrinth in 3D: mit der Fackel durch eine verfluchte Bibliothek, auf der Flucht vor dem Geist.': 'Horror maze in 3D: through a haunted library with a torch, on the run from the ghost.',
    'Finde in einer verfluchten Bibliothek das goldene Buch, bevor der Geist dich findet. Jedes Labyrinth ist neu, mit geschwungenen Gängen und eingerichteten Räumen, in drei Schwierigkeiten oder als Turm mit mehreren Etagen. Dazu Schlüssel und Türen, eine Fackel, die herunterbrennt, ein zweiter, blinder Geist, eine Sternwarte mit einem Gegner, der sich nur ungesehen bewegt, tägliche Labyrinthe, Karten-Codes und ein kurzes Tutorial. Sieben Sprachen, spielbar mit Maus und Tastatur oder Controller.': 'Find the golden book in a haunted library before the ghost finds you. Every maze is new, with curved corridors and furnished rooms, in three difficulties or as a tower with several floors. Plus keys and doors, a torch that burns down, a second, blind ghost, an observatory with an enemy that only moves unseen, daily mazes, map codes and a short tutorial. Seven languages, playable with mouse and keyboard or a controller.',
    'Kaminzimmer mit Ledersesseln und Bücherregalen': 'Room with a fireplace, leather armchairs and bookshelves',
    'Der Geist jagt durch den Gang, am Bildrand läuft Tinte herein': 'The ghost hunts through the corridor while ink runs in from the edges',
    'Mondlicht fällt durch ein Fenster in einen langen Büchergang': 'Moonlight falls through a window into a long corridor of books',
    'Überflutetes Archiv im Keller mit Karteischränken und Kronleuchter': 'Flooded archive in the cellar with card cabinets and a chandelier',
    'Am Ziel: das goldene Buch zwischen Kerzen im Keller': 'The goal: the golden book among candles in the cellar',
    'Links die Spielfigur mit Fackel, rechts der Geist': 'The player with the torch on the left, the ghost on the right',
    'Mods installieren: neue Oberflächen, Klänge und Labyrinthe aus der Liste im Spiel': 'Installing mods: new interfaces, sounds and mazes from the list in the game',
    'Das Hauptmenü mit dem Mod „Blueprint“': 'The main menu with the mod “Blueprint”',
    'Sternwarte: Mondlicht im Saal, über dem Glasdach die Sterne': 'Observatory: moonlight in the hall, the stars above the glass roof',
    'Balthasar aus Messing bewegt sich nur, wenn niemand hinsieht': 'Balthasar of brass only moves while nobody looks at him',
  };

  const KEY = 'yfstore.lang';
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch { /* storage blocked: browser language */ }
  const lang = saved === 'de' || saved === 'en' ? saved : /^de\b/i.test(navigator.language || 'de') ? 'de' : 'en';
  const t = (de, ...args) => (lang === 'en' && EN[de] || de).replace(/\{(\d)\}/g, (_, i) => args[i]);
  // Pages of yfserver.de have an English twin under /en/ (not the legal notice)
  const site = (url) => (lang === 'en' ? String(url).replace(/^https:\/\/yfserver\.de\/(?=$|#|blog\/|projects\/|changelog)/, 'https://yfserver.de/en/') : url);
  window.YFI18n = { EN, lang, t, site };

  // The static parts of the page. Runs before yf-analytics.js, which reads <html lang> and data-privacy.
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.textContent.trim()); });
  document.querySelectorAll('[data-t-title]').forEach((el) => { el.title = t(el.title); el.setAttribute('aria-label', el.title); });
  document.querySelectorAll('a[href^="https://yfserver.de"], link[type="application/rss+xml"]').forEach((el) => { el.setAttribute('href', site(el.getAttribute('href'))); });
  if (lang === 'en') {
    document.querySelector('meta[name="description"]')?.setAttribute('content', t(document.querySelector('meta[name="description"]').content));
    document.querySelectorAll('a[href="datenschutz.html"]').forEach((a) => { a.setAttribute('href', 'privacy.html'); });
    document.querySelector('script[data-privacy]')?.setAttribute('data-privacy', 'privacy.html');
  }
  document.querySelectorAll('[data-lang]').forEach((b) => {
    b.classList.toggle('is-on', b.dataset.lang === lang);
    b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    b.addEventListener('click', () => { try { localStorage.setItem(KEY, b.dataset.lang); } catch { /* not kept */ } location.reload(); });
  });
})();
