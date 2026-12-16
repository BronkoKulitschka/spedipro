# SpediPro

Speditionssimulator im Stil von Windows 9x – läuft im Browser und lässt sich wie eine App auf Smartphone oder PC installieren (PWA).

## Stand

- Leerer Desktop mit Taskleiste, Start-Button, Startmenü und Uhr
- Installierbar als App (Manifest, Service Worker, App-Icons), funktioniert auch offline

## Lokal starten

```bash
python3 -m http.server 8000
```

Dann `http://localhost:8000` im Browser öffnen.

## Aufbau

| Datei / Ordner          | Inhalt                                   |
|-------------------------|------------------------------------------|
| `index.html`            | Desktop-Oberfläche                       |
| `css/win98.css`         | Win9x-Optik                              |
| `js/main.js`            | Uhr, Startmenü, Service-Worker-Anmeldung |
| `manifest.webmanifest`  | App-Angaben für die Installation         |
| `sw.js`                 | Offline-Cache (Version bei Änderungen erhöhen) |
| `icons/`                | App- und Start-Symbole                   |

Der alte Stand (v0.15.44) liegt im Branch `archiv-v0.15.44`.
