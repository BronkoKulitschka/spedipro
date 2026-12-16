// SpediPro – Spielstand und Spieluhr
//
// Hält den gesamten Spielstand (Konto, Firmensitz, Fahrzeuge, Aufträge, Firmen),
// lässt die Spielzeit laufen (1 Minute echt = 1 Stunde Spiel) und speichert
// alles im Browser. Die Zeit läuft nur, solange die App geöffnet ist.
//
// Ereignisse (SpediPro.spiel.an(name, fn)):
//   "takt"       – mehrmals pro Sekunde, Zeit ist weitergelaufen
//   "aenderung"  – Fahrzeuge, Aufträge oder Konto haben sich geändert
//   "meldung"    – neue Meldung (Text)

(function () {
  "use strict";

  const SpediPro = (self.SpediPro = self.SpediPro || {});

  const SPEICHER = "spedipro-spielstand";
  const TEMPO = 60;            // Spielsekunden pro echter Sekunde
  const MIN = 60 * 1000;       // eine Spielminute in ms
  const STD = 60 * MIN;
  const LADEZEIT = 30 * MIN;   // Be- bzw. Entladen
  const KOSTEN_PRO_KM = 0.55;  // Diesel, Maut, Verschleiß (€)
  const MAX_OFFENE_AUFTRAEGE = 10;

  // Fahrzeugtypen: Nutzlast in Tonnen, Stellplätze für Europaletten
  const TYPEN = {
    sattel: { name: "Sattelzug (Plane)", nutzlast: 24, paletten: 33 },
    solo: { name: "Motorwagen 18 t (Koffer)", nutzlast: 9, paletten: 18 },
    klein: { name: "7,5-Tonner (Koffer)", nutzlast: 2.8, paletten: 15 },
  };
  const START_FLOTTE = ["sattel", "solo", "klein"];

  const WAREN = {
    lager: ["Stückgut", "Paletten", "Kartonware", "Paketsendungen"],
    industrie: ["Maschinenteile", "Stahlträger", "Kunststoffgranulat", "Bauteile", "Kabeltrommeln"],
    handel: ["Lebensmittel", "Getränke", "Baustoffe", "Haushaltswaren", "Tiefkühlware"],
  };

  function neuerStand() {
    return {
      version: 1,
      zeit: 6 * STD,            // Tag 1, 06:00
      konto: 50000,
      hq: null,                 // { lat, lon }
      fahrzeuge: [],
      auftraege: [],
      firmen: [],
      meldungen: [],
      naechsteId: 1,
      naechsterAuftrag: 0,
    };
  }

  // ---------- Laden / Speichern ----------

  function laden() {
    try {
      const s = JSON.parse(localStorage.getItem(SPEICHER));
      if (s && s.version === 1) { aufbereiten(s); return s; }
    } catch (e) { /* kaputter Spielstand -> neu */ }
    return neuerStand();
  }

  // ältere Spielstände um neue Felder ergänzen
  function aufbereiten(s) {
    s.fahrzeuge.forEach((v, i) => {
      if (!v.typ) v.typ = START_FLOTTE[i % START_FLOTTE.length];
    });
    s.auftraege.forEach((a) => {
      if (!a.paletten) a.paletten = Math.max(1, Math.min(33, Math.round(a.gewicht * 1.2)));
    });
  }

  let stand = laden();

  function speichern() {
    try {
      localStorage.setItem(SPEICHER, JSON.stringify(stand));
    } catch (e) {
      console.warn("Spielstand konnte nicht gespeichert werden:", e);
    }
  }

  // ---------- Ereignisse ----------

  const hoerer = {};
  function an(name, fn) { (hoerer[name] = hoerer[name] || []).push(fn); }
  function aus(name, fn) { hoerer[name] = (hoerer[name] || []).filter((f) => f !== fn); }
  function senden(name, daten) {
    for (const f of hoerer[name] || []) {
      try { f(daten); } catch (e) { console.error(e); }
    }
  }

  function meldung(text) {
    stand.meldungen.unshift({ zeit: stand.zeit, text });
    stand.meldungen.length = Math.min(stand.meldungen.length, 30);
    senden("meldung", text);
  }

  // ---------- Hilfen ----------

  const id = () => stand.naechsteId++;
  const zufall = (a, b) => a + Math.random() * (b - a);
  const wahl = (liste) => liste[Math.floor(Math.random() * liste.length)];

  function entfernung(a, b) { // Meter, Luftlinie
    const R = 6371000, r = Math.PI / 180;
    const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function zeitText(t) {
    const tag = Math.floor(t / (24 * STD)) + 1;
    const rest = t % (24 * STD);
    const h = String(Math.floor(rest / STD)).padStart(2, "0");
    const m = String(Math.floor((rest % STD) / MIN)).padStart(2, "0");
    return `Tag ${tag}  ${h}:${m}`;
  }

  function geld(betrag) {
    return betrag.toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  }

  // ---------- Firmensitz, Firmen, Aufträge ----------

  function hqSetzen(lat, lon) {
    stand.hq = { lat, lon };
    stand.fahrzeuge = START_FLOTTE.map((typ, i) => ({
      id: id(), name: "Lkw " + (i + 1), typ, pos: { lat, lon }, fahrt: null,
    }));
    meldung("Firmensitz gegründet. Drei Lkw stehen bereit.");
    senden("aenderung");
    speichern();
  }

  function firmenSetzen(firmen) {
    stand.firmen = firmen;
    const anzahl = Math.min(6, Math.floor(firmen.length / 2));
    for (let i = 0; i < anzahl; i++) auftragErzeugen();
    stand.naechsterAuftrag = stand.zeit + zufall(1, 3) * STD;
    senden("aenderung");
    speichern();
  }

  function firma(fid) {
    return stand.firmen.find((f) => f.id === fid) || null;
  }

  function auftragErzeugen() {
    const f = stand.firmen;
    if (f.length < 2) return;
    let von, nach, d = 0;
    for (let versuch = 0; versuch < 12; versuch++) {
      von = wahl(f); nach = wahl(f);
      if (von === nach) continue;
      d = entfernung(von, nach);
      if (d > 3000) break;
    }
    if (!von || !nach || von === nach) return;

    const km = Math.max(1, Math.round((d * 1.3) / 1000));
    const r = Math.random();
    const gewicht = r < 0.35 ? Math.round(zufall(0.5, 2.8) * 10) / 10   // Kleinsendung
      : r < 0.65 ? Math.round(zufall(3, 9))                             // Teilladung
      : Math.round(zufall(10, 24));                                     // Komplettladung
    const paletten = Math.max(1, Math.min(33, Math.round(gewicht * zufall(0.8, 1.6) + (gewicht < 3 ? 2 : 0))));
    const lohn = Math.round((90 + km * (1.25 + gewicht * 0.04)) / 5) * 5;
    stand.auftraege.push({
      id: id(),
      von: von.id,
      nach: nach.id,
      ware: wahl(WAREN[von.art] || WAREN.lager),
      gewicht,
      paletten,
      km,
      lohn,
      status: "offen",
      fahrzeug: null,
      erstellt: stand.zeit,
    });
  }

  // ---------- Fahrzeuge ----------

  function typ(v) {
    return TYPEN[v.typ] || TYPEN.sattel;
  }

  // Kann das Fahrzeug den Auftrag übernehmen? (später: Aufbau, Zuladung mehrerer Aufträge)
  function passt(v, a) {
    const t = typ(v);
    if (a.gewicht > t.nutzlast) return { ok: false, grund: `zu schwer (max. ${zahl(t.nutzlast)} t)` };
    if (a.paletten > t.paletten) return { ok: false, grund: `zu wenig Platz (max. ${t.paletten} Paletten)` };
    if (v.fahrt) return { ok: false, grund: "unterwegs, frei ab " + zeitText(v.fahrt.ende) };
    return { ok: true, grund: "" };
  }

  function zahl(x) {
    return x.toLocaleString("de-DE", { maximumFractionDigits: 1 });
  }

  // ---------- Fahrten ----------

  // route: { geometrie: [[lat,lon],...], abschnitte: [{distanz, dauer}, {distanz, dauer}] }
  // (dauer in Sekunden, distanz in Metern)
  function fahrtStarten(fahrzeugId, auftragId, route) {
    const v = stand.fahrzeuge.find((x) => x.id === fahrzeugId);
    const a = stand.auftraege.find((x) => x.id === auftragId);
    if (!v || !a || a.status !== "offen" || !passt(v, a).ok) return false;

    const [anfahrt, transport] = route.abschnitte;
    const start = stand.zeit;
    const ankunftAbholung = start + anfahrt.dauer * 1000;
    const abfahrt = ankunftAbholung + LADEZEIT;
    const ankunftZiel = abfahrt + transport.dauer * 1000;
    const ende = ankunftZiel + LADEZEIT;

    v.fahrt = {
      auftrag: a.id,
      start, ankunftAbholung, abfahrt, ankunftZiel, ende,
      geometrie: route.geometrie,
      d0: anfahrt.distanz,
      d1: transport.distanz,
    };
    a.status = "vergeben";
    a.fahrzeug = v.id;
    meldung(`${v.name} fährt los: ${firma(a.von).name} → ${firma(a.nach).name}.`);
    senden("aenderung");
    speichern();
    return true;
  }

  function phase(v, t = stand.zeit) {
    const f = v.fahrt;
    if (!f) return "frei";
    if (t < f.ankunftAbholung) return "anfahrt";
    if (t < f.abfahrt) return "beladen";
    if (t < f.ankunftZiel) return "transport";
    return "entladen";
  }

  // Länge der gespeicherten Linie, je Fahrt nur einmal berechnet
  const kumCache = new WeakMap();
  function kumulativ(f) {
    let k = kumCache.get(f);
    if (!k) {
      k = [0];
      for (let i = 1; i < f.geometrie.length; i++) {
        const a = f.geometrie[i - 1], b = f.geometrie[i];
        k.push(k[i - 1] + entfernung({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }));
      }
      kumCache.set(f, k);
    }
    return k;
  }

  function position(v, t = stand.zeit) {
    const f = v.fahrt;
    if (!f) return v.pos;
    let d;
    if (t < f.ankunftAbholung) d = f.d0 * (t - f.start) / Math.max(1, f.ankunftAbholung - f.start);
    else if (t < f.abfahrt) d = f.d0;
    else if (t < f.ankunftZiel) d = f.d0 + f.d1 * (t - f.abfahrt) / Math.max(1, f.ankunftZiel - f.abfahrt);
    else d = f.d0 + f.d1;

    const k = kumulativ(f);
    const gesamt = k[k.length - 1];
    const ziel = Math.max(0, Math.min(gesamt, d * gesamt / Math.max(1, f.d0 + f.d1)));
    // Abschnitt suchen (binär)
    let lo = 0, hi = k.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (k[mid] <= ziel) lo = mid; else hi = mid;
    }
    const a = f.geometrie[lo], b = f.geometrie[hi] || a;
    const teil = k[hi] > k[lo] ? (ziel - k[lo]) / (k[hi] - k[lo]) : 0;
    return { lat: a[0] + (b[0] - a[0]) * teil, lon: a[1] + (b[1] - a[1]) * teil };
  }

  function fahrtenPruefen() {
    let geaendert = false;
    for (const v of stand.fahrzeuge) {
      const f = v.fahrt;
      if (!f || stand.zeit < f.ende) continue;
      const a = stand.auftraege.find((x) => x.id === f.auftrag);
      const ziel = f.geometrie[f.geometrie.length - 1];
      v.pos = { lat: ziel[0], lon: ziel[1] };
      v.fahrt = null;
      const km = Math.round((f.d0 + f.d1) / 1000);
      const kosten = Math.round(km * KOSTEN_PRO_KM);
      if (a) {
        stand.konto += a.lohn - kosten;
        stand.auftraege = stand.auftraege.filter((x) => x !== a);
        meldung(`${v.name} hat geliefert: +${geld(a.lohn)} Lohn, −${geld(kosten)} Kosten (${km} km).`);
      }
      geaendert = true;
    }
    if (geaendert) { senden("aenderung"); speichern(); }
  }

  function auftraegePruefen() {
    if (stand.firmen.length < 2 || stand.zeit < stand.naechsterAuftrag) return;
    const offen = stand.auftraege.filter((a) => a.status === "offen").length;
    if (offen < MAX_OFFENE_AUFTRAEGE) {
      auftragErzeugen();
      meldung("Neuer Frachtauftrag eingegangen.");
      senden("aenderung");
    }
    stand.naechsterAuftrag = stand.zeit + zufall(1, 3) * STD;
  }

  // ---------- Uhr ----------

  let zuletzt = performance.now();
  let seitSpeichern = 0;

  setInterval(() => {
    const jetzt = performance.now();
    const dt = Math.min(5000, jetzt - zuletzt);
    zuletzt = jetzt;
    if (document.hidden || !stand.hq) return;

    stand.zeit += dt * TEMPO;
    fahrtenPruefen();
    auftraegePruefen();
    senden("takt");

    seitSpeichern += dt;
    if (seitSpeichern > 5000) { seitSpeichern = 0; speichern(); }
  }, 200);

  document.addEventListener("visibilitychange", () => {
    zuletzt = performance.now();
    if (document.hidden) speichern();
  });
  window.addEventListener("pagehide", speichern);

  function neuesSpiel() {
    stand = neuerStand();
    speichern();
    senden("aenderung");
    senden("takt");
  }

  SpediPro.spiel = {
    get stand() { return stand; },
    an, aus,
    hqSetzen, firmenSetzen, firma, fahrtStarten, phase, position, typ, passt, zahl,
    KOSTEN_PRO_KM, LADEZEIT,
    neuesSpiel, speichern, meldung,
    zeitText, geld, entfernung,
  };
})();
