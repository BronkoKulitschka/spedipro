// SpediPro – Anwendung „Disposition“
//
// Ablauf:
//   1. Auftrag wählen
//   2. Fahrzeug wählen – die Route wird sofort berechnet und angezeigt,
//      inklusive Anfahrt, falls der Lkw nicht schon beim Absender steht
//   3. Losschicken
//
// Fahrzeuge, die den Auftrag nicht übernehmen können (zu schwer, zu wenig
// Stellplätze, unterwegs), werden ausgegraut und mit Grund angezeigt.

(function () {
  "use strict";

  const spiel = () => SpediPro.spiel;
  const PFAD = "js/apps/disposition/";
  const AM_ORT = 300; // Meter: so nah gilt ein Lkw als „steht beim Absender“

  let karte = null;
  let ebenen = null;
  let elemente = null;
  let auswahl = { fahrzeug: null, auftrag: null };
  let reiter = "auftraege";
  let beobachter = null;
  let takte = 0;
  let firmenSucheLaeuft = false;

  // Routenvorschau für die aktuelle Auswahl
  let vorschau = null; // { fahrzeug, auftrag, route | null, fehler | null }
  let vorschauNr = 0;

  const PHASEN = {
    frei: "bereit",
    anfahrt: "Anfahrt zum Absender",
    beladen: "wird beladen",
    transport: "unterwegs zum Empfänger",
    entladen: "wird entladen",
  };

  function symbol(datei, klasse, groesse = 28) {
    return L.divIcon({
      className: "dispo-markierung " + (klasse || ""),
      html: `<img src="${PFAD}${datei}" width="${groesse}" height="${groesse}" alt="">`,
      iconSize: [groesse, groesse],
      iconAnchor: [groesse / 2, groesse / 2],
    });
  }

  function text(s) {
    const d = document.createElement("div");
    d.textContent = s;
    return d.innerHTML;
  }

  const km = (m) => Math.round(m / 1000);
  function dauer(sekunden) {
    const min = Math.round(sekunden / 60);
    return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
  }

  // ---------- Aufbau ----------

  function starten(inhalt) {
    inhalt.classList.add("ohne-rand");
    inhalt.innerHTML = `
      <div class="dispo">
        <div class="dispo-leiste">
          <span class="dispo-feld vertieft-flach" data-zeit></span>
          <span class="dispo-feld vertieft-flach" data-konto></span>
          <span class="dispo-luecke"></span>
          <button type="button" class="knopf klein" data-routing>Routing…</button>
          <button type="button" class="knopf klein" data-neu>Neues Spiel</button>
        </div>
        <div class="dispo-karte vertieft">
          <div class="dispo-karte-flaeche"></div>
          <div class="dispo-hinweis erhaben" data-hinweis hidden>
            <p><b>Willkommen bei SpediPro!</b></p>
            <p>Tippe auf die Karte, um deinen Firmensitz zu gründen – irgendwo auf der Welt.</p>
            <div class="knopfreihe"><button type="button" class="knopf" data-standort>Mein Standort</button></div>
          </div>
        </div>
        <div class="reiter">
          <button type="button" class="reiter-knopf" data-reiter="auftraege">1. Auftrag</button>
          <button type="button" class="reiter-knopf" data-reiter="fahrzeuge">2. Fahrzeug</button>
        </div>
        <ul class="liste scrollbar" data-liste></ul>
        <div class="dispo-aktion">
          <div class="dispo-auswahl" data-auswahl></div>
          <button type="button" class="knopf" data-los disabled>3. Losschicken</button>
        </div>
        <div class="statusleiste"><span class="vertieft-flach" data-meldung></span></div>

        <div class="dispo-dialog erhaben" data-dialog hidden>
          <div class="titelleiste"><span class="titel-text">Routing</span></div>
          <div class="dispo-dialog-inhalt">
            <p>Ohne Schlüssel rechnet SpediPro Routen mit dem freien OSRM-Server (Straßennetz für Pkw, Fahrzeit für Lkw angepasst).</p>
            <p>Mit einem kostenlosen Schlüssel von <b>openrouteservice.org</b> fahren deine Lkw echte Lkw-Routen (Höhe, Gewicht, Durchfahrtsverbote).</p>
            <label>Schlüssel:<br><input type="text" class="eingabe" data-schluessel autocomplete="off" spellcheck="false"></label>
            <div class="knopfreihe">
              <button type="button" class="knopf" data-speichern>OK</button>
              <button type="button" class="knopf" data-abbrechen>Abbrechen</button>
            </div>
          </div>
        </div>
      </div>`;

    const $ = (s) => inhalt.querySelector(s);
    elemente = {
      zeit: $("[data-zeit]"), konto: $("[data-konto]"), hinweis: $("[data-hinweis]"),
      liste: $("[data-liste]"), auswahl: $("[data-auswahl]"), los: $("[data-los]"),
      meldung: $("[data-meldung]"), dialog: $("[data-dialog]"), schluessel: $("[data-schluessel]"),
      reiter: inhalt.querySelectorAll("[data-reiter]"),
    };

    kartenAufbau($(".dispo-karte-flaeche"));

    elemente.reiter.forEach((k) => k.addEventListener("click", () => reiterWechseln(k.dataset.reiter)));
    elemente.liste.addEventListener("click", listeGeklickt);
    elemente.auswahl.addEventListener("click", (e) => {
      if (e.target.closest("[data-abwaehlen]")) { auswahl = { fahrzeug: null, auftrag: null }; vorschau = null; reiterWechseln("auftraege"); allesZeichnen(); }
    });
    elemente.los.addEventListener("click", losschicken);
    $("[data-standort]").addEventListener("click", standortVerwenden);
    $("[data-routing]").addEventListener("click", () => {
      elemente.schluessel.value = SpediPro.welt.orsSchluessel();
      elemente.dialog.hidden = false;
    });
    $("[data-abbrechen]").addEventListener("click", () => { elemente.dialog.hidden = true; });
    $("[data-speichern]").addEventListener("click", () => {
      SpediPro.welt.orsSchluesselSetzen(elemente.schluessel.value);
      elemente.dialog.hidden = true;
      vorschau = null;
      vorschauLaden();
      zeigeMeldung(SpediPro.welt.orsSchluessel() ? "Lkw-Routing über openrouteservice aktiv." : "Routing über OSRM.");
    });
    $("[data-neu]").addEventListener("click", () => {
      if (confirm("Neues Spiel beginnen? Der bisherige Spielstand geht verloren.")) {
        auswahl = { fahrzeug: null, auftrag: null };
        vorschau = null;
        spiel().neuesSpiel();
        karte.setView([30, 10], 2);
        reiterWechseln("auftraege");
      }
    });

    spiel().an("takt", beiTakt);
    spiel().an("aenderung", allesZeichnen);
    spiel().an("meldung", zeigeMeldung);

    reiterWechseln("auftraege");
    allesZeichnen();
    const letzte = spiel().stand.meldungen[0];
    zeigeMeldung(letzte ? letzte.text : "Bereit.");

    const s = spiel().stand;
    if (s.hq && s.firmen.length < 2) firmenHolen(s.hq.lat, s.hq.lon);
  }

  function kartenAufbau(el) {
    karte = L.map(el, { zoomControl: true, worldCopyJump: true });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(karte);

    ebenen = {
      routen: L.layerGroup().addTo(karte),
      vorschau: L.layerGroup().addTo(karte),
      auftraege: L.layerGroup().addTo(karte),
      hq: L.layerGroup().addTo(karte),
      fahrzeuge: L.layerGroup().addTo(karte),
      lkw: new Map(),
    };

    const s = spiel().stand;
    if (s.hq) {
      const punkte = [[s.hq.lat, s.hq.lon], ...s.firmen.map((f) => [f.lat, f.lon])];
      if (punkte.length > 1) karte.fitBounds(punkte, { padding: [20, 20], maxZoom: 12 });
      else karte.setView([s.hq.lat, s.hq.lon], 11);
    } else {
      karte.setView([30, 10], 2);
    }

    karte.on("click", (e) => {
      if (!spiel().stand.hq) gruenden(e.latlng.lat, e.latlng.lng);
    });

    beobachter = new ResizeObserver(() => karte && karte.invalidateSize());
    beobachter.observe(el);
  }

  // ---------- Firmensitz und Firmen ----------

  function standortVerwenden() {
    if (!navigator.geolocation) { zeigeMeldung("Standort nicht verfügbar – bitte auf die Karte tippen."); return; }
    zeigeMeldung("Standort wird ermittelt…");
    navigator.geolocation.getCurrentPosition(
      (p) => gruenden(p.coords.latitude, p.coords.longitude),
      () => zeigeMeldung("Standort nicht freigegeben – bitte auf die Karte tippen."),
      { timeout: 10000 }
    );
  }

  function gruenden(lat, lon) {
    if (spiel().stand.hq) return;
    spiel().hqSetzen(lat, lon);
    karte.setView([lat, lon], 11);
    firmenHolen(lat, lon);
  }

  async function firmenHolen(lat, lon) {
    if (firmenSucheLaeuft) return;
    firmenSucheLaeuft = true;
    zeigeMeldung("Suche Firmen in der Umgebung…");
    listeZeichnen();
    try {
      const { firmen, erfunden } = await SpediPro.welt.firmenSuchen(lat, lon);
      if (firmen.length < 2) {
        zeigeMeldung("Hier gibt es kaum Firmen. Neues Spiel und einen anderen Ort wählen?");
        return;
      }
      spiel().firmenSetzen(firmen);
      const echt = firmen.length - erfunden;
      spiel().meldung(erfunden
        ? `${firmen.length} Auftraggeber (${echt} aus Kartendaten, ${erfunden} erfunden) – die ersten Aufträge sind da.`
        : `${firmen.length} Firmen in der Umgebung gefunden – die ersten Aufträge sind da.`);
      if (karte) {
        karte.fitBounds([[lat, lon], ...firmen.map((f) => [f.lat, f.lon])], { padding: [20, 20], maxZoom: 12 });
      }
    } catch (e) {
      console.error(e);
      zeigeMeldung("Firmensuche fehlgeschlagen: " + e.message);
    } finally {
      firmenSucheLaeuft = false;
      if (elemente) reiterWechseln("auftraege");
    }
  }

  // ---------- Routenvorschau ----------

  // Wird bei jeder Auswahländerung aufgerufen; berechnet die Route nur, wenn
  // Auftrag + passendes Fahrzeug gewählt sind und sich etwas geändert hat.
  async function vorschauLaden() {
    const s = spiel().stand;
    const v = s.fahrzeuge.find((x) => x.id === auswahl.fahrzeug);
    const a = s.auftraege.find((x) => x.id === auswahl.auftrag && x.status === "offen");
    if (!v || !a || !spiel().passt(v, a).ok) { vorschau = null; return; }
    if (vorschau && vorschau.fahrzeug === v.id && vorschau.auftrag === a.id && (vorschau.route || vorschau.laedt)) return;

    const nr = ++vorschauNr;
    vorschau = { fahrzeug: v.id, auftrag: a.id, route: null, fehler: null, laedt: true };
    aktionZeichnen();
    try {
      const route = await SpediPro.welt.route([v.pos, spiel().firma(a.von), spiel().firma(a.nach)]);
      if (nr !== vorschauNr) return; // inzwischen etwas anderes gewählt
      vorschau = { fahrzeug: v.id, auftrag: a.id, route, fehler: null, laedt: false };
      const g = route.geometrie;
      if (karte && g.length) karte.fitBounds(g, { padding: [30, 30], maxZoom: 13 });
    } catch (e) {
      if (nr !== vorschauNr) return;
      vorschau = { fahrzeug: v.id, auftrag: a.id, route: null, fehler: e.message, laedt: false };
    }
    allesZeichnen();
  }

  // Linie am Abholpunkt in Anfahrt und Transport teilen
  function teilen(geometrie, abholung, anfahrtMeter) {
    if (anfahrtMeter < AM_ORT) return [[], geometrie];
    let beste = 0, besterAbstand = Infinity;
    geometrie.forEach((p, i) => {
      const d = spiel().entfernung({ lat: p[0], lon: p[1] }, abholung);
      if (d < besterAbstand) { besterAbstand = d; beste = i; }
    });
    return [geometrie.slice(0, beste + 1), geometrie.slice(beste)];
  }

  // ---------- Zeichnen ----------

  function allesZeichnen() {
    if (!karte) return;
    const s = spiel().stand;
    elemente.hinweis.hidden = !!s.hq;

    // Firmensitz
    ebenen.hq.clearLayers();
    if (s.hq) {
      L.marker([s.hq.lat, s.hq.lon], { icon: symbol("depot.svg", "", 32), interactive: false, zIndexOffset: -100 })
        .addTo(ebenen.hq);
    }

    // Aufträge
    ebenen.auftraege.clearLayers();
    for (const a of s.auftraege) {
      if (a.status !== "offen") continue;
      const von = spiel().firma(a.von);
      if (!von) continue;
      const gewaehlt = a.id === auswahl.auftrag;
      const m = L.marker([von.lat, von.lon], { icon: symbol("paket.svg", gewaehlt ? "gewaehlt" : "", 24) });
      m.on("click", () => auftragWaehlen(a.id, true));
      m.addTo(ebenen.auftraege);
      if (gewaehlt) {
        const nach = spiel().firma(a.nach);
        if (nach) {
          L.marker([nach.lat, nach.lon], { icon: symbol("ziel.svg", "", 24), interactive: false }).addTo(ebenen.auftraege);
          if (!(vorschau && vorschau.route)) {
            L.polyline([[von.lat, von.lon], [nach.lat, nach.lon]], { color: "#000080", weight: 2, dashArray: "6 6" })
              .addTo(ebenen.auftraege);
          }
        }
      }
    }

    // Vorschau: Anfahrt (gestrichelt, grau) und Transport (blau)
    ebenen.vorschau.clearLayers();
    if (vorschau && vorschau.route) {
      const r = vorschau.route;
      const auftrag = s.auftraege.find((x) => x.id === vorschau.auftrag);
      const abholung = auftrag && spiel().firma(auftrag.von);
      const [anfahrt, transport] = abholung ? teilen(r.geometrie, abholung, r.abschnitte[0].distanz) : [[], r.geometrie];
      if (anfahrt.length > 1) L.polyline(anfahrt, { color: "#606060", weight: 4, dashArray: "8 6", opacity: 0.9 }).addTo(ebenen.vorschau);
      if (transport.length > 1) L.polyline(transport, { color: "#000080", weight: 4, opacity: 0.85 }).addTo(ebenen.vorschau);
    }

    // Routen fahrender Lkw
    ebenen.routen.clearLayers();
    for (const v of s.fahrzeuge) {
      if (!v.fahrt) continue;
      L.polyline(v.fahrt.geometrie, {
        color: v.id === auswahl.fahrzeug ? "#c00000" : "#1084d0",
        weight: v.id === auswahl.fahrzeug ? 4 : 3,
        opacity: 0.7,
      }).addTo(ebenen.routen);
    }

    // Lkw-Markierungen
    for (const [vid, m] of ebenen.lkw) {
      if (!s.fahrzeuge.some((v) => v.id === vid)) { m.remove(); ebenen.lkw.delete(vid); }
    }
    for (const v of s.fahrzeuge) {
      let m = ebenen.lkw.get(v.id);
      const klasse = (v.fahrt ? "faehrt" : "frei") + (v.id === auswahl.fahrzeug ? " gewaehlt" : "");
      const icon = symbol("lkw.svg", klasse, 28);
      if (!m) {
        m = L.marker([0, 0], { icon, zIndexOffset: 500 });
        m.on("click", () => fahrzeugGeklickt(v.id));
        m.addTo(ebenen.fahrzeuge);
        ebenen.lkw.set(v.id, m);
      } else {
        m.setIcon(icon);
      }
    }
    fahrzeugePositionieren();

    listeZeichnen();
    kopfZeichnen();
    aktionZeichnen();
  }

  function fahrzeugePositionieren() {
    for (const v of spiel().stand.fahrzeuge) {
      const m = ebenen.lkw.get(v.id);
      if (m) {
        const p = spiel().position(v);
        m.setLatLng([p.lat, p.lon]);
      }
    }
  }

  function kopfZeichnen() {
    const s = spiel().stand;
    elemente.zeit.textContent = spiel().zeitText(s.zeit);
    elemente.konto.textContent = "Konto: " + spiel().geld(s.konto);
    elemente.konto.classList.toggle("minus", s.konto < 0);
  }

  function auftragsZeile(a) {
    const von = spiel().firma(a.von), nach = spiel().firma(a.nach);
    return `<b>${text(von.name)}</b> → <b>${text(nach.name)}</b>
      <small>${text(a.ware)} · ${spiel().zahl(a.gewicht)} t · ${a.paletten} Pal. · ca. ${a.km} km · ${spiel().geld(a.lohn)}</small>`;
  }

  function listeZeichnen() {
    const s = spiel().stand;
    let html = "";

    if (reiter === "auftraege") {
      const offen = s.auftraege.filter((a) => a.status === "offen" && spiel().firma(a.von) && spiel().firma(a.nach));
      for (const a of offen) {
        html += `<li class="liste-zeile${a.id === auswahl.auftrag ? " gewaehlt" : ""}" data-auftrag="${a.id}">
          <img src="${PFAD}paket.svg" width="20" height="20" alt="">
          <div>${auftragsZeile(a)}</div></li>`;
      }
      if (!offen.length) {
        if (!s.hq) html = '<li class="liste-leer">Zuerst den Firmensitz gründen.</li>';
        else if (firmenSucheLaeuft) html = '<li class="liste-leer">Suche Firmen in der Umgebung…</li>';
        else if (s.firmen.length < 2) html = `<li class="liste-leer">Noch keine Auftraggeber gefunden.
          <div class="knopfreihe links"><button type="button" class="knopf" data-erneut>Erneut suchen</button></div></li>`;
        else html = '<li class="liste-leer">Gerade keine offenen Aufträge – neue kommen laufend herein.</li>';
      }
    } else {
      const a = s.auftraege.find((x) => x.id === auswahl.auftrag && x.status === "offen");
      const von = a && spiel().firma(a.von);
      // mit Auftrag: passende zuerst, dann nach Entfernung zum Absender
      const liste = s.fahrzeuge.map((v) => {
        const p = spiel().position(v);
        const weg = von ? spiel().entfernung(p, von) : 0;
        return { v, weg, passt: a ? spiel().passt(v, a) : { ok: !v.fahrt, grund: "" } };
      });
      if (a) liste.sort((x, y) => (y.passt.ok - x.passt.ok) || (x.weg - y.weg));

      for (const { v, weg, passt } of liste) {
        const t = spiel().typ(v);
        let info;
        if (v.fahrt) {
          const fa = s.auftraege.find((x) => x.id === v.fahrt.auftrag);
          const ziel = fa && spiel().firma(fa.nach);
          info = `${PHASEN[spiel().phase(v)]} · frei ab ${spiel().zeitText(v.fahrt.ende)}` + (ziel ? ` · ${text(ziel.name)}` : "");
        } else if (a && !passt.ok) {
          info = passt.grund;
        } else if (a) {
          info = weg < AM_ORT ? "steht beim Absender – keine Anfahrt" : `bereit · Anfahrt ca. ${Math.max(1, km(weg * 1.3))} km`;
        } else {
          info = "bereit";
        }
        const gesperrt = a && !passt.ok;
        html += `<li class="liste-zeile${v.id === auswahl.fahrzeug ? " gewaehlt" : ""}${gesperrt ? " gesperrt" : ""}" data-fahrzeug="${v.id}">
          <img src="${PFAD}lkw.svg" width="20" height="20" alt="" class="${v.fahrt ? "faehrt" : "frei"}">
          <div><b>${text(v.name)}</b> <span class="leise">${text(t.name)} · ${spiel().zahl(t.nutzlast)} t · ${t.paletten} Pal.</span>
          <small>${info}</small></div></li>`;
      }
      if (!s.fahrzeuge.length) html = '<li class="liste-leer">Noch keine Fahrzeuge – zuerst den Firmensitz gründen.</li>';
    }

    // nur neu aufbauen, wenn sich etwas geändert hat – sonst gehen Klicks verloren
    if (html !== elemente.liste.dataset.stand) {
      elemente.liste.innerHTML = html;
      elemente.liste.dataset.stand = html;
    }
  }

  function aktionZeichnen() {
    const s = spiel().stand;
    const a = s.auftraege.find((x) => x.id === auswahl.auftrag && x.status === "offen");
    if (!a) auswahl.auftrag = null;
    const v = s.fahrzeuge.find((x) => x.id === auswahl.fahrzeug);
    const bereit = v && a && spiel().passt(v, a).ok;

    let html;
    if (!a) {
      html = "<b>1.</b> Auftrag wählen";
    } else if (!v || !bereit) {
      const von = spiel().firma(a.von), nach = spiel().firma(a.nach);
      html = `<b>2.</b> Fahrzeug wählen für <b>${text(von.name)}</b> → ${text(nach.name)}`
        + (v && !bereit ? `<small class="warnung">${text(v.name)}: ${text(spiel().passt(v, a).grund)}</small>` : "");
    } else if (!vorschau || vorschau.laedt) {
      html = `<b>${text(v.name)}</b>: Route wird berechnet…`;
    } else if (vorschau.fehler) {
      html = `<b>${text(v.name)}</b>: <span class="warnung">Route nicht möglich – ${text(vorschau.fehler)}</span>`;
    } else {
      const [an, tr] = vorschau.route.abschnitte;
      const gesamt = an.distanz + tr.distanz;
      const kosten = Math.round(km(gesamt) * spiel().KOSTEN_PRO_KM);
      const ende = s.zeit + (an.dauer + tr.dauer) * 1000 + 2 * spiel().LADEZEIT;
      const anfahrt = an.distanz < AM_ORT ? "keine Anfahrt" : `Anfahrt ${km(an.distanz)} km · ${dauer(an.dauer)}`;
      html = `<b>${text(v.name)}</b>: ${anfahrt} | Transport ${km(tr.distanz)} km · ${dauer(tr.dauer)}
        <small>Lohn ${spiel().geld(a.lohn)} − Kosten ${spiel().geld(kosten)} = <b>${spiel().geld(a.lohn - kosten)}</b> · fertig ${spiel().zeitText(ende)}</small>`;
    }
    if (a) html += ' <button type="button" class="link-knopf" data-abwaehlen>× abbrechen</button>';
    elemente.auswahl.innerHTML = html;
    elemente.los.disabled = !(bereit && vorschau && vorschau.route && vorschau.fahrzeug === v.id && vorschau.auftrag === a.id);
  }

  function zeigeMeldung(t) {
    if (elemente) elemente.meldung.textContent = t;
  }

  function beiTakt() {
    if (!karte) return;
    fahrzeugePositionieren();
    kopfZeichnen();
    if (++takte % 5 === 0 && reiter === "fahrzeuge") listeZeichnen();
  }

  // ---------- Auswahl ----------

  function reiterWechseln(name) {
    reiter = name;
    elemente.reiter.forEach((k) => k.classList.toggle("aktiv", k.dataset.reiter === name));
    listeZeichnen();
  }

  function listeGeklickt(e) {
    if (e.target.closest("[data-erneut]")) {
      const hq = spiel().stand.hq;
      if (hq) firmenHolen(hq.lat, hq.lon);
      return;
    }
    const zeile = e.target.closest(".liste-zeile");
    if (!zeile) return;
    if (zeile.dataset.auftrag) auftragWaehlen(+zeile.dataset.auftrag, true);
    if (zeile.dataset.fahrzeug) fahrzeugGeklickt(+zeile.dataset.fahrzeug);
  }

  // Schritt 1
  function auftragWaehlen(aid, zoomen) {
    auswahl.auftrag = aid;
    // gewähltes Fahrzeug nur behalten, wenn es auch für diesen Auftrag passt
    const s = spiel().stand;
    const v = s.fahrzeuge.find((x) => x.id === auswahl.fahrzeug);
    const a = s.auftraege.find((x) => x.id === aid);
    if (v && a && !spiel().passt(v, a).ok) auswahl.fahrzeug = null;
    vorschau = null;

    if (a && zoomen) {
      const von = spiel().firma(a.von), nach = spiel().firma(a.nach);
      if (von && nach) karte.fitBounds([[von.lat, von.lon], [nach.lat, nach.lon]], { padding: [40, 40], maxZoom: 13 });
    }
    reiterWechseln("fahrzeuge"); // weiter zu Schritt 2
    allesZeichnen();
    vorschauLaden();
  }

  // Schritt 2 (ohne Auftrag: nur anzeigen, wo der Lkw ist)
  function fahrzeugGeklickt(vid) {
    auswahl.fahrzeug = vid;
    const v = spiel().stand.fahrzeuge.find((x) => x.id === vid);
    if (!auswahl.auftrag && v) {
      const p = spiel().position(v);
      karte.panTo([p.lat, p.lon]);
    }
    if (reiter !== "fahrzeuge") reiterWechseln("fahrzeuge");
    allesZeichnen();
    vorschauLaden();
  }

  // ---------- Schritt 3: Losschicken ----------

  async function losschicken() {
    const s = spiel().stand;
    const v = s.fahrzeuge.find((x) => x.id === auswahl.fahrzeug);
    const a = s.auftraege.find((x) => x.id === auswahl.auftrag);
    if (!v || !a || !vorschau || !vorschau.route || !spiel().passt(v, a).ok) return;

    elemente.los.disabled = true;
    if (spiel().fahrtStarten(v.id, a.id, vorschau.route)) {
      const gesamt = vorschau.route.abschnitte.reduce((x, r) => x + r.distanz, 0);
      zeigeMeldung(`${v.name} ist unterwegs – ${km(gesamt)} km (${vorschau.route.quelle}).`);
      auswahl = { fahrzeug: null, auftrag: null };
      vorschau = null;
      reiterWechseln("auftraege"); // nächster Auftrag
    }
    allesZeichnen();
  }

  // ---------- Anmelden ----------

  SpediPro.apps.registrieren({
    id: "disposition",
    titel: "Disposition",
    symbol: PFAD + "symbol.svg",
    fenster: { breite: 900, hoehe: 640 },
    starten,
    beenden() {
      spiel().aus("takt", beiTakt);
      spiel().aus("aenderung", allesZeichnen);
      spiel().aus("meldung", zeigeMeldung);
      if (beobachter) beobachter.disconnect();
      if (karte) karte.remove();
      karte = null; ebenen = null; elemente = null; beobachter = null; vorschau = null;
    },
  });
})();
