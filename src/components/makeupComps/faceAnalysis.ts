// Logica para identificar el tipo de cara de maquillaje

export type Ellipse = {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotation: number;
};

export function getFaceEllipse(
  points: Array<{ x: number; y: number }>,
  w: number,
  h: number
): Ellipse {
  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (const lm of points) {
    const x = lm.x * w;
    const y = lm.y * h;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const padX = (maxX - minX) * 0.25;
  const padY = (maxY - minY) * 0.35;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = Math.max(30, (maxX - minX) / 2 + padX);
  const ry = Math.max(40, (maxY - minY) / 2 + padY);
  return { cx, cy, rx, ry, rotation: 0 };
}

export function getCheekEllipses(face: Ellipse): Ellipse[] {
  const dx = face.rx * 0.45;
  const dy = face.ry * 0.1;
  const rx = face.rx * 0.4;
  const ry = face.ry * 0.28;
  const left: Ellipse = { cx: face.cx - dx, cy: face.cy + dy, rx, ry, rotation: 0 };
  const right: Ellipse = { cx: face.cx + dx, cy: face.cy + dy, rx, ry, rotation: 0 };
  return [left, right];
}

export type FaceShape =
  | "oval"
  | "round"
  | "square"
  | "heart"
  | "diamond"
  | "rectangular"
  | "triangle";

export type FaceMetrics = {
  length: number;
  widthTop: number;
  widthMid: number;
  widthBottom: number;
  lengthToWidth: number;
  topToBottom: number;
  midToTop: number;
  midToBottom: number;
  jawAngleLeft?: number;
  jawAngleRight?: number;
};

function toPixels(
  points: Array<{ x: number; y: number }>,
  w: number,
  h: number
): Array<{ x: number; y: number }> {
  return points.map((p) => ({ x: p.x * w, y: p.y * h }));
}

function cross(o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function convexHull(pts: Array<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  if (pts.length <= 3) return pts.slice();
  const p = pts.slice().sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const lower: Array<{ x: number; y: number }> = [];
  for (const pt of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop();
    lower.push(pt);
  }
  const upper: Array<{ x: number; y: number }> = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const pt = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop();
    upper.push(pt);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function widthAtY(hull: Array<{ x: number; y: number }>, y0: number): number {
  if (hull.length < 2) return 0;
  const xs: number[] = [];
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    if ((a.y <= y0 && b.y > y0) || (b.y <= y0 && a.y > y0)) {
      const t = (y0 - a.y) / (b.y - a.y);
      const x = a.x + t * (b.x - a.x);
      xs.push(x);
    }
  }
  if (xs.length < 2) return 0;
  xs.sort((a, b) => a - b);
  return xs[xs.length - 1] - xs[0];
}

function median(values: number[]): number {
  const arr = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (arr.length === 0) return 0;
  const m = Math.floor(arr.length / 2);
  return arr.length % 2 ? arr[m] : (arr[m - 1] + arr[m]) / 2;
}

function robustWidthAtY(
  hull: Array<{ x: number; y: number }>,
  y0: number,
  minY: number,
  maxY: number,
  L: number
): number {
  const delta = Math.max(1, 0.02 * L);
  const ys = [y0 - 2 * delta, y0 - delta, y0, y0 + delta, y0 + 2 * delta]
    .map((y) => Math.max(minY + 1, Math.min(maxY - 1, y)));
  const ws = ys.map((y) => widthAtY(hull, y));
  return median(ws);
}

function angle(p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }): number {
  const v1x = p.x - q.x;
  const v1y = p.y - q.y;
  const v2x = r.x - q.x;
  const v2y = r.y - q.y;
  const dot = v1x * v2x + v1y * v2y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 === 0 || m2 === 0) return 180;
  const cos = Math.max(-1, Math.min(1, dot / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function estimateJawAngles(hull: Array<{ x: number; y: number }>, minY: number, maxY: number) {
  const yCut = minY + (maxY - minY) * 0.8;
  const bottomPts = hull.filter((p) => p.y >= yCut);
  if (bottomPts.length < 3) return { left: undefined, right: undefined } as const;
  const leftMost = bottomPts.reduce((a, b) => (a.x < b.x ? a : b));
  const rightMost = bottomPts.reduce((a, b) => (a.x > b.x ? a : b));

  const li = hull.findIndex((p) => p.x === leftMost.x && p.y === leftMost.y);
  const ri = hull.findIndex((p) => p.x === rightMost.x && p.y === rightMost.y);
  const lprev = hull[(li - 1 + hull.length) % hull.length];
  const lnext = hull[(li + 1) % hull.length];
  const rprev = hull[(ri - 1 + hull.length) % hull.length];
  const rnext = hull[(ri + 1) % hull.length];
  return {
    left: angle(lprev, leftMost, lnext),
    right: angle(rprev, rightMost, rnext)
  } as const;
}

export function analyzeFaceShape(
  points: Array<{ x: number; y: number }>,
  w: number,
  h: number
): { shape: FaceShape; metrics: FaceMetrics } {
  const pts = toPixels(points, w, h);
  let meanX = 0, meanY = 0;
  for (const p of pts) { meanX += p.x; meanY += p.y; }
  meanX /= Math.max(1, pts.length); meanY /= Math.max(1, pts.length);
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of pts) {
    const dx = p.x - meanX; const dy = p.y - meanY;
    sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
  }
  const angleRad = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ca = Math.cos(-angleRad), sa = Math.sin(-angleRad);
  const rpts = pts.map((p) => ({ x: meanX + (p.x - meanX) * ca - (p.y - meanY) * sa, y: meanY + (p.x - meanX) * sa + (p.y - meanY) * ca }));
  let minY = Infinity, maxY = -Infinity;
  for (const p of rpts) { if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; }
  const L = Math.max(1, maxY - minY);
  const hull = convexHull(rpts);
  const yTop = minY + 0.2 * L;
  const yMid = minY + 0.5 * L;
  const yBot = minY + 0.8 * L;
  const Wt = robustWidthAtY(hull, yTop, minY, maxY, L);
  const Wm = robustWidthAtY(hull, yMid, minY, maxY, L);
  const Wb = robustWidthAtY(hull, yBot, minY, maxY, L);
  const ltow = L / Math.max(1, Wm);
  const t2b = Wt / Math.max(1, Wb);
  const m2t = Wm / Math.max(1, Wt);
  const m2b = Wm / Math.max(1, Wb);
  const { left: jawL, right: jawR } = estimateJawAngles(hull, minY, maxY);

  const similar = (a: number, b: number, tol = 0.1) => Math.abs(a - b) / Math.max(a, b, 1) <= tol;
  const near = (x: number, target: number, tol = 0.15) => Math.abs(x - target) <= tol;
  const jawSharp = ((jawL ?? 180) < 125) && ((jawR ?? 180) < 125);

  let shape: FaceShape = "oval";
  if (ltow > 1.55 && similar(Wt, Wm, 0.12) && similar(Wm, Wb, 0.12)) {
    shape = "rectangular";
  } else if (near(ltow, 1.0, 0.2) && similar(Wt, Wm, 0.12) && similar(Wm, Wb, 0.12)) {
    shape = jawSharp ? "square" : "round";
  } else if (t2b > 1.2 && m2t > 0.9) {
    shape = "heart";
  } else if (1 / t2b > 1.2) {
    shape = "triangle";
  } else if (m2t > 1.15 && m2b > 1.15) {
    shape = "diamond";
  } else if (ltow > 1.3 && Wb < Wm && Wt < Wm && !jawSharp) {
    shape = "oval";
  }

  const metrics: FaceMetrics = {
    length: L,
    widthTop: Wt,
    widthMid: Wm,
    widthBottom: Wb,
    lengthToWidth: ltow,
    topToBottom: t2b,
    midToTop: m2t,
    midToBottom: m2b,
    jawAngleLeft: jawL,
    jawAngleRight: jawR
  };

  return { shape, metrics };
}


export function rankShapesByMetrics(m: FaceMetrics): Array<{ shape: FaceShape; score: number; reasons: string[] }> {
  const reasonsMap: Record<FaceShape, string[]> = {
    oval: [
      "Más largo que ancho",
      "Zona media ligeramente más ancha",
      "Mandíbula suave",
    ],
    round: [
      "Largo y ancho similares",
      "Anchuras superiores y medias parecidas",
      "Mandíbula suave",
    ],
    square: [
      "Largo y ancho similares",
      "Anchuras superiores y medias parecidas",
      "Mandíbula marcada",
    ],
    heart: [
      "Frente más ancha que la mandíbula",
      "Mejillas presentes",
      "Barbilla más fina",
    ],
    diamond: [
      "Pómulos más anchos que frente y barbilla",
      "Zona media más ancha",
      "Frente y barbilla estrechas",
    ],
    rectangular: [
      "Rostro alargado",
      "Anchura similar de frente, mejillas y mandíbula",
      "Estructura lineal",
    ],
    triangle: [
      "Mandíbula más ancha que la frente",
      "Zona media similar o algo más estrecha",
      "Frente más estrecha",
    ],
  };

  const scores: Array<{ shape: FaceShape; score: number; reasons: string[] }> = [];

  const push = (shape: FaceShape, score: number) => {
    scores.push({ shape, score, reasons: reasonsMap[shape] });
  };

  const { lengthToWidth: ltow, topToBottom: t2b, midToTop: m2t, midToBottom: m2b } = m;
  const jawSharp = ((m.jawAngleLeft ?? 180) < 125) && ((m.jawAngleRight ?? 180) < 125);

  const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

  // Oval
  {
    let s = 0;
    s += clamp01((ltow - 1.2) / 0.6); // más largo que ancho
    s += clamp01(((m2t + m2b) / 2 - 1.0) / 0.3); // zona media algo más ancha
    s += jawSharp ? 0.0 : 0.4; // mandíbula suave
    push("oval", clamp01(s / 3));
  }

  // Round
  {
    let s = 0;
    s += clamp01(1 - Math.abs(ltow - 1.0) / 0.3);
    s += clamp01(1 - Math.abs(m2t - 1.0) / 0.2);
    s += jawSharp ? 0.0 : 0.4;
    push("round", clamp01(s / 3));
  }

  // Square
  {
    let s = 0;
    s += clamp01(1 - Math.abs(ltow - 1.0) / 0.3);
    s += clamp01(1 - Math.abs(m2t - 1.0) / 0.2);
    s += jawSharp ? 0.4 : 0.0;
    push("square", clamp01(s / 3));
  }

  // Heart
  {
    let s = 0;
    s += clamp01((t2b - 1.0) / 0.5); // frente más ancha que mandíbula
    s += clamp01((m2t - 0.9) / 0.4);
    s += jawSharp ? 0.2 : 0.3;
    push("heart", clamp01(s / 3));
  }

  // Diamond
  {
    let s = 0;
    s += clamp01((m2t - 1.0) / 0.3);
    s += clamp01((m2b - 1.0) / 0.3);
    s += clamp01(1 - Math.abs(ltow - 1.2) / 0.6);
    push("diamond", clamp01(s / 3));
  }

  // Rectangular
  {
    let s = 0;
    s += clamp01((ltow - 1.3) / 0.6);
    s += clamp01(1 - Math.abs(m2t - 1.0) / 0.2);
    s += clamp01(1 - Math.abs(m2b - 1.0) / 0.2);
    push("rectangular", clamp01(s / 3));
  }

  // Triangle
  {
    let s = 0;
    s += clamp01(((1 / Math.max(1e-6, t2b)) - 1.0) / 0.5);
    s += clamp01(1 - Math.abs(m2b - 1.0) / 0.3);
    s += jawSharp ? 0.3 : 0.2;
    push("triangle", clamp01(s / 3));
  }

  scores.sort((a, b) => b.score - a.score);
  return scores;
}
