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
  const OVERPASS_ZEITLIMIT = 20000; // ms insgesamt
  const OSRM = "https://router.project-osrm.org/route/v1/driving/";
  const OSRM_NAECHSTE = "https://router.project-osrm.org/nearest/v1/driving/";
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

  // Fragt alle Overpass-Server gleichzeitig; die erste gültige Antwort gewinnt.
  async function overpassFragen(abfrage) {
    const abbruch = new AbortController();
    const uhr = setTimeout(() => abbruch.abort(), OVERPASS_ZEITLIMIT);
    const versuche = OVERPASS.map(async (url) => {
      try {
        const antwort = await fetch(url, {
          method: "POST",
          body: "data=" + encodeURIComponent(abfrage),
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          signal: abbruch.signal,
        });
        if (!antwort.ok) throw new Error("Server antwortet mit " + antwort.status);
        const daten = JSON.parse(await antwort.text());
        if (!Array.isArray(daten.elements)) throw new Error("ungültige Antwort");
        if (daten.remark && /error|timed out/i.test(daten.remark) && !daten.elements.length) throw new Error(daten.remark);
        return daten;
      } catch (e) {
        const fehler = e.name === "AbortError" ? new Error("Zeitüberschreitung") : e;
        console.warn("Overpass-Server", url, "fehlgeschlagen:", fehler.message);
        throw fehler;
      }
    });
    try {
      const daten = await Promise.any(versuche);
      abbruch.abort(); // langsamere Server nicht weiter belasten
      return daten;
    } catch (e) {
      throw new Error("Kartendaten-Server nicht erreichbar");
    } finally {
      clearTimeout(uhr);
    }
  }

  async function firmenLaden(lat, lon, radius) {
    const dLat = radius / 111320;
    const dLon = radius / (111320 * Math.max(0.2, Math.cos(lat * Math.PI / 180)));
    const bbox = [lat - dLat, lon - dLon, lat + dLat, lon + dLon].map((z) => z.toFixed(4)).join(",");
    const abfrage = `[out:json][timeout:18][bbox:${bbox}];
(
  nw["building"~"^(warehouse|industrial|factory)$"]["name"];
  way["landuse"="industrial"]["name"];
  nw["shop"~"^(supermarket|wholesale|doityourself|hardware)$"]["name"];
);
out center tags 300;`;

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

  // Echte Firmen aus OpenStreetMap; sind die Server gestört oder gibt es kaum
  // Firmen, werden Auftraggeber an echten Straßenpunkten erfunden.
  async function firmenSuchen(lat, lon) {
    let firmen = [];
    try {
      firmen = await firmenLaden(lat, lon, 30000);
    } catch (e) {
      console.warn("Firmensuche über OpenStreetMap fehlgeschlagen:", e.message);
    }
    firmen.sort(() => Math.random() - 0.5);
    firmen = firmen.slice(0, 80);

    let erfunden = 0;
    if (firmen.length < 12) {
      const neu = await firmenErfinden(lat, lon, 16 - firmen.length);
      erfunden = neu.length;
      firmen = firmen.concat(neu);
    }
    return { firmen, erfunden };
  }

  // Zufällige Punkte um den Firmensitz, über OSRM auf die nächste Straße gesetzt
  async function firmenErfinden(lat, lon, anzahl) {
    const firmen = [];
    const arten = ["lager", "industrie", "handel"];
    const versuche = [];
    for (let i = 0; i < anzahl + 6; i++) {
      const winkel = Math.random() * 2 * Math.PI;
      const abstand = 3000 + Math.random() * 27000;
      const pLat = lat + (abstand * Math.cos(winkel)) / 111320;
      const pLon = lon + (abstand * Math.sin(winkel)) / (111320 * Math.max(0.2, Math.cos(lat * Math.PI / 180)));
      versuche.push([pLat, pLon]);
    }
    // in kleinen Gruppen, um den freien Server zu schonen
    for (let i = 0; i < versuche.length && firmen.length < anzahl; i += 4) {
      const gruppe = versuche.slice(i, i + 4).map(async ([pLat, pLon]) => {
        try {
          const a = await fetch(`${OSRM_NAECHSTE}${pLon.toFixed(5)},${pLat.toFixed(5)}?number=1`);
          const d = await a.json();
          const w = d.waypoints && d.waypoints[0];
          if (!w || w.distance > 3000) return null; // mitten im Wasser o. Ä.
          return { lat: w.location[1], lon: w.location[0], strasse: w.name || "" };
        } catch (e) { return null; }
      });
      for (const p of await Promise.all(gruppe)) {
        if (!p || firmen.length >= anzahl) continue;
        const kennung = "erfunden/" + p.lat.toFixed(5) + "," + p.lon.toFixed(5);
        const art = arten[firmen.length % 3];
        firmen.push({ id: kennung, name: fantasiename(kennung, art), art, ort: p.strasse, lat: p.lat, lon: p.lon });
      }
    }
    if (!firmen.length) throw new Error("Keine Kartendaten erreichbar – Internetverbindung prüfen");
    return firmen;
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
