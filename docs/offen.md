# Was noch fehlt

Arbeitsliste. Sie ersetzt das Durchsuchen des Quelltexts: Jeder Punkt
nennt die Stelle, an der er hängt, und was ihn wichtig macht.

**Pflege:** Wer einen Punkt erledigt, streicht ihn hier und trägt das
Ergebnis im README-Kapitel der Fassung ein. Wer beim Bauen auf eine
neue Lücke stößt, trägt sie hier ein - mit Fundstelle, sonst ist sie
in vier Wochen wieder verloren.

**Belegstärke:** `[C]` am Quelltext geprüft, Datei und Zeile stimmen.
`[D]` aus einem der Regelwerke in `docs/` übernommen, nicht am Code
nachgemessen. Zeilennummern altern - bei Abweichung gilt der Code.

Stand: 28.09.2026, nach v0.15.44.

---

## Die drei, die am meisten bringen

**Alle drei sind erledigt** (28.09.2026, siehe "Erledigt" unten). Die
Reihenfolge war: Verspätung kostet → Frachtauswahl ordnen → laufende
Tour änderbar. Was jetzt oben steht, ist die nächste Runde:

**1. Die Tastatur.** `[D]`
Maus und Finger sind geprüft, die Tastatur nicht: keine
Fokusreihenfolge, keine sichtbaren Fokusrahmen, keine Tastenkürzel.
Regel 64 verlangt, dass jede Region der Oberfläche mit **derselben**
Eingabeart erreichbar ist - für die Tastatur ist sie das nicht.
*Warum es zählt:* Es ist die einzige Regel der Oberflächen-Recherche,
die komplett unerfüllt ist, und sie trifft nicht nur Tastaturnutzer:
Eine Fokusreihenfolge ist auch die Grundlage jedes Tastenkürzels.

**2. Ausfall erst nach der Ankunft.** `[C]`
`tourenplanung.js:4423` prüft `Ausfall.pruefe(f)` erst in
`tourAbschliessen()`. `fahrt.js takt()` kennt `Ausfall` gar nicht. Es
gibt keinen Zustand "steht mit Ladung bei km 340".
*Warum es zählt:* Seit `Fahrt.zuladen()` existiert, hat die laufende
Tour endlich einen behandelbaren Zwischenzustand - die Wurzel, an der
das bisher scheiterte, ist weg. Eine Panne unterwegs wäre jetzt
baubar, und sie ist der natürliche Gegenspieler zum Zuladen.

**3. Maut und Fähren sind Attrappen.** `[C]`
`Kostensaetze.mautPflichtig()` (`kostensaetze.js:260`) wird nur für
einen Anzeigetext benutzt, Konto 4540 nie bebucht. `Route.berechne()`
zählt Fähren (`route.js:102`) und gewichtet sie bei der Wegsuche, aber
niemand liest den Wert.
*Warum es zählt:* Seit die Verspätung Geld kostet, rechnet der Spieler
mit Strecken. Eine Fähre, die Zeit und Geld kostet, wäre die zweite
echte Streckenentscheidung - und beides liegt schon halb da.

---

## Dispositionsmodul

| Was | Stelle | Stand |
|---|---|---|
| Lenkzeit-Ausnahme bis 3,5 t zGG - der Starttransporter legt EU-Ruhezeiten ein, die für ihn 1994 nicht galten | `fahrt.js:28-29` (Konstante ohne Fahrzeugbezug); als Kommentar vermerkt in `js/data/fahrzeugtypen.js:25` | fehlt `[C]` |
| Maut: `Kostensaetze.mautPflichtig()` wird nur für einen Anzeigetext benutzt, Konto 4540 nie bebucht | `js/data/kostensaetze.js:260`, nur Aufruf in `:292` | Attrappe `[C]` |
| Fähren: `Route.berechne()` zählt sie und gewichtet sie bei der Wegsuche, aber niemand liest den Wert | `js/core/route.js:102`, `:33`, `:70` | Attrappe `[C]` |
| Grenzen und Zoll | kein Treffer außer Kommentaren | fehlt `[C]` |
| Rückfracht ist nur ein dreistufiges Stimmungsbild aus Einwohnerzahl und Auftragszahl - kein konkreter Vorschlag, nichts wird übernommen | `tourenplanung.js:2333` | teilweise `[C]` |
| Echte Teilladung: ein fester Auftrag ist ganz oder gar nicht ladbar, halbe Sendung jetzt und Rest später gibt es nicht (Beiladung **mehrerer** Sendungen gibt es) | `tourenplanung.js:2038` sperrt bei `restMengeTonnen < a.tonnen`; Mengenregler nur für Spotware (`:1457`) | teilweise `[C]` |
| Dauerauftrag / wiederkehrende Relation | kein Treffer in `js/` | fehlt `[C]` |
| Tourvorlage, „letzte Tour wiederholen" - `Historie` speichert Touren nur als Text | `tourenplanung.js:4368` | fehlt `[C]` |
| 50-km-Nahverkehrsgrenze - nur als Kommentar vermerkt, der Radius ist 400/900/2000 km | `auftraege.js:214`, Radius `:221` | fehlt `[C]` |
| Geplant wird immer nur **eine** Tour für **ein** Fahrzeug; keine Warteschlange, keine Mehrfachdisposition (gleichzeitig unterwegs sein geht) | `tour` ist ein Singleton, `tourenplanung.js:50-78` | fehlt `[C]` |
| Fahrerzuweisung - das Fahrzeug fährt von selbst, kein Fahrer-Objekt existiert | `fahrt.js:55` kennt nur `fahrzeug` | fehlt `[C]` |

