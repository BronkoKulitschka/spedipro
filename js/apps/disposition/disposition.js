// SpediPro – Anwendung „Disposition“
// Karte mit Firmensitz, Fahrzeugen und Aufträgen. Freien Lkw und offenen Auftrag
// wählen, „Losschicken“ – die Route wird über echte Straßen berechnet.

(function () {
  "use strict";

  const spiel = () => SpediPro.spiel;
  const PFAD = "js/apps/disposition/";

  let karte = null;
  let ebenen = null;
  let elemente = null;
  let auswahl = { fahrzeug: null, auftrag: null };
  let reiter = "fahrzeuge";
  let beobachter = null;
  let takte = 0;
  let firmenSucheLaeuft = false;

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
          <button type="button" class="reiter-knopf" data-reiter="fahrzeuge">Fahrzeuge</button>
          <button type="button" class="reiter-knopf" data-reiter="auftraege">Aufträge</button>
        </div>
        <ul class="liste scrollbar" data-liste></ul>
        <div class="dispo-aktion">
          <span class="dispo-auswahl" data-auswahl></span>
          <button type="button" class="knopf" data-los disabled>Losschicken</button>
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

    // Bedienung
    elemente.reiter.forEach((k) => k.addEventListener("click", () => reiterWechseln(k.dataset.reiter)));
    elemente.liste.addEventListener("click", listeGeklickt);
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
      zeigeMeldung(SpediPro.welt.orsSchluessel() ? "Lkw-Routing über openrouteservice aktiv." : "Routing über OSRM.");
    });
    $("[data-neu]").addEventListener("click", () => {
      if (confirm("Neues Spiel beginnen? Der bisherige Spielstand geht verloren.")) {
        auswahl = { fahrzeug: null, auftrag: null };
        spiel().neuesSpiel();
        karte.setView([30, 10], 2);
      }
    });

    spiel().an("takt", beiTakt);
    spiel().an("aenderung", allesZeichnen);
    spiel().an("meldung", zeigeMeldung);

    reiterWechseln("fahrzeuge");
    allesZeichnen();
    const letzte = spiel().stand.meldungen[0];
    zeigeMeldung(letzte ? letzte.text : "Bereit.");

    // Spielstand vorhanden, aber Firmensuche war unterbrochen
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

    // Fenstergröße ändert sich (Maximieren, Drehen) -> Karte anpassen
    beobachter = new ResizeObserver(() => karte && karte.invalidateSize());
    beobachter.observe(el);
  }

  // ---------- Firmensitz ----------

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
      reiterWechseln("auftraege");
    } catch (e) {
      console.error(e);
      zeigeMeldung("Firmensuche fehlgeschlagen: " + e.message);
      firmenSucheLaeuft = false;
      if (elemente) reiterWechseln("auftraege");
    } finally {
      firmenSucheLaeuft = false;
      if (elemente) listeZeichnen();
    }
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

    // Aufträge: Absender (Paket) und bei Auswahl Empfänger (Fahne) + Linie
    ebenen.auftraege.clearLayers();
    for (const a of s.auftraege) {
      if (a.status !== "offen") continue;
      const von = spiel().firma(a.von);
      if (!von) continue;
      const gewaehlt = a.id === auswahl.auftrag;
      const m = L.marker([von.lat, von.lon], { icon: symbol("paket.svg", gewaehlt ? "gewaehlt" : "", 24) });
      m.on("click", () => { auftragWaehlen(a.id); reiterWechseln("auftraege"); });
      m.addTo(ebenen.auftraege);
      if (gewaehlt) {
        const nach = spiel().firma(a.nach);
        if (nach) {
          L.marker([nach.lat, nach.lon], { icon: symbol("ziel.svg", "", 24), interactive: false }).addTo(ebenen.auftraege);
          L.polyline([[von.lat, von.lon], [nach.lat, nach.lon]], { color: "#000080", weight: 2, dashArray: "6 6" })
            .addTo(ebenen.auftraege);
        }
      }
    }

    // Routen der fahrenden Lkw
    ebenen.routen.clearLayers();
    for (const v of s.fahrzeuge) {
      if (!v.fahrt) continue;
      L.polyline(v.fahrt.geometrie, {
        color: v.id === auswahl.fahrzeug ? "#c00000" : "#1084d0",
        weight: v.id === auswahl.fahrzeug ? 4 : 3,
        opacity: 0.8,
      }).addTo(ebenen.routen);
    }

    // Lkw-Markierungen (bleiben bestehen, werden nur bewegt)
    for (const [vid, m] of ebenen.lkw) {
      if (!s.fahrzeuge.some((v) => v.id === vid)) { m.remove(); ebenen.lkw.delete(vid); }
    }
    for (const v of s.fahrzeuge) {
      let m = ebenen.lkw.get(v.id);
      const klasse = (v.fahrt ? "faehrt" : "frei") + (v.id === auswahl.fahrzeug ? " gewaehlt" : "");
      const icon = symbol("lkw.svg", klasse, 28);
      if (!m) {
        m = L.marker([0, 0], { icon, zIndexOffset: 500 });
        m.on("click", () => { fahrzeugWaehlen(v.id); reiterWechseln("fahrzeuge"); });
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

  function listeZeichnen() {
    const s = spiel().stand;
    const z = spiel().zeitText;
    let html = "";

    if (reiter === "fahrzeuge") {
      for (const v of s.fahrzeuge) {
        const ph = spiel().phase(v);
        let zeile = PHASEN[ph];
        if (v.fahrt) {
          const a = s.auftraege.find((x) => x.id === v.fahrt.auftrag);
          const ziel = a && spiel().firma(a.nach);
          zeile += ` · fertig ${z(v.fahrt.ende)}` + (ziel ? ` · ${text(ziel.name)}` : "");
        }
        html += `<li class="liste-zeile${v.id === auswahl.fahrzeug ? " gewaehlt" : ""}" data-fahrzeug="${v.id}">
          <img src="${PFAD}lkw.svg" width="20" height="20" alt="" class="${v.fahrt ? "faehrt" : "frei"}">
          <div><b>${text(v.name)}</b><small>${zeile}</small></div></li>`;
      }
      if (!s.fahrzeuge.length) html = '<li class="liste-leer">Noch keine Fahrzeuge – zuerst den Firmensitz gründen.</li>';
    } else {
      const offen = s.auftraege.filter((a) => a.status === "offen");
      for (const a of offen) {
        const von = spiel().firma(a.von), nach = spiel().firma(a.nach);
        if (!von || !nach) continue;
        html += `<li class="liste-zeile${a.id === auswahl.auftrag ? " gewaehlt" : ""}" data-auftrag="${a.id}">
          <img src="${PFAD}paket.svg" width="20" height="20" alt="">
          <div><b>${text(von.name)}</b> → <b>${text(nach.name)}</b>
          <small>${text(a.ware)}, ${a.gewicht} t · ca. ${a.km} km · ${spiel().geld(a.lohn)}</small></div></li>`;
      }
      if (!offen.length) {
        if (!s.hq) html = '<li class="liste-leer">Zuerst den Firmensitz gründen.</li>';
        else if (firmenSucheLaeuft) html = '<li class="liste-leer">Suche Firmen in der Umgebung…</li>';
        else if (s.firmen.length < 2) html = `<li class="liste-leer">Noch keine Auftraggeber gefunden.
          <div class="knopfreihe links"><button type="button" class="knopf" data-erneut>Erneut suchen</button></div></li>`;
        else html = '<li class="liste-leer">Gerade keine offenen Aufträge – neue kommen laufend herein.</li>';
      }
    }
    // nur neu aufbauen, wenn sich etwas geändert hat – sonst gehen Klicks verloren
    if (html !== elemente.liste.dataset.stand) {
      elemente.liste.innerHTML = html;
      elemente.liste.dataset.stand = html;
    }
  }

  function aktionZeichnen() {
    const s = spiel().stand;
    const v = s.fahrzeuge.find((x) => x.id === auswahl.fahrzeug);
    const a = s.auftraege.find((x) => x.id === auswahl.auftrag && x.status === "offen");
    if (!a) auswahl.auftrag = null;

    const teile = [];
    teile.push(v ? `<b>${text(v.name)}</b>${v.fahrt ? " (unterwegs)" : ""}` : "Lkw wählen");
    teile.push(a ? `<b>${text(spiel().firma(a.von).name)}</b>` : "Auftrag wählen");
    elemente.auswahl.innerHTML = teile.join(" → ");
    elemente.los.disabled = !(v && !v.fahrt && a);
  }

  function zeigeMeldung(t) {
    if (elemente) elemente.meldung.textContent = t;
  }

  function beiTakt() {
    if (!karte) return;
    fahrzeugePositionieren();
    kopfZeichnen();
    if (++takte % 5 === 0 && reiter === "fahrzeuge") listeZeichnen(); // Phasen aktualisieren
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
    if (zeile.dataset.fahrzeug) fahrzeugWaehlen(+zeile.dataset.fahrzeug, true);
    if (zeile.dataset.auftrag) auftragWaehlen(+zeile.dataset.auftrag, true);
  }

  function fahrzeugWaehlen(vid, ausListe) {
    auswahl.fahrzeug = vid;
    const v = spiel().stand.fahrzeuge.find((x) => x.id === vid);
    if (v) {
      const p = spiel().position(v);
      karte.panTo([p.lat, p.lon]);
      // freier Lkw gewählt und noch kein Auftrag -> gleich zu den Aufträgen
      if (ausListe && !v.fahrt && !auswahl.auftrag) { allesZeichnen(); reiterWechseln("auftraege"); return; }
    }
    allesZeichnen();
  }

  function auftragWaehlen(aid, ausListe) {
    auswahl.auftrag = aid;
    const a = spiel().stand.auftraege.find((x) => x.id === aid);
    if (a && ausListe) {
      const von = spiel().firma(a.von), nach = spiel().firma(a.nach);
      if (von && nach) karte.fitBounds([[von.lat, von.lon], [nach.lat, nach.lon]], { padding: [40, 40], maxZoom: 13 });
    }
    allesZeichnen();
  }

  // ---------- Losschicken ----------

  async function losschicken() {
    const s = spiel().stand;
    const v = s.fahrzeuge.find((x) => x.id === auswahl.fahrzeug);
    const a = s.auftraege.find((x) => x.id === auswahl.auftrag);
    if (!v || !a || v.fahrt || a.status !== "offen") return;

    const von = spiel().firma(a.von), nach = spiel().firma(a.nach);
    elemente.los.disabled = true;
    zeigeMeldung("Route über das Straßennetz wird berechnet…");
    try {
      const route = await SpediPro.welt.route([v.pos, von, nach]);
      if (spiel().fahrtStarten(v.id, a.id, route)) {
        const km = Math.round(route.abschnitte.reduce((x, r) => x + r.distanz, 0) / 1000);
        zeigeMeldung(`${v.name} ist unterwegs – ${km} km (${route.quelle}).`);
        auswahl.auftrag = null;
        reiterWechseln("fahrzeuge");
      }
    } catch (e) {
      console.error(e);
      zeigeMeldung("Route nicht möglich: " + e.message);
    }
    allesZeichnen();
  }

  // ---------- Anmelden ----------

  SpediPro.apps.registrieren({
    id: "disposition",
    titel: "Disposition",
    symbol: PFAD + "symbol.svg",
    fenster: { breite: 900, hoehe: 620 },
    starten,
    beenden() {
      spiel().aus("takt", beiTakt);
      spiel().aus("aenderung", allesZeichnen);
      spiel().aus("meldung", zeigeMeldung);
      if (beobachter) beobachter.disconnect();
      if (karte) karte.remove();
      karte = null; ebenen = null; elemente = null; beobachter = null;
    },
  });
})();
