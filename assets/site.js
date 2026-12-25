/* parekhvarun.com: small behaviors shared by every page.
   Each part checks for its own elements and does nothing when they are absent. */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------------- Path map: the route draws itself once, when it scrolls into view ---------------- */
  function initPathMap() {
    var fig = $(".pathmap");
    if (!fig) return;
    var segs = $all(".route-seg", fig);
    var pins = $all(".map-pin", fig);
    var labels = $all(".map-label", fig);
    var traveler = $(".traveler", fig);

    labels.forEach(function (l) {
      l.style.left = l.getAttribute("data-x") + "%";
      l.style.top = l.getAttribute("data-y") + "%";
    });
    fig.classList.add("is-ready");

    var lengths = segs.map(function (s) {
      var L = s.getTotalLength();
      s.style.strokeDasharray = L + " " + L;
      s.style.strokeDashoffset = L;
      return L;
    });

    function showStop(i) {
      if (pins[i]) pins[i].classList.add("is-on");
      if (labels[i]) labels[i].classList.add("is-on");
    }
    function finish() {
      segs.forEach(function (s) { s.style.strokeDashoffset = 0; });
      pins.forEach(function (_, i) { showStop(i); });
      fig.classList.add("is-done");
    }

    if (reduceMotion || !("IntersectionObserver" in window)) { finish(); }
    else {
      var started = false;
      var io = new IntersectionObserver(function (entries) {
        if (started || !entries.some(function (e) { return e.isIntersecting; })) return;
        started = true;
        io.disconnect();
        run();
      }, { threshold: 0.35 });
      io.observe(fig);
    }

    function run() {
      var i = 0;
      showStop(0);
      function leg() {
        if (i >= segs.length) {
          traveler.style.opacity = 0;
          fig.classList.add("is-done");
          return;
        }
        var seg = segs[i], L = lengths[i], dur = 450 + L * 1.5, t0 = null;
        traveler.style.opacity = 1;
        function step(now) {
          if (t0 === null) t0 = now;
          var u = Math.min(1, (now - t0) / dur);
          var e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
          seg.style.strokeDashoffset = L * (1 - e);
          var p = seg.getPointAtLength(L * e);
          traveler.setAttribute("cx", p.x);
          traveler.setAttribute("cy", p.y);
          if (u < 1) requestAnimationFrame(step);
          else { i += 1; showStop(i); setTimeout(leg, 140); }
        }
        requestAnimationFrame(step);
      }
      leg();
    }

    // Pointing at a stop card lights up its pin on the map
    $all(".stop[data-stop]").forEach(function (card) {
      var key = card.getAttribute("data-stop");
      var pin = $('.map-pin[data-stop="' + key + '"]', fig);
      var label = $('.map-label[data-stop="' + key + '"]', fig);
      function on() { if (pin) pin.classList.add("is-hot"); if (label) label.classList.add("is-hot"); }
      function off() { if (pin) pin.classList.remove("is-hot"); if (label) label.classList.remove("is-hot"); }
      card.addEventListener("mouseenter", on);
      card.addEventListener("mouseleave", off);
    });
  }

  /* ---------------- Resume pickers: one open at a time, close on outside click or Escape ---------------- */
  function initResumePickers() {
    var pickers = $all(".resume-picker");
    if (!pickers.length) return;
    pickers.forEach(function (p) {
      p.addEventListener("toggle", function () {
        if (p.open) pickers.forEach(function (o) { if (o !== p) o.open = false; });
      });
    });
    document.addEventListener("click", function (e) {
      pickers.forEach(function (p) { if (p.open && !p.contains(e.target)) p.open = false; });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      pickers.forEach(function (p) {
        if (p.open) { p.open = false; var s = $("summary", p); if (s) s.focus(); }
      });
    });
  }

  /* ---------------- Publications: topic filters ---------------- */
  function initPubFilters() {
    var bar = $(".pub-filters");
    if (!bar) return;
    var buttons = $all(".filter", bar);
    var pubs = $all(".pub");
    var groups = $all(".pub-group");
    bar.addEventListener("click", function (e) {
      var btn = e.target.closest(".filter");
      if (!btn) return;
      var topic = btn.getAttribute("data-topic");
      buttons.forEach(function (b) { b.setAttribute("aria-pressed", b === btn ? "true" : "false"); });
      pubs.forEach(function (li) {
        var tags = (li.getAttribute("data-tags") || "").split(" ");
        li.hidden = !(topic === "all" || tags.indexOf(topic) !== -1);
      });
      groups.forEach(function (g) {
        g.hidden = !$all(".pub", g).some(function (li) { return !li.hidden; });
      });
    });
  }

  /* ---------------- Publications: Cite panels with a BibTeX copy button ---------------- */
  function initCite() {
    $all(".cite-toggle").forEach(function (btn) {
      var panel = document.getElementById(btn.getAttribute("aria-controls"));
      if (!panel) return;
      btn.addEventListener("click", function () {
        var open = btn.getAttribute("aria-expanded") === "true";
        btn.setAttribute("aria-expanded", open ? "false" : "true");
        panel.hidden = open;
      });
      var copy = $(".cite-copy", panel), status = $(".cite-status", panel), pre = $("pre", panel);
      if (!copy) return;
      copy.addEventListener("click", function () {
        var text = pre.textContent;
        function selectIt() {
          var r = document.createRange(); r.selectNodeContents(pre);
          var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
          status.textContent = "Selected. Press Ctrl+C or Cmd+C to copy.";
        }
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () {
              status.textContent = "Copied";
              setTimeout(function () { status.textContent = ""; }, 2000);
            }, selectIt);
          } else selectIt();
        } catch (err) { selectIt(); }
      });
    });
  }

  /* ---------------- LinkedIn posts: LinkedIn's own card loads only when a visitor asks for it ---------------- */
  function initPosts() {
    $all(".post-toggle").forEach(function (btn) {
      var box = document.getElementById(btn.getAttribute("aria-controls"));
      if (!box) return;
      btn.hidden = false;
      btn.addEventListener("click", function () {
        var open = btn.getAttribute("aria-expanded") === "true";
        if (!open && !box.firstChild) {
          var card = document.createElement("iframe");
          card.src = "https://www.linkedin.com/embed/feed/update/urn:li:" + btn.getAttribute("data-post") + "?collapsed=1";
          card.title = btn.getAttribute("data-title");
          card.height = btn.getAttribute("data-height");
          card.setAttribute("allowfullscreen", "");
          box.appendChild(card);
        }
        box.hidden = open;
        btn.setAttribute("aria-expanded", open ? "false" : "true");
        btn.textContent = open ? "Show the post here" : "Hide the post";
      });
    });
  }

  /* ---------------- Dark mode: follows the system until the visitor picks one ---------------- */
  function initTheme() {
    var btn = $(".theme-toggle");
    if (!btn) return;
    var root = document.documentElement;
    var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    function current() {
      var t = root.getAttribute("data-theme");
      if (t === "dark" || t === "light") return t;
      return mq && mq.matches ? "dark" : "light";
    }
    function label() {
      var next = current() === "dark" ? "light" : "dark";
      btn.setAttribute("aria-label", "Switch to " + next + " mode");
      btn.setAttribute("title", "Switch to " + next + " mode");
    }
    btn.addEventListener("click", function () {
      var next = current() === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("theme", next); } catch (e) { /* storage may be unavailable */ }
      label();
    });
    if (mq && mq.addEventListener) mq.addEventListener("change", label);
    label();
  }

  /* ---------------- Reflow: run the whole page through a solder reflow profile ----------------
     Illustrative: a lead-free (SAC305-like) profile, and a package whose warpage flips from a frown
     at room temperature to a smile above its stress-free temperature. Bending is exaggerated. */
  function initReflow() {
    var startBtn = document.getElementById("reflow-start");
    if (!startBtn) return;
    var PROFILE = [[0, 25], [70, 150], [160, 195], [190, 217], [215, 250], [240, 217], [300, 120], [345, 40]];
    var T_LIQ = 217, T_SF = 200, K_WARP = 0.35, DURATION = 8000;
    var INFERNO = ["#000004", "#1b0c41", "#4a0c6b", "#781c6d", "#a52c60", "#cf4446", "#ed6925", "#fb9b06", "#f7d13d", "#fcffa4"];
    var running = false, raf = null, hud = null, heat = null, sections = [];
    var SVGNS = "http://www.w3.org/2000/svg";

    function tempAt(t) {
      for (var i = 1; i < PROFILE.length; i++) {
        if (t <= PROFILE[i][0]) {
          var a = PROFILE[i - 1], b = PROFILE[i], f = (t - a[0]) / (b[0] - a[0]);
          return a[1] + (b[1] - a[1]) * f;
        }
      }
      return PROFILE[PROFILE.length - 1][1];
    }
    function phaseAt(t, T) {
      if (t < 70) return "Preheat";
      if (t < 160) return "Soak";
      if (T >= T_LIQ) return "Reflow: the solder is molten";
      if (t < 240) return "Reflow";
      return "Cooling";
    }
    function infernoAt(u) {
      u = Math.max(0, Math.min(1, u)) * (INFERNO.length - 1);
      var k = Math.min(Math.floor(u), INFERNO.length - 2), f = u - k;
      function rgb(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
      var a = rgb(INFERNO[k]), b = rgb(INFERNO[k + 1]);
      return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * f) + "," + Math.round(a[1] + (b[1] - a[1]) * f) + "," + Math.round(a[2] + (b[2] - a[2]) * f) + ")";
    }
    function el(name, attrs, parent) {
      var e = document.createElementNS(SVGNS, name);
      for (var k in attrs) e.setAttribute(k, attrs[k]);
      if (parent) parent.appendChild(e);
      return e;
    }

    // profile chart: 300 x 96
    var PW = 300, PH = 96, PL = 30, PR = 6, PT = 8, PB = 18;
    function px(t) { return PL + t / 345 * (PW - PL - PR); }
    function py(T) { return PT + (1 - (T - 20) / (260 - 20)) * (PH - PT - PB); }

    function buildHud() {
      hud = document.createElement("div");
      hud.className = "reflow-hud";
      hud.setAttribute("role", "dialog");
      hud.setAttribute("aria-label", "Reflow");
      hud.innerHTML =
        '<div class="reflow-top"><div><span class="reflow-temp">25 °C</span><span class="reflow-phase">Preheat</span></div>' +
        '<button type="button" class="link-button reflow-close">Stop</button></div>' +
        '<svg class="reflow-profile" viewBox="0 0 ' + PW + ' ' + PH + '" aria-hidden="true"></svg>' +
        '<svg class="reflow-xs" viewBox="0 0 300 92" aria-hidden="true"></svg>' +
        '<p class="reflow-warp">Warpage <strong>−61 µm</strong> <span>(frown)</span></p>' +
        '<p class="reflow-note">Lead-free solder melts at 217 °C. Mismatched materials make the package bend, and it flips from a frown to a smile above its stress-free temperature. Bending is exaggerated.</p>' +
        '<p class="reflow-done" aria-live="polite"></p>';
      document.body.appendChild(hud);
      var prof = hud.querySelector(".reflow-profile");
      [50, 150, 250].forEach(function (T) {
        el("line", { x1: PL, x2: PW - PR, y1: py(T), y2: py(T), "class": "grid" }, prof);
        var t = el("text", { x: PL - 6, y: py(T) + 3.5, "class": "tick", "text-anchor": "end" }, prof); t.textContent = T;
      });
      el("line", { x1: PL, x2: PW - PR, y1: py(T_LIQ), y2: py(T_LIQ), "class": "liquidus" }, prof);
      var lt = el("text", { x: PW - PR, y: py(T_LIQ) - 3, "class": "tick", "text-anchor": "end" }, prof); lt.textContent = "solder melts";
      var d = "";
      for (var t = 0; t <= 345; t += 3) d += (t ? "L" : "M") + px(t).toFixed(1) + " " + py(tempAt(t)).toFixed(1);
      el("path", { d: d, "class": "profile-line" }, prof);
      el("path", { d: "M" + px(0) + " " + py(25), "class": "profile-done" }, prof);
      var tx = el("text", { x: (PL + PW - PR) / 2, y: PH - 3, "class": "tick", "text-anchor": "middle" }, prof); tx.textContent = "time";
      el("circle", { r: 4, cx: px(0), cy: py(25), "class": "profile-dot" }, prof);
      hud.querySelector(".reflow-close").addEventListener("click", stop);
    }

    function drawCrossSection(w) {
      var xs = hud.querySelector(".reflow-xs");
      while (xs.firstChild) xs.removeChild(xs.firstChild);
      var A = w * 0.24;                 // px of edge lift per micron, exaggerated
      function yAt(x, base) { var u = (x - 150) / 130; return base - A * u * u; }
      function slopeDeg(x) { return Math.atan2(-A * 2 * (x - 150) / (130 * 130), 1) * 180 / Math.PI; }
      function layer(x0, x1, base, thick, cls) {
        var top = [], bot = [];
        for (var i = 0; i <= 24; i++) {
          var x = x0 + (x1 - x0) * i / 24;
          top.push(x.toFixed(1) + " " + yAt(x, base).toFixed(1));
          bot.unshift(x.toFixed(1) + " " + (yAt(x, base) + thick).toFixed(1));
        }
        el("path", { d: "M" + top.join("L") + "L" + bot.join("L") + "Z", "class": cls }, xs);
      }
      layer(20, 280, 56, 14, "xs-sub");
      for (var bx = 30; bx <= 270; bx += 16) el("circle", { cx: bx, cy: yAt(bx, 56) + 17.5, r: 3, "class": "xs-ball" }, xs);
      layer(50, 250, 48, 6, "xs-int");
      [[62, 100, 18, "xs-hbm"], [112, 188, 10, "xs-die"], [200, 238, 18, "xs-hbm"]].forEach(function (d) {
        var cx = (d[0] + d[1]) / 2, y = yAt(cx, 48) - d[2] - 1.5;
        el("rect", { x: d[0], y: y, width: d[1] - d[0], height: d[2], rx: 1, "class": d[3],
          transform: "rotate(" + slopeDeg(cx).toFixed(2) + " " + cx + " " + (y + d[2]).toFixed(1) + ")" }, xs);
      });
    }

    function setFrame(t) {
      var T = tempAt(t), w = K_WARP * (T - T_SF);
      hud.querySelector(".reflow-temp").textContent = Math.round(T) + " °C";
      hud.querySelector(".reflow-phase").textContent = phaseAt(t, T);
      var dot = hud.querySelector(".profile-dot");
      dot.setAttribute("cx", px(t)); dot.setAttribute("cy", py(T));
      var dd = "";
      for (var s = 0; s <= t; s += 3) dd += (s ? "L" : "M") + px(s).toFixed(1) + " " + py(tempAt(s)).toFixed(1);
      hud.querySelector(".profile-done").setAttribute("d", dd || "M" + px(0) + " " + py(25));
      var wr = Math.round(w);
      hud.querySelector(".reflow-warp").innerHTML = "Warpage <strong>" + (wr < 0 ? "−" : wr > 0 ? "+" : "") + Math.abs(wr) +
        " µm</strong> <span>(" + (wr < -2 ? "frown" : wr > 2 ? "smile" : "flat") + ")</span>";
      drawCrossSection(w);

      var u = (T - 25) / (250 - 25);
      if (heat) {
        heat.style.background = infernoAt(0.42 + 0.26 * u);
        heat.style.opacity = (0.26 * Math.pow(Math.max(0, u), 1.3)).toFixed(3);
      }
      if (!reduceMotion) bendPage(Math.max(0, u));
    }

    // The page itself bends: each block tilts by where it sits on screen, like a sheet curving into a smile
    function bendPage(b) {
      var vh = window.innerHeight;
      sections.forEach(function (sec) {
        var r = sec.getBoundingClientRect();
        if (r.bottom < -300 || r.top > vh + 300) { sec.style.transform = ""; return; }
        var c = Math.max(-1.6, Math.min(1.6, (r.top + r.height / 2 - vh / 2) / (vh / 2)));
        var a = 10 * b * c, z = -110 * b * (1 - Math.min(1, c * c));
        sec.style.transform = b < 0.001 ? "" : "perspective(1300px) translateZ(" + z.toFixed(1) + "px) rotateX(" + a.toFixed(2) + "deg)";
      });
    }

    function cleanup() {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
      sections.forEach(function (sec) { sec.style.transform = ""; sec.style.transition = ""; });
      if (heat && heat.parentNode) heat.parentNode.removeChild(heat);
      heat = null;
      document.documentElement.classList.remove("is-reflowing");
      running = false;
      startBtn.disabled = false;
    }
    function stop() {
      cleanup();
      if (hud && hud.parentNode) hud.parentNode.removeChild(hud);
      hud = null;
      startBtn.focus();
    }

    function start() {
      if (running) return;
      running = true;
      startBtn.disabled = true;
      if (hud) { hud.parentNode.removeChild(hud); hud = null; }
      buildHud();
      sections = $all("main > .wrap > *, .site-foot .wrap");
      heat = document.createElement("div");
      heat.className = "reflow-heat";
      document.body.appendChild(heat);
      document.documentElement.classList.add("is-reflowing");
      var t0 = null;
      function frame(now) {
        if (t0 === null) t0 = now;
        var u = Math.min(1, (now - t0) / DURATION);
        setFrame(u * 345);
        if (u < 1) { raf = requestAnimationFrame(frame); return; }
        cleanup();
        hud.querySelector(".reflow-close").textContent = "Close";
        hud.querySelector(".reflow-done").textContent =
          "Done. The package survived reflow and came back to room temperature. Warpage from mismatched materials is what I modeled at SK hynix.";
      }
      if (reduceMotion) {
        setFrame(345);
        cleanup();
        hud.querySelector(".reflow-close").textContent = "Close";
        hud.querySelector(".reflow-done").textContent = "Reflow finished. Turn off reduced motion in your system settings to watch it run.";
      } else raf = requestAnimationFrame(frame);
    }

    startBtn.addEventListener("click", start);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && hud) stop(); });
  }

  function init() {
    initTheme();
    initPathMap();
    initResumePickers();
    initPubFilters();
    initCite();
    initPosts();
    initReflow();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
