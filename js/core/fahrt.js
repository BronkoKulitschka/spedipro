// fahrt.js
// Verwaltet laufende Touren. Eine Tour ist kein einzelner Rechenschritt
// mehr, sondern ein Vorgang, der über die Spielzeit hinweg voranschreitet
// - dadurch können mehrere Fahrzeuge gleichzeitig unterwegs sein.
//
// Die Uhr tickt (siehe spielzeit.js), und bei jedem Takt rücken alle
// laufenden Touren um die vergangene Zeit weiter.
//
// Berücksichtigt wird dabei die Lenkzeit: Ein Fahrer darf nicht rund um
// die Uhr fahren. In den 90ern galten bereits EU-Lenkzeitregeln mit rund
// neun Stunden Lenkzeit je Tag und einer zusammenhängenden Ruhezeit.
// Genau geprüft ist die damalige Fassung noch nicht (siehe
// docs/historischer-rahmen-1994.md) - die Werte hier sind eine
// plausible Annäherung.

const Fahrt = (function () {

  // Durchschnittsgeschwindigkeit im Fernverkehr. Nicht die Höchst-
  // geschwindigkeit: Baustellen, Ortsdurchfahrten, Grenzen und Steigungen
  // drücken den Schnitt deutlich.
  const SCHNITT_KMH = {
    autobahn: 72,
    landstrasse: 58,
    marode: 42
  };
  const SCHNITT_STANDARD = 65;

  const LENKZEIT_STUNDEN = 9;      // Fahrleistung je Tag
  const RUHEZEIT_STUNDEN = 11;     // zusammenhängende Ruhe danach

  const laufende = [];
  const beobachter = [];

  /**
   * Startet eine Tour.
   *
   * Eine Tour ist eine Folge von STOPPS, dazwischen liegen die Etappen:
   *
   *     stopps[0] --etappen[0]--> stopps[1] --etappen[1]--> stopps[2]
   *
   * An jedem Stopp wird zu- und abgeladen. Beides sind Listen, auch
   * wenn 0.15.26 je Stopp nur einen Eintrag erzeugt - die Beiladung
   * mehrerer Sendungen zugleich füllt dieselben Listen, ohne dass das
   * Modell noch einmal umgebaut werden müsste.
   *
   *     stopps: [{ stadt, laden: [{auftragNummer}], abladen: [...] }]
   *     etappen: [{ typ: "anfahrt"|"hauptlauf", route }]
   *
   * `typ` sagt nur noch, ob auf dieser Etappe Ladung an Bord ist -
   * Leerkilometer kosten Geld, bringen aber keinen Erlös.
   *
   * @param {object} auftrag
   *   fahrzeug, stopps, etappen, beiStopp(t, index), beiAnkunft(t)
   */
  function starten(auftrag) {
    const etappen = auftrag.etappen || [{ typ: "hauptlauf", route: auftrag.route }];
    const stopps = auftrag.stopps || stoppsAusEtappen(etappen);

    const eintrag = {
      ...auftrag,
      etappen,
      stopps,
      vonName: auftrag.vonName || stopps[0].stadt,
      nachName: auftrag.nachName || stopps[stopps.length - 1].stadt,
      etappeIndex: 0,
      gefahreneKm: 0,          // innerhalb der aktuellen Etappe
      gesamtGefahreneKm: 0,
      gefahreneStundenHeute: 0,
      ruhtBis: null,
      stehtBis: null,
      wartetBis: null,
      startZeit: Spielzeit.heute().toISOString(),
      abgeschlossen: false
    };
    laufende.push(eintrag);

    // Am Startpunkt wird geladen, bevor es losgeht.
    if (typeof eintrag.beiStopp === "function") eintrag.beiStopp(eintrag, 0);
    standzeitSetzen(eintrag, 0);

    benachrichtigen();
    return eintrag;
  }

  /**
   * Notbehelf für Touren ohne Stoppliste - etwa Leerfahrten, bei denen
   * nichts zu laden ist.
   */
  function stoppsAusEtappen(etappen) {
    const namen = [etappen[0].route.stationen[0]];
    etappen.forEach((e) => namen.push(e.route.stationen[e.route.stationen.length - 1]));
    return namen.map((stadt) => ({ stadt, laden: [], abladen: [] }));
  }

  /** Stellt eine gespeicherte Tour wieder her (siehe speicher.js). */
  function wiederherstellen(daten) {
    const eintrag = {
      ...daten,
      stopps: daten.stopps || stoppsAusEtappen(daten.etappen),
      abgeschlossen: false
    };
    laufende.push(eintrag);
    benachrichtigen();
    return eintrag;
  }

  /** Die Etappe, auf der das Fahrzeug gerade fährt. */
  function aktuelleEtappe(t) {
    return t.etappen[Math.min(t.etappeIndex, t.etappen.length - 1)];
  }

  /** Gesamtstrecke über alle Etappen. */
  function gesamtKm(t) {
    return t.etappen.reduce((summe, e) => summe + e.route.km, 0);
  }

  /**
   * Was gerade an Bord ist: alles, was an einem schon erreichten Stopp
   * geladen und noch nicht wieder abgeladen wurde. Gibt die Nummern der
   * Aufträge zurück.
   */
  function ladung(t, bisStopp) {
    const grenze = bisStopp === undefined ? t.etappeIndex : bisStopp;
    const anBord = [];
    for (let i = 0; i <= grenze && i < t.stopps.length; i++) {
      (t.stopps[i].abladen || []).forEach((x) => {
        const k = anBord.indexOf(x.auftragNummer);
        if (k >= 0) anBord.splice(k, 1);
      });
      (t.stopps[i].laden || []).forEach((x) => anBord.push(x.auftragNummer));
    }
    return anBord;
  }

  /** Ist auf der laufenden Etappe Ladung an Bord? */
  function istBeladen(t) {
    return ladung(t).length > 0;
  }

  /** Der nächste Stopp, den das Fahrzeug ansteuert. */
  function naechsterStopp(t) {
    return t.stopps[Math.min(t.etappeIndex + 1, t.stopps.length - 1)];
  }

  /** Wie viele Stopps die Tour hat und der wievielte als Nächstes kommt. */
  function stoppStand(t) {
    return { nummer: t.etappeIndex + 1, gesamt: t.etappen.length };
  }

  /** Alle Touren um die vergangene Zeit weiterrücken. */
  function takt(vergangeneMinuten) {
    if (laufende.length === 0) return;

    const jetzt = Spielzeit.heute();
    const fertige = [];

    laufende.forEach((t) => {
      if (t.abgeschlossen) return;

      // Ruht das Fahrzeug gerade?
      if (t.ruhtBis && jetzt < new Date(t.ruhtBis)) return;
      if (t.ruhtBis && jetzt >= new Date(t.ruhtBis)) {
        t.ruhtBis = null;
        t.gefahreneStundenHeute = 0;
      }

      // Steht es an der Rampe? Anders als die Ruhezeit zählt das auf
      // die Lenkzeit nicht an - gearbeitet wird trotzdem.
      if (t.stehtBis && jetzt < new Date(t.stehtBis)) {
        // Die Wartezeit endet vor der Standzeit - ab da wird geladen.
        if (t.wartetBis && jetzt >= new Date(t.wartetBis)) t.wartetBis = null;
        return;
      }
      if (t.stehtBis) { t.stehtBis = null; t.wartetBis = null; }

      let stunden = vergangeneMinuten / 60;

      // Nur so lange fahren, wie die Lenkzeit reicht
      const restLenkzeit = LENKZEIT_STUNDEN - t.gefahreneStundenHeute;
      if (stunden > restLenkzeit) stunden = restLenkzeit;

      if (stunden > 0) {
        const gefahren = stunden * geschwindigkeit(t);
        t.gefahreneKm += gefahren;
        t.gesamtGefahreneKm += gefahren;
        t.gefahreneStundenHeute += stunden;
      }

      // Etappenwechsel: Ladestelle erreicht -> beladen weiterfahren
      let etappe = aktuelleEtappe(t);
      while (t.gefahreneKm >= etappe.route.km && t.etappeIndex < t.etappen.length - 1) {
        t.gefahreneKm -= etappe.route.km;
        t.etappeIndex += 1;
        stoppErreicht(t, t.etappeIndex);
        standzeitSetzen(t, t.etappeIndex);
        etappe = aktuelleEtappe(t);
        // Während der Rampenzeit geht es nicht weiter.
        if (t.stehtBis) break;
      }

      // Lenkzeit ausgeschöpft -> Ruhezeit einlegen
      if (t.gefahreneStundenHeute >= LENKZEIT_STUNDEN && t.gefahreneKm < etappe.route.km) {
        const ende = new Date(jetzt.getTime());
        ende.setHours(ende.getHours() + RUHEZEIT_STUNDEN);
        t.ruhtBis = ende.toISOString();
      }

      if (t.etappeIndex >= t.etappen.length - 1 && t.gefahreneKm >= etappe.route.km) {
        t.gefahreneKm = etappe.route.km;
        t.abgeschlossen = true;
        fertige.push(t);
      }
    });

    if (fertige.length > 0) {
      fertige.forEach((t) => {
        const i = laufende.indexOf(t);
        if (i >= 0) laufende.splice(i, 1);
        // Am letzten Stopp wird ebenfalls abgeladen, erst danach ist
        // die Tour zu Ende.
        stoppErreicht(t, t.etappen.length);
        if (typeof t.beiAnkunft === "function") t.beiAnkunft(t);
      });
    }

    benachrichtigen();
  }

  /**
   * Standzeit an einem Stopp: Für jede Sendung, die dort auf- oder
   * abgeht, steht das Fahrzeug an der Rampe. Am letzten Stopp wird nur
   * noch abgeladen; danach ist die Tour ohnehin zu Ende, deshalb wird
   * dort keine Standzeit mehr gesetzt.
   */
  function standzeitSetzen(t, index) {
    const stopp = t.stopps && t.stopps[index];
    if (!stopp || index >= t.etappen.length) return;

    // Erst warten, bis die Ware überhaupt bereitsteht, dann laden.
    //
    // Bis 0.15.40 kannte die Fahrt das Ladefenster nicht: Die Planung
    // rechnete damit, dass der Wagen wartet, und warnte bei über zwölf
    // Stunden - gefahren wurde trotzdem sofort. Die Warnung beschrieb
    // etwas, das nie eintrat. Jetzt gilt sie.
    const bereit = ladefensterBeginn(t, index);
    const jetzt = Spielzeit.heute();
    const start = bereit && bereit > jetzt ? bereit : jetzt;
    const wartezeit = (start - jetzt) / 3600000;

    const stunden = standzeitAn(t, index);
    if (stunden <= 0 && wartezeit <= 0) return;

    t.stehtBis = new Date(start.getTime() + stunden * 3600000).toISOString();
    // Für die Anzeige unterscheidbar: Warten ist etwas anderes als
    // Laden. Der Wagen steht in beiden Fällen, aber nur im zweiten
    // arbeitet jemand.
    t.wartetBis = wartezeit > 0 ? start.toISOString() : null;
  }

  /**
   * Wann an diesem Stopp die letzte Ladung bereitsteht.
   *
   * Maßgeblich ist der SPÄTESTE Ladebeginn aller Sendungen, die hier
   * zusteigen - der Wagen fährt erst weiter, wenn er alles hat. Nur
   * für Aufträge; Spotladung liegt immer bereit.
   */
  function ladefensterBeginn(t, index) {
    const stopp = t.stopps && t.stopps[index];
    if (!stopp || !stopp.laden || stopp.laden.length === 0) return null;
    if (typeof Auftraege === "undefined") return null;

    let spaetester = null;
    stopp.laden.forEach((e) => {
      const a = e.auftragNummer && Auftraege.nachNummer(e.auftragNummer);
      if (!a || !a.ladeBeginn) return;
      const d = new Date(a.ladeBeginn);
      if (!spaetester || d > spaetester) spaetester = d;
    });
    return spaetester;
  }

  /** Wie lange an diesem Stopp gestanden wird, in Stunden. */
  function standzeitAn(t, index) {
    const stopp = t.stopps && t.stopps[index];
    if (!stopp || typeof Kostensaetze === "undefined") return 0;
    const aufbau = t.fahrzeug && t.fahrzeug.aufbautyp
      ? String(t.fahrzeug.aufbautyp).toLowerCase()
      : "standard";
    let stunden = 0;
    (stopp.abladen || []).forEach(() => { stunden += Kostensaetze.standzeit("abladen", aufbau); });
    (stopp.laden || []).forEach(() => { stunden += Kostensaetze.standzeit("laden", aufbau); });
    return stunden;
  }

  /** Summe der Standzeiten, die auf dieser Tour noch bevorstehen. */
  function restStandzeit(t) {
    let stunden = 0;
    for (let i = t.etappeIndex + 1; i < t.etappen.length; i++) {
      stunden += standzeitAn(t, i);
    }
    if (t.stehtBis) {
      const rest = (new Date(t.stehtBis) - Spielzeit.heute()) / 3600000;
      if (rest > 0) stunden += rest;
    }
    return stunden;
  }

  /**
   * Ein Stopp ist erreicht. Der Rückruf entscheidet, was dort geschieht -
   * abladen, abrechnen, neu beladen. Er darf keine Umgebung einfangen,
   * sondern muss aus `t.stopps[index]` lesen: Nach dem Laden eines
   * Spielstands gibt es die alte Umgebung nicht mehr.
   */
  function stoppErreicht(t, index) {
    if (typeof t.beiStopp === "function") t.beiStopp(t, index);
  }

  /** Geschwindigkeit dieser Tour - später je Streckenabschnitt. */
  function geschwindigkeit(t) {
    // GEPLANT: Abschnittsweise aus der Route ableiten (Autobahn vs.
    // marode Landstraße in Osteuropa) statt einem Mittelwert.
    return t.schnittKmh || SCHNITT_STANDARD;
  }

  /** Sofort ans Ziel - für "Fahrt überspringen". */
  /**
   * Eine laufende Tour abbrechen.
   *
   * Der Wagen verschwindet nicht - er fährt den NÄCHSTEN Halt noch an
   * und bleibt dort stehen. Alles andere wäre geschummelt: Ein Zug auf
   * der Autobahn kann nicht an Ort und Stelle abgestellt werden, und
   * die Zeit bis zur nächsten Stadt vergeht ebenso wie der Sprit dafür.
   *
   * Was mit den Sendungen geschieht, entscheidet der Aufrufer über
   * `beiAbbruch` - das Fahrzeugmodul weiß nichts von Aufträgen und
   * Kundenbeziehungen.
   *
   * @returns {{stadt, restKm, stunden}} wo er steht und was es kostete
   */
  function abbrechen(tourEintrag) {
    const t = tourEintrag;
    if (!t || t.abgeschlossen) return null;

    // Bis zum nächsten Halt: der Rest der laufenden Etappe.
    const etappe = aktuelleEtappe(t);
    const restKm = Math.max(0, etappe.route.km - t.gefahreneKm);
    const fahrStunden = restKm / geschwindigkeit(t);
    const ruhe = Math.floor(
      (t.gefahreneStundenHeute + fahrStunden) / LENKZEIT_STUNDEN) * RUHEZEIT_STUNDEN;

    // Steht er gerade an der Rampe oder wartet auf Ladung, ist diese
    // Zeit hinfällig - er fährt ja nicht mehr dorthin, wofür er wartet.
    const stunden = fahrStunden + ruhe;
    Spielzeit.stundenAddieren(stunden);

    const stadt = naechsterStopp(t).stadt;
    t.gesamtGefahreneKm += restKm;
    t.gefahreneKm = etappe.route.km;
    t.stehtBis = null;
    t.wartetBis = null;
    t.abgebrochen = true;
    t.abgeschlossen = true;

    const i = laufende.indexOf(t);
    if (i >= 0) laufende.splice(i, 1);

    if (typeof t.beiAbbruch === "function") t.beiAbbruch(t, { stadt, restKm, stunden });
    benachrichtigen();
    return { stadt, restKm, stunden };
  }

  function abschliessen(tourEintrag) {
    // Die verbleibende Fahrzeit muss trotzdem vergehen, sonst wäre
    // Überspringen ein Weg, Zeit zu sparen.
    const restKm = gesamtKm(tourEintrag) - tourEintrag.gesamtGefahreneKm;
    const restStunden = restKm / geschwindigkeit(tourEintrag);
    const ruhezeiten = Math.floor(
      (tourEintrag.gefahreneStundenHeute + restStunden) / LENKZEIT_STUNDEN
    ) * RUHEZEIT_STUNDEN;

    Spielzeit.stundenAddieren(restStunden + ruhezeiten + restStandzeit(tourEintrag));

    // Alle noch offenen Stopps nachholen (Zu- und Abladung unterwegs)
    while (tourEintrag.etappeIndex < tourEintrag.etappen.length - 1) {
      tourEintrag.etappeIndex += 1;
      stoppErreicht(tourEintrag, tourEintrag.etappeIndex);
    }
    tourEintrag.stehtBis = null;
    tourEintrag.gesamtGefahreneKm = gesamtKm(tourEintrag);
    tourEintrag.gefahreneKm = aktuelleEtappe(tourEintrag).route.km;
    tourEintrag.abgeschlossen = true;
    const i = laufende.indexOf(tourEintrag);
    if (i >= 0) laufende.splice(i, 1);
    stoppErreicht(tourEintrag, tourEintrag.etappen.length);
    if (typeof tourEintrag.beiAnkunft === "function") tourEintrag.beiAnkunft(tourEintrag);
    benachrichtigen();
  }

  /** Anteil der Gesamtstrecke über alle Etappen, 0 bis 1. */
  function fortschritt(t) {
    const gesamt = gesamtKm(t);
    return gesamt > 0 ? Math.min(1, t.gesamtGefahreneKm / gesamt) : 1;
  }

  /** Anteil innerhalb der aktuellen Etappe - für die Kartenposition. */
  function etappenFortschritt(t) {
    const e = aktuelleEtappe(t);
    return e.route.km > 0 ? Math.min(1, t.gefahreneKm / e.route.km) : 1;
  }

  /** Voraussichtliche Ankunft als Datum. */
  function ankunft(t) {
    const restKm = gesamtKm(t) - t.gesamtGefahreneKm;
    let restStunden = restKm / geschwindigkeit(t);
    // Ruhezeiten einrechnen, die auf der Reststrecke noch anfallen
    const nochHeute = Math.max(0, LENKZEIT_STUNDEN - t.gefahreneStundenHeute);
    if (restStunden > nochHeute) {
      const danach = restStunden - nochHeute;
      const weitereTage = Math.ceil(danach / LENKZEIT_STUNDEN);
      restStunden += weitereTage * RUHEZEIT_STUNDEN;
    }
    // Rampenzeiten der noch bevorstehenden Stopps kommen dazu.
    restStunden += restStandzeit(t);

    const ziel = Spielzeit.heute();
    ziel.setMinutes(ziel.getMinutes() + Math.round(restStunden * 60));
    return ziel;
  }

  /**
   * Alle laufenden Touren verwerfen, ohne Zeit vergehen zu lassen und
   * ohne Rückrufe auszulösen - für "Neues Spiel". Abschliessen wäre
   * hier falsch: Das würde die Touren noch zustellen und abrechnen.
   */
  function zuruecksetzen() {
    laufende.length = 0;
    benachrichtigen();
  }

  function alle() { return laufende.slice(); }
  function anzahl() { return laufende.length; }
  function fuerFahrzeug(fahrzeugId) {
    return laufende.find((t) => t.fahrzeug && t.fahrzeug.id === fahrzeugId) || null;
  }
  function istUnterwegs(fahrzeugId) { return fuerFahrzeug(fahrzeugId) !== null; }

  function beiAenderung(rueckruf) { beobachter.push(rueckruf); }
  function benachrichtigen() { beobachter.forEach((r) => r(alle())); }

  /**
   * Die Städte, durch die der Wagen auf seiner Reststrecke noch
   * FÄHRT, ohne dort zu halten.
   *
   * Das ist der eigentliche Griff beim Zuladen: Ein Wagen von Hamburg
   * nach München hat zwei Stopps, aber er kommt an einem Dutzend
   * Städten vorbei. Nur an Stopps zuladen zu können hieße, die Sache
   * gäbe es praktisch nicht.
   *
   * Zurück kommt je Stadt, auf welcher Etappe sie liegt und nach
   * wieviel Kilometern - daraus wird beim Zuladen die Teilung der
   * Etappe. Städte, an denen der Wagen schon vorbei ist, fallen weg.
   */
  function zwischenhalte(t) {
    if (!t || t.abgeschlossen) return [];
    const raus = [];

    for (let e = t.etappeIndex; e < t.etappen.length; e++) {
      const etappe = t.etappen[e];
      const abschnitte = etappe.route && etappe.route.abschnitte;
      if (!abschnitte || abschnitte.length < 2) continue;

      let km = 0;
      for (let i = 0; i < abschnitte.length - 1; i++) {
        km += abschnitte[i].km;
        const stadt = abschnitte[i].nach;

        // Auf der laufenden Etappe zählt nur, was noch vor dem Wagen
        // liegt - mit Abstand, damit er nicht im Vorbeifahren lädt.
        if (e === t.etappeIndex && km <= t.gefahreneKm + 20) continue;

        // Steht die Stadt ohnehin schon als Stopp in der Tour, ist sie
        // kein Zwischenhalt, sondern ein Halt.
        if (t.stopps.some((s) => s.stadt === stadt)) continue;

        raus.push({ etappe: e, stadt, kmAbEtappenstart: Math.round(km) });
      }
    }
    return raus;
  }

  /**
   * Eine Sendung unterwegs zuladen.
   *
   * Bis 0.15.43 war eine laufende Tour eingefroren: Beim Start setzte
   * die Disposition ihr Planungsobjekt zurück, und danach gab es genau
   * einen Knopf - abbrechen. Genau dann beginnt aber das, was
   * Disposition ausmacht. Die Datenstruktur gab es immer schon her:
   * `stopps` ist eine Liste, `etappen` ist eine Liste.
   *
   * Zugeladen wird nur, was der Wagen ohnehin abfährt. Drei
   * Bedingungen, die das Modell sicher halten:
   *
   *   1. Der Ladeort ist ein Stopp, den der Wagen NOCH NICHT erreicht
   *      hat. Was hinter ihm liegt, ist gefahren und abgerechnet.
   *   2. Der Zielort ist entweder ein späterer Stopp - dann wird dort
   *      nur abgeladen - oder er kommt als neuer letzter Stopp dazu.
   *      Damit ändert sich höchstens die letzte Etappe, nie eine, auf
   *      der der Wagen gerade fährt.
   *   3. Auf jeder betroffenen Etappe muss die Sendung neben das
   *      passen, was dort schon an Bord ist. Geprüft wird das vom
   *      Aufrufer über `passtAufEtappen` - das Fahrtmodul kennt weder
   *      Güter noch Laderaum.
   *
   * @param {object} t          die laufende Tour
   * @param {object} vorgabe    { auftragNummer, ladeStopp, zielStopp,
   *                              zielStadt, route, passtAufEtappen }
   * @returns {{ok: boolean, grund?: string, neuerStopp?: boolean}}
   */
  function zuladen(t, vorgabe) {
    if (!t || t.abgeschlossen) return { ok: false, grund: "Die Tour ist schon zu Ende" };

    const { auftragNummer, gutId, tonnen,
            ladeStopp, zielStopp, zielStadt, route } = vorgabe || {};
    if (!auftragNummer) return { ok: false, grund: "Keine Sendung angegeben" };
    // Ein Stoppeintrag trägt IMMER Nummer, Ware und Tonnage. Die
    // Abrechnung teilt Sprit und Kilometer nach Tonnage auf; ein
    // Eintrag ohne sie macht aus jeder Rechnung ein NaN, und zwar
    // erst Tage später bei der Ankunft.
    if (!(tonnen > 0)) return { ok: false, grund: "Sendung ohne Gewicht" };

    // Ein Zwischenhalt wird erst zu einem echten Stopp gemacht: Die
    // Etappe, auf der er liegt, wird in zwei geteilt. Danach ist er
    // ein Stopp wie jeder andere, und der Rest der Funktion muss
    // nichts von der Unterscheidung wissen.
    let ladeStoppIndex = ladeStopp;
    if (vorgabe.neuerHalt) {
      const geteilt = etappeTeilen(t, vorgabe.neuerHalt);
      if (!geteilt.ok) return geteilt;
      ladeStoppIndex = geteilt.stoppIndex;
    }

    // Bedingung 1: nur Stopps vor dem Wagen.
    if (!(ladeStoppIndex > t.etappeIndex) || ladeStoppIndex >= t.stopps.length) {
      return { ok: false, grund: "Den Ladeort hat der Wagen schon hinter sich" };
    }

    // Bedingung 2: Ziel liegt hinter dem Ladeort oder kommt hinten dran.
    const haengtAn = zielStopp === undefined || zielStopp === null;
    if (!haengtAn && !(zielStopp > ladeStoppIndex)) {
      return { ok: false, grund: "Der Zielort liegt vor dem Ladeort" };
    }
    if (haengtAn && !route) {
      return { ok: false, grund: "Keine Strecke zum neuen Zielort" };
    }

    // Bedingung 3 prüft der Aufrufer - er kennt den Laderaum.
    if (typeof vorgabe.passtAufEtappen === "function") {
      const pruefung = vorgabe.passtAufEtappen();
      if (pruefung && pruefung.passt === false) {
        return { ok: false, grund: pruefung.grund || "Passt nicht dazu" };
      }
    }

    const eintrag = { auftragNummer, gutId, tonnen };

    t.stopps[ladeStoppIndex].laden = (t.stopps[ladeStoppIndex].laden || [])
      .concat([{ ...eintrag }]);

    if (haengtAn) {
      t.stopps.push({ stadt: zielStadt, laden: [], abladen: [{ ...eintrag }] });
      t.etappen.push({ typ: "hauptlauf", route });
    } else {
      t.stopps[zielStopp].abladen = (t.stopps[zielStopp].abladen || [])
        .concat([{ ...eintrag }]);
    }

    // Die Etappen zwischen Zu- und Abladung tragen jetzt mehr Gewicht.
    // Der vermerkte Wert steuert den Spritverbrauch der Teilstrecke -
    // bliebe er stehen, führe der Wagen die neue Sendung umsonst.
    const bis = haengtAn ? t.etappen.length - 1 : zielStopp - 1;
    for (let i = ladeStoppIndex; i <= bis && i < t.etappen.length; i++) {
      if (t.etappen[i].verbrauchL === undefined) {
        t.etappen[i].tonnenAnBord = (t.etappen[i].tonnenAnBord || 0) + tonnen;
        if (t.etappen[i].typ === "anfahrt") t.etappen[i].typ = "hauptlauf";
      }
    }

    // Der Wagen steht vielleicht gerade an genau der Rampe, an der die
    // neue Sendung zusteigt. Dann wird die Standzeit neu bemessen -
    // sonst fährt er mit einer Sendung mehr in derselben Zeit los.
    if (t.stehtBis && t.etappeIndex === ladeStoppIndex) {
      standzeitSetzen(t, ladeStoppIndex);
    }

    benachrichtigen();
    return { ok: true, neuerStopp: haengtAn, ladeStopp: ladeStoppIndex };
  }

  /**
   * Eine Etappe an einer Zwischenstadt in zwei teilen.
   *
   * Der heikle Fall ist die Etappe, auf der der Wagen GERADE fährt:
   * `gefahreneKm` zählt innerhalb der Etappe, und nach der Teilung
   * muss es weiter in die erste Hälfte fallen. Deshalb wird die neue
   * Teilstrecke wirklich berechnet und nicht aus den Abschnitten
   * summiert - und wenn sie kürzer ausfällt als das schon Gefahrene,
   * wird die Teilung abgelehnt statt den Wagen zurückzusetzen.
   */
  function etappeTeilen(t, halt) {
    const e = halt.etappe;
    const etappe = t.etappen[e];
    if (!etappe || e < t.etappeIndex) {
      return { ok: false, grund: "Diese Etappe ist gefahren" };
    }

    const von = t.stopps[e].stadt;
    const nach = t.stopps[e + 1] ? t.stopps[e + 1].stadt : null;
    if (!nach) return { ok: false, grund: "Etappe ohne Ziel" };

    const ersteHaelfte = Route.berechne(von, halt.stadt);
    const zweiteHaelfte = Route.berechne(halt.stadt, nach);
    if (!ersteHaelfte || !zweiteHaelfte) {
      return { ok: false, grund: `Keine Strecke über ${halt.stadt}` };
    }

    if (e === t.etappeIndex && ersteHaelfte.km <= t.gefahreneKm) {
      return { ok: false, grund: `An ${halt.stadt} ist er schon vorbei` };
    }

    t.etappen.splice(e, 1,
      { ...etappe, route: ersteHaelfte, verbrauchL: undefined },
      { typ: etappe.typ, route: zweiteHaelfte });
    t.stopps.splice(e + 1, 0, { stadt: halt.stadt, laden: [], abladen: [] });

    return { ok: true, stoppIndex: e + 1 };
  }

  /**
   * Stopps, die der Wagen noch anfährt - die einzigen, an denen sich
   * noch etwas ändern lässt. Gibt Index und Stopp zurück, damit der
   * Aufrufer nicht selbst zählen muss.
   */
  function offeneStopps(t) {
    if (!t || t.abgeschlossen) return [];
    const raus = [];
    for (let i = t.etappeIndex + 1; i < t.stopps.length; i++) {
      raus.push({ index: i, stopp: t.stopps[i] });
    }
    return raus;
  }

  return {
    SCHNITT_KMH,
    SCHNITT_STANDARD,
    LENKZEIT_STUNDEN,
    RUHEZEIT_STUNDEN,
    starten,
    wiederherstellen,
    takt,
    abschliessen,
    abbrechen,
    zuladen,
    offeneStopps,
    zwischenhalte,
    zuruecksetzen,
    aktuelleEtappe,
    naechsterStopp,
    stoppStand,
    standzeitAn,
    ladefensterBeginn,
    restStandzeit,
    ladung,
    etappenFortschritt,
    gesamtKm,
    istBeladen,
    fortschritt,
    ankunft,
    alle,
    anzahl,
    fuerFahrzeug,
    istUnterwegs,
    beiAenderung
  };
})();
