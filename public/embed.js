// Resizes embedded studio web forms and the booking page to fit their content.
// Usage: <iframe src=".../f/<studio>/<form>?embed=1" data-studio-form></iframe><script src=".../embed.js" async></script>
// Also passes ?ref= (tracked link) and ?r= (referral code) from the page into the form, so a
// request made on the studio's own website is still credited to the post or client that sent it.
(function () {
  var page = new URLSearchParams(window.location.search);
  var keep = {};
  try {
    ["ref", "r"].forEach(function (k) {
      var v = page.get(k) || sessionStorage.getItem("studio_" + k);
      if (v) { keep[k] = v; sessionStorage.setItem("studio_" + k, v); }
    });
  } catch (e) {}
  function pass() {
    var frames = document.querySelectorAll("iframe[data-studio-form]");
    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      if (f.getAttribute("data-studio-passed")) continue;
      try {
        var u = new URL(f.src);
        var changed = false;
        for (var k in keep) if (!u.searchParams.get(k)) { u.searchParams.set(k, keep[k]); changed = true; }
        f.setAttribute("data-studio-passed", "1");
        if (changed) f.src = u.toString();
      } catch (e) {}
    }
  }
  if (Object.keys(keep).length) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", pass); else pass();
  }
  window.addEventListener("message", function (e) {
    var d = e.data;
    if (!d || d.type !== "studio-form-height") return;
    var frames = document.querySelectorAll("iframe[data-studio-form]");
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].contentWindow === e.source) frames[i].style.height = Math.ceil(d.height) + 20 + "px";
    }
  });
})();