| Laufende Tour: **entfernen** einer Sendung, Ziel ändern, Stopps umsortieren. Zuladen geht seit 0.15.44, das Gegenstück nicht | `fahrt.js` hat `zuladen`, aber kein `entladen`/`umsortieren` | fehlt `[C]` |
| Zuladen greift nur, wenn an einer Durchfahrtstadt zufällig Fracht liegt. Das ist **so gewollt** - ein Fund unterwegs ist keine Selbstverständlichkeit -, heißt aber: Die Funktion zeigt sich selten. Ob das die richtige Dosis ist, sagt nur ein Playtest | `auftraege.js` füllt gezielt nur eigene Standorte auf | offen `[A]` |

**Vorhanden, damit es nicht doppelt gesucht wird:** Beiladung mehrerer
Sendungen mit Gewichts- und Volumengrenze, Stoppfolge von Hand,
Sendung vor dem Start bearbeiten mit Undo, Ladefenster, Lenk- und
Ruhezeiten (9/11), Tourabbruch mit Folgen, Leerfahrt bis 1500 km mit
eigenem Etappentyp und eigener Buchung (`tourenplanung.js:4040`),
gestaffelter Verspätungsabzug mit eigener Buchung auf 8700,
Sortierung und Filter in der Frachtauswahl, Zuladen unterwegs
(`Fahrt.zuladen`, teilt dafür eine Etappe an einer Durchfahrtstadt).

---

## Oberfläche

| Was | Stelle | Stand |
|---|---|---|
| **Tastaturbedienung** - keine Fokusreihenfolge, keine sichtbaren Fokusrahmen, keine Tastenkürzel. Maus und Finger sind geprüft, die Tastatur nicht | Regel 64 / A16 in `docs/optik-und-bedienung.md` | fehlt `[D]` — **größte Lücke der Oberfläche** |
| Zeilendichte: die vier Stufen sind gebaut und gespeichert, aber nur zwei Listen hören darauf (Auftragsliste, BWA) - Fuhrpark- und Sendungsliste fehlen | Regel 44 / A21 | teilweise `[D]` |
| Klebende Kopfzeile und Sortierindikator in Tabellen | Regel 46 | fehlt `[D]` |
| Playtest mit betroffenen Spielern - kein gemessener Wert ersetzt ihn | Regel 65 / A31 | offen `[D]` |
| Rendertest für Sprite-Größen: Kartenmarken und Fahrzeugbild skalieren bewusst **nicht** mit (Regel 68) und wirken bei 18 px Grundschrift kleiner als früher | A32 | offen `[D]` |

---

## Spielmechanik

| Was | Stelle | Stand |
|---|---|---|
| Regel 34: kontinuierlich statt diskret. Jede Tour wird einzeln disponiert - ein Dauerauftrag wäre die kontinuierliche Fassung und das beste bekannte Gegenmittel gegen den Buchhaltereffekt, sobald die Flotte wächst | `docs/spieldesign.md` | offen `[D]` |
| Regel 35: Das Spiel merkt nicht, wann der Ausgang feststeht | `docs/spieldesign.md` | offen `[D]` |
| Regel 16: höchstens fünf Leitgrößen im Übersichtsfenster, in der Einführung drei. Die Durchsicht hat zehn Zeilen | `docs/spieldesign.md` | offen `[D]` |
| Regel 23: Der Monatsabschluss bucht Miete, Steuer und Versicherung und meldet es nur ins Protokoll - eine stille Zahlenänderung | `docs/spieldesign.md` | teilweise `[D]` |
| Regel 43/46: Kosten sollen bei Figuren sitzen statt in der Bilanz - greift erst mit dem Personenmodul | `docs/spieldesign.md` | offen `[D]` |

