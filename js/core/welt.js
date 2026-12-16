// SpediPro – Verbindung zur echten Welt
//
// • Firmen:  aus OpenStreetMap (Overpass-API) – Lager, Industrie, Großhandel, Märkte.
//            Echte Namen werden durch erfundene ersetzt (immer gleich je Firma).
// • Routen:  nur über echte Straßen. Standard: OSRM-Demo-Server (Pkw-Profil,
//            Fahrzeit für Lkw angepasst). Mit eigenem openrouteservice-Schlüssel:
//            echtes Lkw-Profil (Höhe, Gewicht, Durchfahrtsverbote).

(function () {
  "use strict";

  const SpediPro = (self.SpediPro = self.SpediPro || {});

  // Mehrere Overpass-Server: fällt einer aus, wird der nächste versucht
  const OVERPASS = [
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];
  const OVERPASS_ZEITLIMIT = 35000; // ms je Versuch
  const OSRM = "https://router.project-osrm.org/route/v1/driving/";
  const ORS = "https://api.openrouteservice.org/v2/directions/driving-hgv/geojson";
  const ORS_SCHLUESSEL = "spedipro-ors-schluessel";
  const LKW_FAKTOR_OSRM = 1.25; // Lkw sind langsamer als Pkw

  // ---------- Fantasienamen ----------

  const SILBE1 = ["Bran", "Hol", "Ker", "Wal", "Stein", "Mar", "Lin", "Ost", "Ber", "Fal", "Gun", "Rei",
    "Tan", "Vel", "Dorn", "Har", "Kla", "Mor", "Ros", "Sel", "Alt", "Eck", "Grau", "Hein", "Lau", "Nor", "Wend"];
  const SILBE2 = ["ke", "ner", "mann", "berg", "dorf", "hoff", "ling", "rath", "bach", "wig", "feld",
    "stedt", "inger", "er", "hausen", "brück", "horst", "au", "eck"];
  const ZUSATZ = {
    lager: ["Logistik", "Lagerhaus", "Distribution", "Umschlag"],
    industrie: ["Werke", "Industrie", "Metallbau", "Kunststoffe", "Maschinenbau", "Chemie"],
    handel: ["Großhandel", "Handel", "Markt", "Versorgung"],
  };
  const FORM = ["GmbH", "GmbH & Co. KG", "AG", "KG", "e.K."];

  function zufallsGenerator(saat) { // kleiner, reproduzierbarer Zufall
    let s = saat >>> 0 || 1;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  }

  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  function fantasiename(osmId, art) {
    const r = zufallsGenerator(hash(osmId));
    const w = (l) => l[Math.floor(r() * l.length)];
    return `${w(SILBE1)}${w(SILBE2)} ${w(ZUSATZ[art])} ${w(FORM)}`;
  }

  // ---------- Firmen laden ----------

  function art(tags) {
    if (tags.shop) return "handel";
    if (tags.building === "warehouse" || /logist|lager|spedition|distribution/i.test(tags.name || "")) return "lager";
    return "industrie";
  }

  // Fragt die Overpass-Server der Reihe nach, bis einer gültige Daten liefert.
  // Der zuletzt erfolgreiche Server wird beim nächsten Mal zuerst gefragt.
  let besterServer = 0;
  async function overpassFragen(abfrage) {
    let letzterFehler = null;
    for (let i = 0; i < OVERPASS.length; i++) {
      const nr = (besterServer + i) % OVERPASS.length;
      const abbruch = new AbortController();
      const uhr = setTimeout(() => abbruch.abort(), OVERPASS_ZEITLIMIT);
      try {
        const antwort = await fetch(OVERPASS[nr], {
          method: "POST",
          body: "data=" + encodeURIComponent(abfrage),
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          signal: abbruch.signal,
        });
        if (!antwort.ok) throw new Error("Server antwortet mit " + antwort.status);
        const daten = await antwort.json();
        if (!Array.isArray(daten.elements)) throw new Error("ungültige Antwort");
        if (daten.remark && /error/i.test(daten.remark) && !daten.elements.length) throw new Error(daten.remark);
        besterServer = nr;
        return daten;
      } catch (e) {
        letzterFehler = e.name === "AbortError" ? new Error("Zeitüberschreitung") : e;
        console.warn("Overpass-Server", OVERPASS[nr], "fehlgeschlagen:", letzterFehler.message);
      } finally {
        clearTimeout(uhr);
      }
    }
    throw new Error("Kein Kartenserver erreichbar (" + (letzterFehler ? letzterFehler.message : "?") + ")");
  }

  async function firmenLaden(lat, lon, radius) {
    const um = `(around:${radius},${lat},${lon})`;
    const abfrage = `[out:json][timeout:25];
(
  nwr["building"~"^(warehouse|industrial|factory)$"]["name"]${um};
  nwr["landuse"="industrial"]["name"]${um};
  nwr["man_made"="works"]["name"]${um};
  nwr["industrial"]["name"]${um};
  nwr["shop"~"^(supermarket|wholesale|doityourself|hardware|trade)$"]["name"]${um};
);
out center tags 400;`;

    const daten = await overpassFragen(abfrage);

    const firmen = [];
    const gesehen = new Set();
    for (const e of daten.elements || []) {
      const p = e.center || e;
      if (p.lat == null || p.lon == null) continue;
      const osmId = e.type + "/" + e.id;
      const a = art(e.tags || {});
      const name = fantasiename(osmId, a);
      if (gesehen.has(name)) continue;
      gesehen.add(name);
      firmen.push({
        id: osmId,
        name,
        art: a,
        ort: (e.tags && (e.tags["addr:city"] || e.tags["addr:place"])) || "",
        lat: p.lat,
        lon: p.lon,
      });
    }
    return firmen;
  }

  // Sucht in wachsendem Umkreis, bis genug Firmen gefunden sind
  async function firmenSuchen(lat, lon) {
    let firmen = [];
    let fehler = null;
    for (const radius of [25000, 60000, 120000]) {
      try {
        const neu = await firmenLaden(lat, lon, radius);
        if (neu.length > firmen.length) firmen = neu;
      } catch (e) {
        fehler = e;
        if (firmen.length) break; // was wir haben, reicht zur Not
      }
      if (firmen.length >= 12) break;
    }
    if (!firmen.length && fehler) throw fehler;
    // nicht zu viele: zufällig 80 auswählen
    firmen.sort(() => Math.random() - 0.5);
    return firmen.slice(0, 80);
  }

  // ---------- Routen ----------

  function orsSchluessel() {
    try { return localStorage.getItem(ORS_SCHLUESSEL) || ""; } catch (e) { return ""; }
  }

  function orsSchluesselSetzen(s) {
    try {
      if (s) localStorage.setItem(ORS_SCHLUESSEL, s.trim());
      else localStorage.removeItem(ORS_SCHLUESSEL);
    } catch (e) { /* egal */ }
  }

  // Punkte sehr nah beieinander zusammenfassen, spart Speicher
  function ausduennen(punkte) {
    const ergebnis = [punkte[0]];
    let letzter = punkte[0];
    for (let i = 1; i < punkte.length - 1; i++) {
      const p = punkte[i];
      if (Math.abs(p[0] - letzter[0]) + Math.abs(p[1] - letzter[1]) > 0.0003) {
        ergebnis.push(p);
        letzter = p;
      }
    }
    ergebnis.push(punkte[punkte.length - 1]);
    return ergebnis;
  }

  async function routeOsrm(punkte) {
    const koord = punkte.map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
    const antwort = await fetch(`${OSRM}${koord}?overview=full&geometries=geojson`);
    if (!antwort.ok) throw new Error("Routing-Server antwortet mit " + antwort.status);
    const daten = await antwort.json();
    if (daten.code !== "Ok" || !daten.routes || !daten.routes.length) throw new Error("Keine Straßenverbindung gefunden");
    const r = daten.routes[0];
    return {
      quelle: "OSRM",
      geometrie: ausduennen(r.geometry.coordinates.map(([lon, lat]) => [lat, lon])),
      abschnitte: r.legs.map((l) => ({ distanz: l.distance, dauer: l.duration * LKW_FAKTOR_OSRM })),
    };
  }

  async function routeOrs(punkte, schluessel) {
    const antwort = await fetch(ORS, {
      method: "POST",
      headers: { "Authorization": schluessel, "Content-Type": "application/json" },
      body: JSON.stringify({ coordinates: punkte.map((p) => [p.lon, p.lat]) }),
    });
    if (!antwort.ok) throw new Error("openrouteservice antwortet mit " + antwort.status);
    const daten = await antwort.json();
    const f = daten.features && daten.features[0];
    if (!f) throw new Error("Keine Lkw-Route gefunden");
    return {
      quelle: "openrouteservice (Lkw)",
      geometrie: ausduennen(f.geometry.coordinates.map(([lon, lat]) => [lat, lon])),
      abschnitte: f.properties.segments.map((s) => ({ distanz: s.distance, dauer: s.duration })),
    };
  }

  // punkte: [{lat, lon}, ...] – liefert je Teilstrecke einen Abschnitt.
  // Fallen Punkte zusammen (Lkw steht schon beim Absender), wird die Teilstrecke 0.
  async function route(punkte) {
    const schluessel = orsSchluessel();
    if (schluessel) {
      try {
        return await routeOrs(punkte, schluessel);
      } catch (e) {
        console.warn("openrouteservice fehlgeschlagen, nehme OSRM:", e);
      }
    }
    return routeOsrm(punkte);
  }

  SpediPro.welt = { firmenSuchen, route, orsSchluessel, orsSchluesselSetzen };
})();
