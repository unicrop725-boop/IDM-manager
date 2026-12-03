/* Admin sign-in page. Kept as its own file because the site's Content-Security-Policy does not allow inline scripts. */
(function () {
  var form = document.getElementById("login");
  var aid = document.getElementById("aid");
  var pw = document.getElementById("pw");
  var err = document.getElementById("err");
  var btn = document.getElementById("go");

  // Already signed in? Go straight to the panel.
  fetch("/api/admin/session", { credentials: "same-origin" })
    .then(function (r) { return r.json(); })
    .then(function (s) { if (s && s.admin) location.replace("/admin/"); })
    .catch(function () {});

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    err.textContent = "";
    if (!aid.value.trim()) { err.textContent = "Enter the admin ID."; aid.focus(); return; }
    if (!pw.value) { err.textContent = "Enter the password."; pw.focus(); return; }
    btn.disabled = true;
    btn.textContent = "Signing in…";
    fetch("/api/admin/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: aid.value.trim(), password: pw.value }),
    })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, body: j }; }); })
      .then(function (res) {
        if (res.ok) { location.replace("/admin/"); return; }
        err.textContent = (res.body && res.body.error) || "Could not sign in.";
        btn.disabled = false;
        btn.textContent = "Sign in";
        pw.select();
      })
      .catch(function () {
        err.textContent = "Could not reach the server. Try again.";
        btn.disabled = false;
        btn.textContent = "Sign in";
      });
  });
})();
