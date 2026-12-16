// SpediPro – Einstieg

(function () {
  "use strict";

  // ---------- Desktop-Symbole aus den angemeldeten Anwendungen ----------
  SpediPro.desktop.aufbauen();

  // ---------- Versionsanzeige ----------
  document.getElementById("versionsanzeige").textContent =
    "SpediPro  Version " + (self.SPEDIPRO_VERSION || "?");

  // ---------- Uhr in der Taskleiste ----------
  const uhr = document.getElementById("uhr");

  function uhrStellen() {
    const jetzt = new Date();
    uhr.textContent = jetzt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    // auf den nächsten Minutenwechsel warten
    setTimeout(uhrStellen, (60 - jetzt.getSeconds()) * 1000 - jetzt.getMilliseconds() + 50);
  }
  uhrStellen();

  // ---------- Startmenü ----------
  const startknopf = document.getElementById("startknopf");
  const startmenu = document.getElementById("startmenu");

  function menueSetzen(offen) {
    startmenu.hidden = !offen;
    startknopf.setAttribute("aria-expanded", String(offen));
  }

  startknopf.addEventListener("click", (e) => {
    e.stopPropagation();
    menueSetzen(startmenu.hidden);
  });

  startmenu.addEventListener("click", (e) => e.stopPropagation());
  document.addEventListener("click", () => menueSetzen(false));
  document.addEventListener("startmenue-schliessen", () => menueSetzen(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") menueSetzen(false);
  });

  // Verhindern, dass die Seite beim Wischen verrutscht oder neu lädt
  document.addEventListener("touchmove", (e) => {
    if (!e.target.closest(".scrollbar")) e.preventDefault();
  }, { passive: false });

  // Kontextmenü des Browsers auf dem Desktop unterdrücken
  document.addEventListener("contextmenu", (e) => e.preventDefault());

  // ---------- Service Worker (Offline & Installation) ----------
  if ("serviceWorker" in navigator) {
    // Hatte die Seite schon einen Service Worker, ist ein Wechsel ein Update:
    // dann einmal neu laden, damit die neue Version sofort sichtbar ist.
    let warSchonAktiv = !!navigator.serviceWorker.controller;
    let neuGeladen = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (warSchonAktiv && !neuGeladen) {
        neuGeladen = true;
        location.reload();
      }
      warSchonAktiv = true;
    });

    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
        .then((reg) => {
          // beim Zurückkehren in die App nach Updates schauen
          document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") reg.update();
          });
        })
        .catch((err) => {
          console.warn("Service Worker konnte nicht registriert werden:", err);
        });
    });
  }
})();
