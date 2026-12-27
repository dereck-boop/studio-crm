// Runs in every page the Mac app loads. Only does anything on crm.quiet.house.
(function () {
  if (location.hostname !== "crm.quiet.house" || window.__crmDesktop) return;

  function invoke(cmd, args) {
    var t = window.__TAURI__;
    return t && t.core ? t.core.invoke(cmd, args) : Promise.reject(new Error("not in the Mac app"));
  }

  // Links meant for a new tab (client views, Stripe, review.quiet.house) open in the default browser.
  document.addEventListener(
    "click",
    function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a || a.hasAttribute("download")) return;
      if (a.target === "_blank" || e.metaKey) {
        e.preventDefault();
        invoke("open_external", { url: a.href }).catch(function () {});
      }
    },
    true
  );
  window.open = function (url) {
    if (url) invoke("open_external", { url: new URL(String(url), location.href).href }).catch(function () {});
    return null;
  };

  // The built-in web view can't print on its own, so the app prints for it.
  window.print = function () {
    invoke("print_page").catch(function () {});
  };

  // Unread notifications and the running timer, for the Dock badge, alerts and the menu bar.
  var busy = false;
  function poll() {
    if (busy) return;
    busy = true;
    fetch("/api/desktop/status", { credentials: "same-origin", cache: "no-store" })
      .then(function (r) {
        return r.ok ? r.json() : { signedIn: false };
      })
      .catch(function () {
        return null;
      })
      .then(function (j) {
        if (!j) return;
        return invoke("desktop_status", {
          status: {
            signedIn: !!j.signedIn,
            unread: j.unread || 0,
            notifications: (j.notifications || []).map(function (n) {
              return { id: String(n.id), title: String(n.title), href: String(n.href) };
            }),
            timer: j.timer ? { startedMs: Date.parse(j.timer.startedAt), title: String(j.timer.title || "Timer") } : null,
          },
        });
      })
      .catch(function () {})
      .then(function () {
        busy = false;
      });
  }

  function stopTimer() {
    fetch("/api/desktop/timer", { method: "POST", credentials: "same-origin" })
      .catch(function () {})
      .then(function () {
        if (location.pathname.indexOf("/time") === 0) location.reload();
        else poll();
      });
  }

  window.__crmDesktop = { poll: poll, stopTimer: stopTimer };
  poll();
  setInterval(poll, 30000);
  window.addEventListener("focus", poll);
  // Starting a timer or reading a notification happens on a click; check again shortly after.
  document.addEventListener("click", function () {
    setTimeout(poll, 1500);
  });
})();
