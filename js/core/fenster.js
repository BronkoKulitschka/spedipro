// SpediPro – Fenstermanager
//
// Öffnet Anwendungen in Win9x-Fenstern: verschieben, minimieren, maximieren,
// schließen, Fokus und Taskleisten-Knöpfe. Jede Anwendung läuft höchstens einmal;
// ein zweites Öffnen holt das vorhandene Fenster nach vorn.
// Auf schmalen Bildschirmen (Handy) öffnen Fenster immer maximiert.

(function () {
  "use strict";

  const SpediPro = (self.SpediPro = self.SpediPro || {});
  const desktop = () => document.getElementById("desktop");
  const leiste = () => document.querySelector(".taskleiste-fenster");

  const offen = new Map(); // app.id -> Fensterdaten
  let zOben = 10;
  let versatz = 0;

  const SCHMAL = 600; // darunter: Handy-Modus

  function istSchmal() {
    return desktop().clientWidth < SCHMAL;
  }

  const SYMBOLE = {
    min: '<svg viewBox="0 0 8 7" width="8" height="7"><rect x="0" y="5" width="6" height="2"/></svg>',
    max: '<svg viewBox="0 0 9 9" width="9" height="9"><path d="M0 0h9v9H0zM1 2v6h7V2z" fill-rule="evenodd"/></svg>',
    wieder: '<svg viewBox="0 0 8 9" width="8" height="9"><rect x="2" y="0" width="6" height="2"/><rect x="7" y="2" width="1" height="4"/><rect x="2" y="2" width="1" height="1"/><rect x="6" y="5" width="2" height="1"/><rect x="0" y="3" width="6" height="2"/><rect x="0" y="5" width="1" height="4"/><rect x="5" y="5" width="1" height="4"/><rect x="0" y="8" width="6" height="1"/></svg>',
    zu: '<svg viewBox="0 0 8 7" width="8" height="7"><path d="M0 0h2l2 2 2-2h2L5 3.5 8 7H6L4 5 2 7H0l3-3.5z"/></svg>',
  };

  function knopf(art, beschriftung) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "titelknopf titelknopf-" + art;
    b.setAttribute("aria-label", beschriftung);
    b.innerHTML = SYMBOLE[art];
    return b;
  }

  // ---------- Öffnen ----------

  function oeffnen(appId) {
    const app = SpediPro.apps.finden(appId);
    if (!app) return;

    if (offen.has(appId)) {
      const f = offen.get(appId);
      if (f.minimiert) wiederherstellen(f);
      fokus(f);
      return;
    }

    const el = document.createElement("section");
    el.className = "fenster erhaben";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", app.titel);

    const titel = document.createElement("div");
    titel.className = "titelleiste";
    titel.innerHTML =
      '<img class="titel-symbol" alt="" width="16" height="16">' +
      '<span class="titel-text"></span>' +
      '<div class="titelknoepfe"></div>';
    titel.querySelector("img").src = app.symbol || "icons/start.svg";
    titel.querySelector(".titel-text").textContent = app.titel;

    const kMin = knopf("min", "Minimieren");
    const kMax = knopf("max", "Maximieren");
    const kZu = knopf("zu", "Schließen");
    titel.querySelector(".titelknoepfe").append(kMin, kMax, kZu);

    const inhalt = document.createElement("div");
    inhalt.className = "fenster-inhalt scrollbar";

    el.append(titel, inhalt);
    desktop().appendChild(el);

    // Taskleisten-Knopf
    const tk = document.createElement("button");
    tk.type = "button";
    tk.className = "taskknopf";
    tk.innerHTML = '<img alt="" width="16" height="16"><span></span>';
    tk.querySelector("img").src = app.symbol || "icons/start.svg";
    tk.querySelector("span").textContent = app.titel;
    leiste().appendChild(tk);

    const f = { app, el, titel, inhalt, tk, kMax, minimiert: false, maximiert: false, alt: null };
    offen.set(app.id, f);

    // Größe und Position
    const groesse = app.fenster || {};
    const d = desktop();
    const breite = Math.min(groesse.breite || 400, d.clientWidth - 20);
    const hoehe = Math.min(groesse.hoehe || 280, d.clientHeight - 20);
    const x = Math.max(0, Math.min(40 + versatz, d.clientWidth - breite));
    const y = Math.max(0, Math.min(30 + versatz, d.clientHeight - hoehe));
    versatz = (versatz + 24) % 144;
    Object.assign(el.style, { left: x + "px", top: y + "px", width: breite + "px", height: hoehe + "px" });

    if (istSchmal()) maximieren(f);

    // Bedienung
    el.addEventListener("pointerdown", () => fokus(f));
    kMin.addEventListener("click", (e) => { e.stopPropagation(); minimieren(f); });
    kMax.addEventListener("click", (e) => { e.stopPropagation(); f.maximiert ? normal(f) : maximieren(f); });
    kZu.addEventListener("click", (e) => { e.stopPropagation(); schliessen(f); });
    titel.addEventListener("dblclick", (e) => {
      if (e.target.closest(".titelknopf")) return;
      f.maximiert ? normal(f) : maximieren(f);
    });
    tk.addEventListener("click", () => {
      if (f.minimiert) { wiederherstellen(f); fokus(f); }
      else if (el.classList.contains("aktiv")) minimieren(f);
      else fokus(f);
    });
    ziehbar(f);

    fokus(f);

    try {
      app.starten(inhalt, {
        schliessen: () => schliessen(f),
        titelSetzen: (t) => {
          titel.querySelector(".titel-text").textContent = t;
          tk.querySelector("span").textContent = t;
        },
      });
    } catch (err) {
      console.error("Fehler beim Start von", app.id, err);
      inhalt.textContent = "Diese Anwendung konnte nicht gestartet werden.";
    }
  }

  // ---------- Zustände ----------

  function fokus(f) {
    for (const g of offen.values()) {
      g.el.classList.remove("aktiv");
      g.tk.classList.remove("aktiv");
    }
    if (f.minimiert) return;
    f.el.style.zIndex = ++zOben;
    f.el.classList.add("aktiv");
    f.tk.classList.add("aktiv");
  }

  function obersteFokussieren() {
    let beste = null;
    for (const g of offen.values()) {
      if (!g.minimiert && (!beste || +g.el.style.zIndex > +beste.el.style.zIndex)) beste = g;
    }
    if (beste) fokus(beste);
    else for (const g of offen.values()) { g.el.classList.remove("aktiv"); g.tk.classList.remove("aktiv"); }
  }

  function minimieren(f) {
    f.minimiert = true;
    f.el.hidden = true;
    obersteFokussieren();
  }

  function wiederherstellen(f) {
    f.minimiert = false;
    f.el.hidden = false;
  }

  function maximieren(f) {
    f.maximiert = true;
    f.el.classList.add("maximiert");
    f.kMax.innerHTML = SYMBOLE.wieder;
    f.kMax.setAttribute("aria-label", "Wiederherstellen");
  }

  function normal(f) {
    if (istSchmal()) return; // auf dem Handy bleiben Fenster groß
    f.maximiert = false;
    f.el.classList.remove("maximiert");
    f.kMax.innerHTML = SYMBOLE.max;
    f.kMax.setAttribute("aria-label", "Maximieren");
    imDesktopHalten(f);
  }

  function schliessen(f) {
    try {
      if (typeof f.app.beenden === "function") f.app.beenden();
    } catch (err) {
      console.error("Fehler beim Beenden von", f.app.id, err);
    }
    f.el.remove();
    f.tk.remove();
    offen.delete(f.app.id);
    obersteFokussieren();
  }

  function imDesktopHalten(f) {
    const d = desktop();
    const x = Math.max(0, Math.min(f.el.offsetLeft, d.clientWidth - 60));
    const y = Math.max(0, Math.min(f.el.offsetTop, d.clientHeight - 24));
    f.el.style.left = x + "px";
    f.el.style.top = y + "px";
  }

  // ---------- Verschieben an der Titelleiste ----------

  function ziehbar(f) {
    let start = null;
    f.titel.addEventListener("pointerdown", (e) => {
      if (f.maximiert || e.button !== 0 || e.target.closest(".titelknopf")) return;
      start = { x: e.clientX, y: e.clientY, links: f.el.offsetLeft, oben: f.el.offsetTop };
      f.titel.setPointerCapture(e.pointerId);
    });
    f.titel.addEventListener("pointermove", (e) => {
      if (!start) return;
      const d = desktop();
      const x = Math.max(60 - f.el.offsetWidth, Math.min(start.links + e.clientX - start.x, d.clientWidth - 60));
      const y = Math.max(0, Math.min(start.oben + e.clientY - start.y, d.clientHeight - 24));
      f.el.style.left = x + "px";
      f.el.style.top = y + "px";
    });
    const ende = () => { start = null; };
    f.titel.addEventListener("pointerup", ende);
    f.titel.addEventListener("pointercancel", ende);
  }

  // Beim Drehen des Handys oder Ändern der Fenstergröße anpassen
  window.addEventListener("resize", () => {
    for (const f of offen.values()) {
      if (istSchmal()) maximieren(f);
      else if (!f.maximiert) imDesktopHalten(f);
    }
  });

  SpediPro.fenster = { oeffnen };
})();
