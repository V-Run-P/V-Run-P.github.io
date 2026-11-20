/* The toy 2.5D package model behind the placement challenge.
   Shared by the page (window.ThermalCore) and the build-time placer (require("./thermal-core.js")),
   so the curve on the page and the layouts you drag are scored by exactly the same model.

   Illustrative only: each die is a rectangular heat source, spread by two Gaussian kernels
   (a short local one and a long package-level one with mirror images at the interposer edges,
   so dies near an edge run hotter). Wire length is the Manhattan gap between the edges of connected dies. Separable, so one layout scores in well under a millisecond. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ThermalCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var W = 480, H = 340;                  // logical units; 1 unit = 0.1 mm
  var MM_PER_UNIT = 0.1;
  var NX = 96, NY = 68;
  var CELL_X = W / NX, CELL_Y = H / NY;
  var T_AMB = 35, T_MAX = 95, T_START = 88;
  var SIGMA_LOCAL = 12, SIGMA_SPREAD = 70, W_LOCAL = 0.5, W_SPREAD = 0.5;
  var GAP = 4;
  var BOARD = { x1: 30, y1: 28, x2: 450, y2: 312 };

  var START = [
    { id: "compute", label: "Compute", q: 0.7, x: 165, y: 100, w: 150, h: 120,
      cores: [{ dx: 14, dy: 14, w: 54, h: 46, q: 1.2 }, { dx: 82, dy: 14, w: 54, h: 46, q: 1.2 }] },
    { id: "hbm-1", label: "HBM", q: 0.5, x: 92, y: 60, w: 60, h: 80, link: "compute" },
    { id: "hbm-2", label: "HBM", q: 0.5, x: 92, y: 180, w: 60, h: 80, link: "compute" },
    { id: "hbm-3", label: "HBM", q: 0.5, x: 328, y: 60, w: 60, h: 80, link: "compute" },
    { id: "hbm-4", label: "HBM", q: 0.5, x: 328, y: 180, w: 60, h: 80, link: "compute" },
    { id: "io", label: "I/O", q: 0.45, x: 185, y: 254, w: 110, h: 34, link: "compute" }
  ];

  function copyLayout(layout) {
    return layout.map(function (d) {
      var c = {};
      for (var k in d) if (Object.prototype.hasOwnProperty.call(d, k)) c[k] = d[k];
      return c;
    });
  }

  function erf(x) {
    var s = x < 0 ? -1 : 1; x = Math.abs(x);
    var t = 1 / (1 + 0.3275911 * x);
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }
  function box(v, a, b, sigma) {
    var k = 1 / (Math.SQRT2 * sigma);
    return 0.5 * (erf((v - a) * k) - erf((v - b) * k));
  }
  function boxMirrored(v, a, b, sigma, lo, hi) {
    return box(v, a, b, sigma) + box(v, 2 * lo - b, 2 * lo - a, sigma) + box(v, 2 * hi - b, 2 * hi - a, sigma);
  }

  function createSolver() {
    var field = new Float32Array(NX * NY);
    var fx1 = new Float32Array(NX), fx2 = new Float32Array(NX), fy1 = new Float32Array(NY), fy2 = new Float32Array(NY);

    function solve(dies, power) {
      if (power === undefined) power = 1;
      field.fill(0);
      var src = [];
      for (var s = 0; s < dies.length; s++) {
        var dd = dies[s];
        src.push({ x: dd.x, y: dd.y, w: dd.w, h: dd.h, q: dd.q });
        if (dd.cores) for (var c = 0; c < dd.cores.length; c++) {
          var co = dd.cores[c];
          src.push({ x: dd.x + co.dx, y: dd.y + co.dy, w: co.w, h: co.h, q: co.q });
        }
      }
      for (var d = 0; d < src.length; d++) {
        var die = src[d], x1 = die.x, x2 = die.x + die.w, y1 = die.y, y2 = die.y + die.h, i, j;
        for (i = 0; i < NX; i++) {
          var cx = (i + 0.5) * CELL_X;
          fx1[i] = box(cx, x1, x2, SIGMA_LOCAL);
          fx2[i] = boxMirrored(cx, x1, x2, SIGMA_SPREAD, BOARD.x1, BOARD.x2);
        }
        for (j = 0; j < NY; j++) {
          var cy = (j + 0.5) * CELL_Y;
          fy1[j] = box(cy, y1, y2, SIGMA_LOCAL);
          fy2[j] = boxMirrored(cy, y1, y2, SIGMA_SPREAD, BOARD.y1, BOARD.y2);
        }
        var q = die.q * power;
        for (j = 0; j < NY; j++) {
          var a = q * W_LOCAL * fy1[j], b = q * W_SPREAD * fy2[j], row = j * NX;
          for (i = 0; i < NX; i++) field[row + i] += a * fx1[i] + b * fx2[i];
        }
      }
      var best = 0, at = 0;
      for (var n = 0; n < field.length; n++) if (field[n] > best) { best = field[n]; at = n; }
      return { raw: best, i: at % NX, j: Math.floor(at / NX), field: field };
    }
    return { solve: solve };
  }

  var GAIN = (T_START - T_AMB) / createSolver().solve(START, 1).raw;
  function toC(raw) { return T_AMB + GAIN * raw; }

  function center(d) { return [d.x + d.w / 2, d.y + d.h / 2]; }

  // Wire length: for each linked pair, the Manhattan gap between the two die edges, in mm.
  // Interface wiring runs from die edge to die edge, so dies that sit side by side need very little.
  function gap(a, b) {
    var dx = Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w));
    var dy = Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h));
    return dx + dy;
  }
  function wireLength(dies) {
    var byId = {};
    dies.forEach(function (d) { byId[d.id] = d; });
    var total = 0;
    dies.forEach(function (d) {
      if (!d.link || !byId[d.link]) return;
      total += gap(d, byId[d.link]);
    });
    return total * MM_PER_UNIT;
  }

  // Links for drawing: the shortest edge-to-edge connection between each linked pair, as [[x0,y0],[x1,y1]]
  function routes(dies) {
    var byId = {};
    dies.forEach(function (d) { byId[d.id] = d; });
    var out = [];
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    dies.forEach(function (d) {
      var c = byId[d.link];
      if (!d.link || !c) return;
      var dc = center(d);
      // nearest point on each die to the other die's center
      var p0 = [clamp(dc[0], c.x, c.x + c.w), clamp(dc[1], c.y, c.y + c.h)];
      var p1 = [clamp(p0[0], d.x, d.x + d.w), clamp(p0[1], d.y, d.y + d.h)];
      out.push([p0, p1]);
    });
    return out;
  }

  function overlaps(dies, index, x, y) {
    var a = dies[index];
    for (var k = 0; k < dies.length; k++) {
      if (k === index) continue;
      var b = dies[k];
      if (x < b.x + b.w + GAP && x + a.w + GAP > b.x && y < b.y + b.h + GAP && y + a.h + GAP > b.y) return true;
    }
    return false;
  }

  function clampToBoard(d, x, y) {
    return [
      Math.max(BOARD.x1 + GAP, Math.min(BOARD.x2 - GAP - d.w, x)),
      Math.max(BOARD.y1 + GAP, Math.min(BOARD.y2 - GAP - d.h, y))
    ];
  }

  return {
    W: W, H: H, NX: NX, NY: NY, CELL_X: CELL_X, CELL_Y: CELL_Y, MM_PER_UNIT: MM_PER_UNIT,
    T_AMB: T_AMB, T_MAX: T_MAX, T_START: T_START, GAP: GAP, BOARD: BOARD, START: START,
    copyLayout: copyLayout, createSolver: createSolver, toC: toC, wireLength: wireLength,
    routes: routes, overlaps: overlaps, clampToBoard: clampToBoard
  };
});
