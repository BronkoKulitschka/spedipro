// SpediPro – Anwendung „Info“
// Zeigt Name und Version. Dient zugleich als Vorlage für neue Anwendungen:
// Ordner kopieren, id/titel/symbol anpassen, Datei in index.html und sw.js eintragen.

SpediPro.apps.registrieren({
  id: "info",
  titel: "Info",
  symbol: "js/apps/info/symbol.svg",
  fenster: { breite: 340, hoehe: 220 },

  starten(inhalt, fenster) {
    inhalt.innerHTML = `
      <div class="info-app">
        <img src="icons/icon-192.png" alt="" width="64" height="64">
        <div>
          <p><b>SpediPro</b><br>Speditionssimulator</p>
          <p>Version <span class="info-version"></span></p>
        </div>
      </div>
      <div class="knopfreihe">
        <button type="button" class="knopf">OK</button>
      </div>`;
    inhalt.querySelector(".info-version").textContent = self.SPEDIPRO_VERSION || "?";
    inhalt.querySelector(".knopf").addEventListener("click", () => fenster.schliessen());
  },
});
