// SpediPro – Einstieg

(function () {
  "use strict";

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
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch((err) => {
        console.warn("Service Worker konnte nicht registriert werden:", err);
      });
    });
  }
})();
