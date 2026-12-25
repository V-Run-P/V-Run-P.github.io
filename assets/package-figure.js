/* Exploded 2.5D package for the Research page.
   An isometric line drawing of the full stack, from the package substrate up to the heatsink. It pulls apart
   into its layers as the pointer comes close (or as it scrolls through the screen on touch devices), and
   turns a little to follow the pointer. Units are millimetres: x and y on the package plane, z up. */
(function () {
  "use strict";
  var host = document.getElementById("package-fig");
  if (!host) return;
  var NS = "http://www.w3.org/2000/svg";
  var svg = host.querySelector("svg");

  // ---------------------------------------------------------------- geometry
  // box(x0, y0, x1, y1, height, class, options): options.slices draws stacked-die lines on the sides,
  // options.z lifts the box inside its layer, options.order draws it before (0) or after (1) the others,
  // options.pockets marks embedded parts on the top face as dashed outlines.
  function box(x0, y0, x1, y1, h, cls, o) {
    o = o || {};
    return { x0: x0, y0: y0, x1: x1, y1: y1, h: h, cls: cls || "", slices: o.slices || 0, z: o.z || 0,
             order: o.order || 0, pockets: o.pockets || null };
  }
  function grid(x0, y0, x1, y1, pitch) {
    var pts = [];
    for (var x = x0 + pitch / 2; x < x1; x += pitch) for (var y = y0 + pitch / 2; y < y1; y += pitch) pts.push([x, y]);
    return pts;
  }
  var DIE_H = 2.4;
  var COMPUTE = [-6.5, -6.5, 6.5, 6.5];
  var IO = [-5, 8.5, 5, 13];
  var HBM = [[-16.5, -13, -9.5, -2], [-16.5, 2, -9.5, 13], [9.5, -13, 16.5, -2], [9.5, 2, 16.5, 13]];
  var DIES = [COMPUTE, IO].concat(HBM);
  // silicon bridges embedded in the interposer, each under the edges of two neighbouring dies
  var BRIDGES = [[-11, -6, -5, -2.5], [-11, 2.5, -5, 6], [5, -6, 11, -2.5], [5, 2.5, 11, 6], [-2.5, 5, 2.5, 10]];
  var micro = [];
  DIES.forEach(function (d) { micro = micro.concat(grid(d[0] + 0.6, d[1] + 0.6, d[2] - 0.6, d[3] - 0.6, 2.2)); });
  var fins = [];
  for (var i = 0; i < 11; i++) {
    var xc = -23 + 46 / 11 * (i + 0.5);
    fins.push(box(xc - 0.5, -21, xc + 0.5, 21, 8, "pk-fin", { z: 1.8, order: 1 }));
  }

  // Bottom to top. t: thickness of the layer; gap: how far it lifts off the layer below when fully open;
  // sink: how deep it sits inside the layer below when closed (the embedded bridges).
  var LAYERS = [
    { label: "Package substrate", t: 1.6, gap: 0, boxes: [box(-25, -23, 25, 23, 1.6, "pk-sub")] },
    { label: "C4 bumps", t: 0.6, gap: 9, dots: grid(-18.5, -15.5, 18.5, 15.5, 3.1), r: 0.55 },
    { label: "RDL interposer", t: 1.0, gap: 3,
      boxes: [box(-19.5, -16.5, 19.5, 16.5, 1.0, "pk-int", { pockets: BRIDGES })] },
    { label: "Embedded bridges", t: 0.6, gap: 5, sink: 0.6,
      boxes: BRIDGES.map(function (d) { return box(d[0], d[1], d[2], d[3], 0.6, "pk-bridge"); }) },
    { label: "Micro-bumps", t: 0.3, gap: 5, dots: micro, r: 0.32 },
    { label: "Chiplets and HBM", t: DIE_H, gap: 3,
      boxes: [box(COMPUTE[0], COMPUTE[1], COMPUTE[2], COMPUTE[3], DIE_H, "pk-hot"), box(IO[0], IO[1], IO[2], IO[3], DIE_H, "pk-die")]
        .concat(HBM.map(function (d) { return box(d[0], d[1], d[2], d[3], DIE_H, "pk-die", { slices: 8 }); })) },
    { label: "TIM1", t: 0.35, gap: 12, boxes: DIES.map(function (d) { return box(d[0], d[1], d[2], d[3], 0.35, "pk-tim"); }) },
    { label: "Lid", t: 1.2, gap: 12, boxes: [box(-23, -21, 23, 21, 1.2, "pk-lid")] },
    { label: "TIM2", t: 0.4, gap: 10, boxes: [box(-19, -17, 19, 17, 0.4, "pk-tim")] },
    { label: "Heatsink", t: 9.8, gap: 9, boxes: [box(-23, -21, 23, 21, 1.8, "pk-sink")].concat(fins) },
  ];

  // ---------------------------------------------------------------- projection
  var C30 = Math.cos(Math.PI / 6);
  var K = 0.42; // how much the package plane is foreshortened (0.5 is true isometric); lower reads flatter
  var S = 5.2;  // px per mm
  var ca = 1, sa = 0;
  function setPhi(p) { ca = Math.cos(p); sa = Math.sin(p); }
  function P(x, y, z) {
    var xr = x * ca - y * sa, yr = x * sa + y * ca;
    return [(xr - yr) * C30 * S, ((xr + yr) * K - z) * S];
  }
  function depth(b) { var cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2; return (cx * ca - cy * sa) + (cx * sa + cy * ca); }
  function f(v) { return v.toFixed(1); }
  function poly(pts) { return "M" + pts.map(function (p) { return f(p[0]) + " " + f(p[1]); }).join("L") + "Z"; }
  function rect(x0, y0, x1, y1, z) { return poly([P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)]); }

  // visible faces of a box for |phi| < 45 degrees: top, +x side, +y side
  function boxPaths(b, z) {
    z += b.z;
    var t = z + b.h;
    var A = P(b.x1, b.y0, z), B = P(b.x1, b.y1, z), C = P(b.x0, b.y1, z);
    var At = P(b.x1, b.y0, t), Bt = P(b.x1, b.y1, t), Ct = P(b.x0, b.y1, t), Dt = P(b.x0, b.y0, t);
    var lines = "";
    for (var i = 1; i < b.slices; i++) {
      var zz = z + b.h * i / b.slices;
      var a = P(b.x1, b.y0, zz), bb = P(b.x1, b.y1, zz), c = P(b.x0, b.y1, zz);
      lines += "M" + f(a[0]) + " " + f(a[1]) + "L" + f(bb[0]) + " " + f(bb[1]) + "L" + f(c[0]) + " " + f(c[1]);
    }
    var pockets = b.pockets ? b.pockets.map(function (d) { return rect(d[0], d[1], d[2], d[3], t); }).join("") : "";
    return { side: poly([A, B, Bt, At]) + poly([B, C, Ct, Bt]), top: poly([Dt, At, Bt, Ct]), lines: lines, pockets: pockets };
  }
  function dotPath(pts, z, r) {
    var rx = r * S * 1.22, ry = r * S * 0.62, d = "";
    for (var i = 0; i < pts.length; i++) {
      var p = P(pts[i][0], pts[i][1], z);
      d += "M" + f(p[0] - rx) + " " + f(p[1]) + "a" + f(rx) + " " + f(ry) + " 0 1 0 " + f(2 * rx) + " 0a" + f(rx) + " " + f(ry) + " 0 1 0 " + f(-2 * rx) + " 0";
    }
    return d;
  }

  // ---------------------------------------------------------------- scene
  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    (parent || svg).appendChild(e);
    return e;
  }
  var scene = el("g", { "class": "pk-scene" });
  var labelsG = el("g", { "class": "pk-labels" });
  LAYERS.forEach(function (L) {
    L.g = el("g", { "class": "pk-layer" }, scene);
    if (L.boxes) L.parts = L.boxes.map(function (b) {
      var g = el("g", { "class": "pk-box " + b.cls }, L.g);
      return { b: b, g: g, side: el("path", { "class": "pk-side" }, g), top: el("path", { "class": "pk-top" }, g),
               lines: b.slices ? el("path", { "class": "pk-slice" }, g) : null,
               pockets: b.pockets ? el("path", { "class": "pk-pocket" }, g) : null };
    });
    if (L.dots) L.dotEl = el("path", { "class": "pk-dot" }, L.g);
    L.lead = el("path", { "class": "pk-lead" }, labelsG);
    L.text = el("text", { "class": "pk-label" }, labelsG);
    L.text.textContent = L.label;
  });

  // where each layer sits for an opening amount e (0 closed, 1 fully open)
  function bases(e) {
    var z = 0, out = [];
    LAYERS.forEach(function (L, i) {
      var base = i === 0 ? 0 : z + L.gap * e - (L.sink || 0);
      out.push(base);
      z = base + L.t;
    });
    return out;
  }

  var LABEL_X, scale = 1;
  function render(e) {
    var zs = bases(e), rows = [];
    LAYERS.forEach(function (L, i) {
      var z = zs[i];
      if (L.parts) {
        L.parts.slice().sort(function (p, q) { return (p.b.order - q.b.order) || (depth(p.b) - depth(q.b)); }).forEach(function (p) {
          L.g.appendChild(p.g);
          var d = boxPaths(p.b, z);
          p.side.setAttribute("d", d.side); p.top.setAttribute("d", d.top);
          if (p.lines) p.lines.setAttribute("d", d.lines);
          if (p.pockets) p.pockets.setAttribute("d", d.pockets);
        });
        // label anchor: the right-most top corner of the largest box in the layer
        var b = L.boxes.reduce(function (m, q) { return (q.x1 - q.x0) * (q.y1 - q.y0) > (m.x1 - m.x0) * (m.y1 - m.y0) ? q : m; });
        var top = z + b.z + b.h;
        var corners = [P(b.x1, b.y0, top), P(b.x1, b.y1, top), P(b.x0, b.y0, top), P(b.x0, b.y1, top)];
        rows.push(corners.reduce(function (m, c) { return c[0] > m[0] ? c : m; }));
      } else {
        L.dotEl.setAttribute("d", dotPath(L.dots, z, L.r));
        rows.push(L.dots.map(function (p) { return P(p[0], p[1], z); }).reduce(function (m, c) { return c[0] > m[0] ? c : m; }));
      }
    });
    // labels: a column on the right, each row at its layer's height, pushed apart so they never touch.
    // Sizes are in screen pixels, converted to viewBox units at the figure's current width.
    var ys = rows.map(function (r) { return r[1]; });
    var gapU = 19 / scale;
    for (var k = ys.length - 2; k >= 0; k--) if (ys[k] < ys[k + 1] + gapU) ys[k] = ys[k + 1] + gapU;
    LAYERS.forEach(function (L, i) {
      var a = rows[i], y = ys[i];
      L.lead.setAttribute("d", "M" + f(a[0] + 6) + " " + f(a[1]) + "L" + f(LABEL_X - 30) + " " + f(y) + "L" + f(LABEL_X - 8) + " " + f(y));
      L.text.setAttribute("x", f(LABEL_X)); L.text.setAttribute("y", f(y + 4.5 / scale));
      L.text.setAttribute("font-size", f(13 / scale));
    });
    labelsG.style.opacity = Math.max(0, Math.min(1, (e - 0.55) / 0.3)).toFixed(3);
  }

  // fixed viewBox from the fully opened package across the turn range
  var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, TURN = 12 * Math.PI / 180;
  [-TURN, 0, TURN].forEach(function (p) {
    setPhi(p);
    var zs = bases(1);
    LAYERS.forEach(function (L, i) {
      var parts = L.boxes || [{ x0: -19, y0: -16, x1: 19, y1: 16, h: 0, z: 0 }];
      parts.forEach(function (b) {
        [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].forEach(function (c) {
          [zs[i] + b.z, zs[i] + b.z + b.h].forEach(function (zz) {
            var q = P(c[0], c[1], zz);
            minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]); minY = Math.min(minY, q[1]); maxY = Math.max(maxY, q[1]);
          });
        });
      });
    });
  });
  LABEL_X = maxX + 46;
  var vbW = LABEL_X + 150 - (minX - 6), vbH = maxY - minY + 20;
  var VB_FULL = f(minX - 6) + " " + f(minY - 10) + " " + f(vbW) + " " + f(vbH);
  var VB_BARE = f(minX - 6) + " " + f(minY - 10) + " " + f(maxX - minX + 12) + " " + f(vbH); // drawing only, no label column
  svg.setAttribute("viewBox", VB_FULL);
  setPhi(0);

  // labels need about 150 viewBox units at 13px; below that the figure shows a one-line legend instead
  function measure() {
    scale = (host.getBoundingClientRect().width || vbW) / vbW;
    var bare = scale < 0.66;
    host.classList.toggle("no-labels", bare);
    svg.setAttribute("viewBox", bare ? VB_BARE : VB_FULL);
  }
  measure();
  window.addEventListener("resize", function () { measure(); render(e); }, { passive: true });

  // ---------------------------------------------------------------- motion
  var REST = 0.1;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var e = REST, eT = REST, ph = 0, phT = 0, raf = 0, last = 0;

  var hint = host.querySelector(".pk-hint");
  if (reduce) { e = 0.9; render(e); host.classList.add("is-static"); return; }
  if (hint) hint.textContent = finePointer ? "Bring your pointer close to open it up." : "Scroll past it to open it up.";
  render(e);

  function tick(now) {
    var dt = last ? Math.min(64, now - last) : 16; last = now;
    var k = 1 - Math.exp(-dt / 140);
    e += (eT - e) * k; ph += (phT - ph) * k;
    setPhi(ph); render(e);
    if (Math.abs(eT - e) > 0.002 || Math.abs(phT - ph) > 0.0005) raf = requestAnimationFrame(tick);
    else { raf = 0; last = 0; }
  }
  function kick() { if (!raf) raf = requestAnimationFrame(tick); }
  function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }

  if (finePointer) {
    window.addEventListener("pointermove", function (ev) {
      var r = svg.getBoundingClientRect();
      var cx = r.left + r.width * 0.4, cy = r.top + r.height / 2;
      var dx = ev.clientX - cx, dy = ev.clientY - cy;
      var reach = Math.max(r.width, r.height) * 0.9;
      eT = REST + (1 - REST) * smooth(1 - Math.sqrt(dx * dx + dy * dy) / reach);
      phT = Math.max(-1, Math.min(1, dx / r.width)) * TURN;
      kick();
    }, { passive: true });
    document.documentElement.addEventListener("pointerleave", function () { eT = REST; phT = 0; kick(); });
  } else {
    var onScroll = function () {
      var r = svg.getBoundingClientRect(), vh = window.innerHeight;
      var centre = (r.top + r.height / 2) / vh; // 0 at the top of the screen, 1 at the bottom
      eT = REST + (1 - REST) * smooth(1 - Math.abs(centre - 0.45) / 0.45);
      kick();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }
})();
