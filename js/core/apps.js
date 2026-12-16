// SpediPro – Anwendungs-Register
//
// Jede Anwendung liegt in einem eigenen Ordner unter js/apps/<name>/ und meldet
// sich dort mit SpediPro.apps.registrieren({...}) an. Danach erscheint sie
// automatisch als Desktop-Symbol und im Startmenü.
//
// Aufbau einer Anwendung:
//   {
//     id:      "fuhrpark",            // eindeutig, klein, ohne Leerzeichen
//     titel:   "Fuhrpark",            // Fenstertitel und Symbolbeschriftung
//     symbol:  "js/apps/fuhrpark/symbol.svg",
//     fenster: { breite: 420, hoehe: 300 },   // Startgröße am PC (optional)
//     starten(inhalt, fenster) { ... },       // Fensterinhalt aufbauen
//     beenden() { ... }                       // aufräumen (optional)
//   }

(function () {
  "use strict";

  const SpediPro = (self.SpediPro = self.SpediPro || {});
  const liste = [];

  SpediPro.apps = {
    registrieren(app) {
      if (!app || !app.id || !app.titel || typeof app.starten !== "function") {
        console.error("Ungültige Anwendung:", app);
        return;
      }
      if (liste.some((a) => a.id === app.id)) {
        console.error("Anwendung doppelt angemeldet:", app.id);
        return;
      }
      liste.push(app);
    },

    alle() {
      return liste.slice();
    },

    finden(id) {
      return liste.find((a) => a.id === id) || null;
    },
  };
})();
