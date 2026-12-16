// SpediPro – Desktop-Symbole und Startmenü-Einträge
//
// Legt für jede angemeldete Anwendung ein Symbol auf dem Desktop und einen
// Eintrag im Startmenü an.
// Bedienung wie bei Windows 9x: Maus – Klick markiert, Doppelklick öffnet.
// Auf dem Handy reicht ein Antippen.

(function () {
  "use strict";

  const SpediPro = (self.SpediPro = self.SpediPro || {});

  function aufbauen() {
    const flaeche = document.getElementById("desktop-symbole");
    const menue = document.querySelector(".startmenu-liste");
    const apps = SpediPro.apps.alle();

    flaeche.innerHTML = "";
    menue.innerHTML = "";

    for (const app of apps) {
      // Desktop-Symbol
      const s = document.createElement("button");
      s.type = "button";
      s.className = "desktop-symbol";
      s.dataset.app = app.id;
      s.innerHTML = '<img alt="" width="32" height="32"><span></span>';
      s.querySelector("img").src = app.symbol || "icons/start.svg";
      s.querySelector("span").textContent = app.titel;

      let zeigerArt = "mouse";
      s.addEventListener("pointerdown", (e) => { zeigerArt = e.pointerType; });
      s.addEventListener("click", (e) => {
        e.stopPropagation();
        markieren(s);
        if (zeigerArt !== "mouse") SpediPro.fenster.oeffnen(app.id);
      });
      s.addEventListener("dblclick", () => {
        if (zeigerArt === "mouse") SpediPro.fenster.oeffnen(app.id);
      });
      s.addEventListener("keydown", (e) => {
        if (e.key === "Enter") SpediPro.fenster.oeffnen(app.id);
      });
      flaeche.appendChild(s);

      // Startmenü-Eintrag
      const li = document.createElement("li");
      li.className = "startmenu-eintrag";
      li.innerHTML = '<img alt="" width="24" height="24"><span></span>';
      li.querySelector("img").src = app.symbol || "icons/start.svg";
      li.querySelector("span").textContent = app.titel;
      li.addEventListener("click", () => {
        document.dispatchEvent(new Event("startmenue-schliessen"));
        SpediPro.fenster.oeffnen(app.id);
      });
      menue.appendChild(li);
    }

    if (!apps.length) {
      menue.innerHTML = '<li class="startmenu-eintrag deaktiviert">(noch leer)</li>';
    }

    // Klick auf freie Fläche hebt die Markierung auf
    document.getElementById("desktop").addEventListener("click", (e) => {
      if (e.target.id === "desktop" || e.target.id === "desktop-symbole") markieren(null);
    });
  }

  function markieren(symbol) {
    document.querySelectorAll(".desktop-symbol.markiert").forEach((s) => s.classList.remove("markiert"));
    if (symbol) symbol.classList.add("markiert");
  }

  SpediPro.desktop = { aufbauen };
})();
