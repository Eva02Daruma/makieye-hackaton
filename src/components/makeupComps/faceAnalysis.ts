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

