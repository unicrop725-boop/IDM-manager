/* Thank-you page: Dodo Payments sends the buyer back with ?payment_id=...&status=succeeded&license_key=...&email=...
   (see "License Keys in Return URL" in Dodo's docs). Everything shown comes from the address and is written with
   textContent, so nothing in the address can inject markup. If the key is not in the address, Dodo has emailed it anyway. */
(function () {
  "use strict";
  var root = document.getElementById("thanks");
  if (!root) return;
  var $ = function (id) { return document.getElementById(id); };
  var views = ["t-paid", "t-email", "t-failed", "t-none"];
  function show(id) { views.forEach(function (v) { $(v).hidden = v !== id; }); }

  var p = new URLSearchParams(location.search);
  var status = (p.get("status") || "").toLowerCase();
  var email = (p.get("email") || "").trim().slice(0, 254);
  // Several keys come back comma separated when more than one was bought.
  var keys = (p.get("license_key") || "").split(",").map(function (k) { return k.trim(); })
    .filter(function (k) { return /^[A-Za-z0-9._:-]{6,200}$/.test(k); }).slice(0, 10);
  var ok = status === "succeeded" || status === "active" || status === "paid";

  if (email && /^[^\s@<>]+@[^\s@<>]+$/.test(email)) {
    var to = " at " + email;
    $("t-to").textContent = to;
    $("t-to2").textContent = to;
  }

  function addKey(key) {
    var li = document.createElement("li");
    var code = document.createElement("code");
    code.textContent = key;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "soft";
    btn.textContent = "Copy key";
    btn.addEventListener("click", function () {
      (navigator.clipboard ? navigator.clipboard.writeText(key) : Promise.reject()).then(
        function () { btn.textContent = "Copied"; },
        function () { btn.textContent = "Select the key to copy"; }
      );
      setTimeout(function () { btn.textContent = "Copy key"; }, 2000);
    });
    li.appendChild(code);
    li.appendChild(btn);
    $("t-keys").appendChild(li);
  }

  if (ok && keys.length) {
    keys.forEach(addKey);
    show("t-paid");
  } else if (ok) {
    show("t-email");
  } else if (status === "failed" || status === "cancelled" || status === "canceled") {
    show("t-failed");
  } else {
    show("t-none");
  }
})();
