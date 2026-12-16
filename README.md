# SpediPro

Speditionssimulator im Stil von Windows 9x – läuft im Browser und lässt sich wie eine App auf Smartphone oder PC installieren (PWA).

## Stand

- Desktop mit Taskleiste, Start-Button, Startmenü, Uhr und Versionsanzeige
- Jedes Desktop-Symbol öffnet eine eigene Anwendung in einem Win9x-Fenster
  (verschieben, minimieren, maximieren, schließen; auf dem Handy immer maximiert)
- Installierbar als App (Manifest, Service Worker, App-Icons), funktioniert auch offline

## Spiel

- Spielzeit: 1 Minute echt = 1 Stunde im Spiel (läuft nur, solange die App offen ist)
- **Disposition:** Firmensitz irgendwo auf der Welt gründen. Ablauf:
  1. Auftrag wählen, 2. Fahrzeug wählen (Route mit Anfahrt, Kosten und Gewinn
  wird sofort angezeigt), 3. Losschicken. Routen nur über echte Straßen.
- Fahrzeugtypen mit Nutzlast und Paletten-Stellplätzen; zu schwere oder zu große
  Aufträge kann ein Fahrzeug nicht übernehmen.
- Auftraggeber sind echte Firmen aus OpenStreetMap (Lager, Industrie, Handel)
  mit erfundenen Namen.
- Routing: OSRM-Demo-Server; mit eigenem kostenlosen openrouteservice-Schlüssel
  (Disposition → „Routing…“) echtes Lkw-Routing. Der Schlüssel bleibt im Browser.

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
| `js/version.js`         | Versionsnummer – bei jeder Änderung erhöhen |
| `js/core/apps.js`       | Anwendungs-Register                      |
| `js/core/spiel.js`      | Spielstand, Spieluhr, Fahrten, Aufträge  |
| `js/core/welt.js`       | Firmen (Overpass) und Routen (OSRM/ORS)  |
| `vendor/leaflet/`       | Kartenbibliothek Leaflet 1.9.4           |
| `js/core/fenster.js`    | Fenstermanager                           |
| `js/core/desktop.js`    | Desktop-Symbole und Startmenü-Einträge   |
| `js/apps/<name>/`       | je eine Anwendung (Code + Symbol)        |
| `js/main.js`            | Uhr, Startmenü, Service-Worker-Anmeldung |
| `manifest.webmanifest`  | App-Angaben für die Installation         |
| `sw.js`                 | Offline-Cache, liest die Version aus `js/version.js` |
| `icons/`                | App- und Start-Symbole                   |

## Neue Anwendung anlegen

1. Ordner `js/apps/info/` kopieren, z. B. nach `js/apps/fuhrpark/`
2. In der JS-Datei `id`, `titel`, `symbol` und `starten()` anpassen
3. Skript in `index.html` eintragen (Reihenfolge = Reihenfolge der Symbole)
4. Dateien in `sw.js` in die Liste `DATEIEN` aufnehmen
5. Version in `js/version.js` erhöhen

Der alte Stand (v0.15.44) liegt im Branch `archiv-v0.15.44`.