---

## Zahlen und Daten

| Was | Stelle | Stand |
|---|---|---|
| Fahrerkosten fehlen vollständig - warten auf das Personalmodul | `docs/kosten-1994.md` | offen `[D]` |
| Verschleißsatz liegt bei 0,08 DM/km, recherchiert sind 0,30 DM/km. Bewusst niedrig gehalten, solange die Fahrerkosten fehlen - beides gehört zusammen angehoben | `js/data/kostensaetze.js` | bewusst offen `[D]` |

---

## Größere Vorhaben, die im README als Kapitel stehen

Reihenfolge wie dort verabredet. Jedes ist ein eigener Bauschritt, kein
Einzelpunkt:

1. **Personenmodul** - Fahrer, Kunden und Konkurrenten als Menschen mit
   Porträt. Voraussetzung für die Regeln 43/46 und für das Telefon.
2. **Das Telefon** - Gespräche mit sichtbarem Gegenüber statt Text.
3. **Freischaltungstreppe** - Lizenzen, Genehmigungen, Berechtigungen.
   Hier landet auch die 50-km-Nahverkehrsgrenze.
4. **Konkurrenz und die graue Seite** - Ruf und Prestige, Absprachen,
   Schmuggel (Zigaretten, Alkohol, Medikamente).
5. **Weniger Zahlen, mehr Ansage** - der Umbau der Tourenplanung weg
   vom Zahlendruck; die Urteilsstufen in `kalkulation.js` sind der
   Anfang davon.

---

## Erledigt, damit es nicht wieder auftaucht

- **Auftragsversorgung je Standort** (0.15.42). Vorher bekam ein Wagen
  außerhalb des Depots keine Aufträge: 1 Tour in 30 Tagen, 710 von 720
  Stunden Leerlauf. Jetzt 48-68 Touren im Monat.
- **Reingewinn je Tour** (0.15.40), **Preisaufschlüsselung**,
  **Ladefenster und Tourabbruch** (0.15.41).
- **Skalierte 98er-Oberfläche** (0.15.43): Grundschrift 18 px,
  Trefferflächen 44 px, 200 % ohne Verlust, Anzeigefenster.
- **Der heimlich heimfahrende Wagen** (nach 0.15.43): `startflotteRetten()`
  gestrichen, Wächter `standorteVergleichen()` in `speicher.js`,
  `browsertest-standort.js`.
- **Verspätung kostet etwas** (28.09.2026). Zehn Prozent je angefangene
  zwölf Stunden, gedeckelt bei der Hälfte. `Kalkulation.verspaetung()`
  rechnet für die Planung **und** die Abrechnung, damit beide nicht
  auseinanderlaufen. Die volle Fracht steht auf 8400, der Abzug
  getrennt auf 8700. `browsertest-verspaetung.js`.
- **Frachtauswahl in der Disposition ordnen** (28.09.2026). Vier
  Sortierungen mit denselben Namen wie im Auftragsprogramm, Filter
  „Nur was ich laden kann", und - der eigentliche Fehler - **sortiert
  wird vor dem Kappen**. `bewerten()` ist dafür vom Auftragsprogramm
  in den Kern gezogen. `browsertest-frachtordnung.js`.
- **Unterwegs zuladen** (28.09.2026). `Fahrt.zuladen()` und
  `Fahrt.zwischenhalte()`: Der Wagen nimmt an einer Stadt, durch die er
  ohnehin fährt, noch etwas mit; die Etappe wird dafür geteilt.
  `browsertest-zuladen.js`.

### Zwei Löcher, die dabei aufgefallen sind

- **Formularelemente erbten die Schriftgröße nicht.** Der Browser gibt
  `select`, `input` und `button` seine eigene Schrift, meist 13 px.
  Jedes Auswahlfeld ohne eigene Regel lag damit unter der
  Mindestgröße aus Regel 51, ohne dass man es im Stylesheet gesehen
  hätte. Behoben in `win98.css` an der Wurzel.
- **Ein Stoppeintrag ohne Tonnage macht aus jeder Rechnung ein NaN.**
  Die Abrechnung teilt Sprit und Kilometer nach Tonnage auf. Der erste
  Entwurf von `Fahrt.zuladen()` schrieb nur die Auftragsnummer in den
  Stopp - der Fehler zeigte sich erst Tage später bei der Ankunft, als
  `4500 NaN` in der Buchhaltung stand. Deshalb prüft `zuladen()` das
  Gewicht jetzt selbst und lehnt ohne ab.
