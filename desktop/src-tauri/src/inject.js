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
        if (j.signedIn) masters();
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

  // Masters from WaveLab: the app finds finished renders in the jobs' Dropbox folders; this page
  // asks the CRM which mastering order each folder belongs to, has the app upload them to the
  // review site, and tells the CRM the link (which notifies you; nothing is emailed to the client).
  var mastersBusy = false;
  function report(body) {
    return fetch("/api/desktop/mastering", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }
  function oneBatch(b) {
    var files = (b.files || []).map(function (f) {
      return f.name;
    });
    return fetch("/api/desktop/mastering?folder=" + encodeURIComponent(b.folder), { credentials: "same-origin", cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("CRM " + r.status);
        return r.json();
      })
      .then(function (j) {
        var o = j.order;
        if (!o) return invoke("masters_skip", { folder: b.folder, reason: "no mastering order in the CRM uses this folder, so nothing was uploaded." });
        if (o.finals) return invoke("masters_skip", { folder: b.folder, reason: null }).then(function () {
          return report({ orderId: o.id, finals: true, files: files });
        });
        return invoke("masters_upload", { folder: b.folder, artist: o.artist, title: o.title }).then(function (up) {
          return report({ orderId: o.id, reviewUrl: up.shareUrl, newTracks: up.newTracks, newVersions: up.newVersions });
        });
      });
  }
  function masters() {
    if (mastersBusy) return;
    mastersBusy = true;
    var handled = 0;
    invoke("masters_pending")
      .then(function (list) {
        return (list || []).reduce(function (p, b) {
          return p.then(function () {
            handled++;
            return oneBatch(b).catch(function () {});
          });
        }, Promise.resolve());
      })
      .catch(function () {})
      .then(function () {
        mastersBusy = false;
        // The CRM's new notification then shows in the menu bar and as a Mac alert.
        if (handled) setTimeout(poll, 1000);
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
