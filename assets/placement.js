/* Placement challenge: drag chiplets on a toy 2.5D package and try to beat a placer.
   Scoring uses ThermalCore (assets/thermal-core.js), the same model the build-time placer optimized,
   whose best layouts arrive as JSON in <script id="placement-front">. */
(function () {
  "use strict";
  var C = window.ThermalCore;
  var canvas = document.getElementById("thermal-canvas");
  if (!C || !canvas || !canvas.getContext) return;

  var frontData = null;
  try { frontData = JSON.parse(document.getElementById("placement-front").textContent); } catch (e) { frontData = null; }

  var W = C.W, H = C.H, NX = C.NX, NY = C.NY, BOARD = C.BOARD;
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var EMAIL = canvas.getAttribute("data-email") || "";

  var dies = C.copyLayout(C.START);
  var selected = 0, hovered = -1, drag = null, anim = null;
  var solver = C.createSolver();

  var elTemp = document.getElementById("score-temp");
  var elWire = document.getElementById("score-wire");
  var elVerdict = document.getElementById("verdict");
  var elChart = document.getElementById("tradeoff");
  var resetBtn = document.getElementById("thermal-reset");
  var bestBtn = document.getElementById("show-best");

  /* ---------------- colormap: inferno ---------------- */
  var STOPS = ["#000004", "#1b0c41", "#4a0c6b", "#781c6d", "#a52c60", "#cf4446", "#ed6925", "#fb9b06", "#f7d13d", "#fcffa4"];
  var LUT = new Uint8ClampedArray(256 * 3);
  (function () {
    var rgb = STOPS.map(function (h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; });
    for (var i = 0; i < 256; i++) {
      var t = i / 255 * (rgb.length - 1), k = Math.min(Math.floor(t), rgb.length - 2), f = t - k;
      for (var c = 0; c < 3; c++) LUT[i * 3 + c] = rgb[k][c] + (rgb[k + 1][c] - rgb[k][c]) * f;
    }
  })();

  /* ---------------- drawing the package ---------------- */
  var ctx = canvas.getContext("2d");
  var off = document.createElement("canvas");
  off.width = NX; off.height = NY;
  var offCtx = off.getContext("2d");
  var img = offCtx.createImageData(NX, NY);
  var scale = 1, cssW = W, power = 1, last = { T: C.T_START, WL: C.wireLength(dies) };

  function resize() {
    var rect = canvas.getBoundingClientRect();
    cssW = rect.width || W;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssW * dpr * H / W);
    scale = canvas.width / W;
    draw();
  }

  function draw() {
    var peak = solver.solve(dies, power);
    var field = peak.field, px = img.data;
    for (var n = 0; n < field.length; n++) {
      var t = (C.toC(field[n]) - C.T_AMB) / (C.T_MAX - C.T_AMB);
      var k = Math.max(0, Math.min(255, Math.round(t * 255))) * 3;
      px[n * 4] = LUT[k]; px[n * 4 + 1] = LUT[k + 1]; px[n * 4 + 2] = LUT[k + 2]; px[n * 4 + 3] = 255;
    }
    offCtx.putImageData(img, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(off, 0, 0, W, H);

    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.rect(BOARD.x1, BOARD.y1, BOARD.x2 - BOARD.x1, BOARD.y2 - BOARD.y1);
    ctx.fillStyle = "rgba(0,0,4,0.55)";
    ctx.fill("evenodd");
    var px1 = W / cssW;
    ctx.lineWidth = px1;
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.strokeRect(BOARD.x1, BOARD.y1, BOARD.x2 - BOARD.x1, BOARD.y2 - BOARD.y1);

    // interface wiring, die edge to die edge
    ctx.save();
    ctx.setLineDash([4 * px1, 3 * px1]);
    ctx.lineWidth = 2 * px1;
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    C.routes(dies).forEach(function (r) {
      ctx.beginPath();
      ctx.moveTo(r[0][0], r[0][1]); ctx.lineTo(r[1][0], r[1][1]);
      ctx.stroke();
    });
    ctx.restore();

    var fontPx = 11 * W / cssW;
    ctx.font = "600 " + fontPx.toFixed(2) + "px Archivo, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    for (var d = 0; d < dies.length; d++) {
      var die = dies[d];
      var focused = d === selected && document.activeElement === canvas;
      var active = d === hovered || focused || (drag && drag.index === d);
      ctx.lineWidth = (active ? 2 : 1) * px1;
      ctx.strokeStyle = "rgba(255,255,255," + (active ? 0.95 : 0.7) + ")";
      ctx.strokeRect(die.x, die.y, die.w, die.h);
      ctx.fillStyle = "rgba(0,0,4,0.55)";
      ctx.fillText(die.label, die.x + 5.6 * px1, die.y + 4.6 * px1);
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fillText(die.label, die.x + 5 * px1, die.y + 4 * px1);
    }

    var mx = (peak.i + 0.5) * C.CELL_X, my = (peak.j + 0.5) * C.CELL_Y, r = 7 * px1;
    ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.lineWidth = 3.5 * px1; ctx.strokeStyle = "rgba(0,0,4,0.85)"; ctx.stroke();
    ctx.lineWidth = 1.75 * px1; ctx.strokeStyle = "#fff"; ctx.stroke();

    if (power === 1) {
      last = { T: C.toC(peak.raw), WL: C.wireLength(dies) };
      if (elTemp) elTemp.textContent = last.T.toFixed(1) + " °C";
      if (elWire) elWire.textContent = last.WL.toFixed(1) + " mm";
      moveYou(last);
    }
  }

  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; draw(); });
  }

  /* ---------------- the trade-off chart ---------------- */
  var SVGNS = "http://www.w3.org/2000/svg";
  var CW = 340, CH = 250, M = { l: 46, r: 12, t: 14, b: 40 };
  var X0 = 0, X1 = 70, Y0 = 86, Y1 = 92;
  function sx(v) { return M.l + (Math.max(X0, Math.min(X1, v)) - X0) / (X1 - X0) * (CW - M.l - M.r); }
  function sy(v) { return M.t + (1 - (Math.max(Y0, Math.min(Y1, v)) - Y0) / (Y1 - Y0)) * (CH - M.t - M.b); }
  function el(name, attrs, parent, text) {
    var e = document.createElementNS(SVGNS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  var youDot = null, youLabel = null;

  function buildChart() {
    if (!elChart) return;
    elChart.setAttribute("viewBox", "0 0 " + CW + " " + CH);
    var g = el("g", {}, elChart);
    // grid and ticks
    for (var x = 0; x <= 70; x += 10) {
      el("line", { x1: sx(x), x2: sx(x), y1: M.t, y2: CH - M.b, "class": "grid" }, g);
      el("text", { x: sx(x), y: CH - M.b + 16, "class": "tick", "text-anchor": "middle" }, g, x);
    }
    for (var y = 86; y <= 92; y += 1) {
      el("line", { x1: M.l, x2: CW - M.r, y1: sy(y), y2: sy(y), "class": "grid" }, g);
      el("text", { x: M.l - 8, y: sy(y) + 4, "class": "tick", "text-anchor": "end" }, g, y);
    }
    el("text", { x: (M.l + CW - M.r) / 2, y: CH - 6, "class": "axis-title", "text-anchor": "middle" }, g, "Wire length (mm)");
    el("text", { x: 12, y: (M.t + CH - M.b) / 2, "class": "axis-title", "text-anchor": "middle",
      transform: "rotate(-90 12 " + (M.t + CH - M.b) / 2 + ")" }, g, "Peak temperature (°C)");
    el("text", { x: M.l + 8, y: CH - M.b - 8, "class": "better" }, g, "↙ Better");

    if (frontData && frontData.front.length) {
      var pts = frontData.front.map(function (p) { return sx(p.WL).toFixed(1) + "," + sy(p.T).toFixed(1); });
      el("polyline", { points: pts.join(" "), "class": "front-line" }, g);
      frontData.front.forEach(function (p, i) {
        var c = el("circle", { cx: sx(p.WL), cy: sy(p.T), r: i === frontData.answer ? 4.5 : 2.8,
          "class": "front-dot" + (i === frontData.answer ? " knee" : "") }, g);
        el("title", {}, c, "Placer layout: " + p.WL.toFixed(1) + " mm, " + p.T.toFixed(1) + " °C. Click to load it.");
        c.addEventListener("click", function () { animateTo(p.layout); });
      });
      var lastP = frontData.front[frontData.front.length - 1];
      el("text", { x: Math.min(sx(lastP.WL), CW - M.r) - 2, y: sy(lastP.T) - 12, "class": "front-label", "text-anchor": "end" }, g, "My placer’s best layouts");
      var s = frontData.start;
      el("circle", { cx: sx(s.WL), cy: sy(s.T), r: 3.5, "class": "start-dot" }, g);
      el("text", { x: sx(s.WL) + 7, y: sy(s.T) - 7, "class": "start-label" }, g, "Start");
    }
    youDot = el("circle", { cx: sx(last.WL), cy: sy(last.T), r: 6.5, "class": "you-dot" }, g);
    youLabel = el("text", { x: sx(last.WL) + 10, y: sy(last.T) + 4, "class": "you-label" }, g, "You");
  }
  function moveYou(p) {
    if (!youDot) return;
    youDot.setAttribute("cx", sx(p.WL)); youDot.setAttribute("cy", sy(p.T));
    youLabel.setAttribute("x", sx(p.WL) + 10); youLabel.setAttribute("y", sy(p.T) + 4);
  }

  /* ---------------- verdict ---------------- */
  function verdict() {
    if (!elVerdict || !frontData) return;
    var you = last, front = frontData.front;
    var tolT = 0.05, tolW = 0.3, beatenBy = 0, beats = false;
    front.forEach(function (p) {
      if (p.WL <= you.WL + tolW && p.T < you.T - tolT) beatenBy = Math.max(beatenBy, you.T - p.T);
      if (p.WL >= you.WL - tolW && p.T > you.T + tolT) beats = true;
    });
    var dragged = Math.abs(you.T - frontData.start.T) > 0.01 || Math.abs(you.WL - frontData.start.WL) > 0.05;
    elVerdict.classList.remove("win");
    if (beatenBy > 0) {
      elVerdict.textContent = (dragged && beatenBy < 0.3 ? "Close. " : "") + "My placer has a layout that runs " + beatenBy.toFixed(1) +
        " °C cooler with no more wire. Keep trying, or load its answer.";
    } else if (beats) {
      elVerdict.classList.add("win");
      elVerdict.textContent = "";
      elVerdict.appendChild(document.createTextNode("You beat my placer: your layout is cooler than its best at this wire length. "));
      if (EMAIL) {
        var a = document.createElement("a");
        var body = "I beat your placer at " + you.WL.toFixed(1) + " mm and " + you.T.toFixed(1) + " °C. Layout (x, y in 0.1 mm): " +
          dies.map(function (d) { return d.label + " " + Math.round(d.x) + "," + Math.round(d.y); }).join("; ");
        a.href = "mailto:" + EMAIL + "?subject=" + encodeURIComponent("I beat your placer") + "&body=" + encodeURIComponent(body);
        a.textContent = "Send me your layout";
        elVerdict.appendChild(a);
        elVerdict.appendChild(document.createTextNode("."));
      }
    } else {
      elVerdict.textContent = "You matched my placer. That layout sits right on its curve.";
    }
  }

  /* ---------------- moving dies ---------------- */
  function moveTo(index, nx, ny) {
    var d = dies[index];
    var c = C.clampToBoard(d, nx, ny);
    nx = c[0]; ny = c[1];
    if (!C.overlaps(dies, index, nx, ny)) { d.x = nx; d.y = ny; }
    else if (!C.overlaps(dies, index, nx, d.y)) { d.x = nx; }
    else if (!C.overlaps(dies, index, d.x, ny)) { d.y = ny; }
    schedule();
  }

  function animateTo(layout) {
    if (anim) cancelAnimationFrame(anim);
    var from = dies.map(function (d) { return [d.x, d.y]; });
    if (reduceMotion) {
      dies.forEach(function (d, i) { d.x = layout[i][0]; d.y = layout[i][1]; });
      draw(); verdict();
      return;
    }
    var t0 = null, DUR = 900;
    function step(now) {
      if (t0 === null) t0 = now;
      var u = Math.min(1, (now - t0) / DUR);
      var e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      dies.forEach(function (d, i) {
        d.x = from[i][0] + (layout[i][0] - from[i][0]) * e;
        d.y = from[i][1] + (layout[i][1] - from[i][1]) * e;
      });
      draw();
      if (u < 1) anim = requestAnimationFrame(step);
      else { anim = null; verdict(); }
    }
    anim = requestAnimationFrame(step);
  }

  function toLogical(e) {
    var rect = canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) * W / rect.width, y: (e.clientY - rect.top) * H / rect.height };
  }
  function hit(p) {
    for (var k = dies.length - 1; k >= 0; k--) {
      var d = dies[k];
      if (p.x >= d.x && p.x <= d.x + d.w && p.y >= d.y && p.y <= d.y + d.h) return k;
    }
    return -1;
  }

  canvas.addEventListener("pointerdown", function (e) {
    var p = toLogical(e), k = hit(p);
    if (k < 0) return;
    if (anim) { cancelAnimationFrame(anim); anim = null; }
    selected = k;
    drag = { index: k, dx: p.x - dies[k].x, dy: p.y - dies[k].y };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("dragging");
    e.preventDefault();
    schedule();
  });
  canvas.addEventListener("pointermove", function (e) {
    var p = toLogical(e);
    if (drag) { moveTo(drag.index, p.x - drag.dx, p.y - drag.dy); return; }
    var k = hit(p);
    if (k !== hovered) { hovered = k; canvas.style.cursor = k >= 0 ? "grab" : "default"; schedule(); }
  });
  function endDrag(e) {
    if (!drag) return;
    drag = null;
    canvas.classList.remove("dragging");
    if (e && canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    schedule();
    setTimeout(verdict, 40);
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("pointerleave", function () { if (!drag && hovered !== -1) { hovered = -1; schedule(); } });

  canvas.addEventListener("keydown", function (e) {
    var step = e.shiftKey ? 20 : 5, d = dies[selected];
    if (e.key === "ArrowLeft") moveTo(selected, d.x - step, d.y);
    else if (e.key === "ArrowRight") moveTo(selected, d.x + step, d.y);
    else if (e.key === "ArrowUp") moveTo(selected, d.x, d.y - step);
    else if (e.key === "ArrowDown") moveTo(selected, d.x, d.y + step);
    else if (e.key === "n" || e.key === "N") { selected = (selected + 1) % dies.length; schedule(); }
    else return;
    e.preventDefault();
  });
  canvas.addEventListener("keyup", function (e) { if (e.key.indexOf("Arrow") === 0) setTimeout(verdict, 40); });
  canvas.addEventListener("focus", schedule);
  canvas.addEventListener("blur", schedule);

  if (resetBtn) resetBtn.addEventListener("click", function () { animateTo(C.START.map(function (d) { return [d.x, d.y]; })); });
  if (bestBtn && frontData) bestBtn.addEventListener("click", function () { animateTo(frontData.front[frontData.answer].layout); });
  else if (bestBtn) bestBtn.hidden = true;

  buildChart();
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener("resize", resize);
  resize();
  verdict();

  /* one load moment: the package powers up */
  if (!reduceMotion) {
    var t0 = null, DUR = 1400;
    power = 0;
    var tick = function (now) {
      if (t0 === null) t0 = now;
      var u = Math.min(1, (now - t0) / DUR);
      power = u >= 1 ? 1 : 1 - Math.pow(1 - u, 3);
      draw();
      if (u < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
})();
