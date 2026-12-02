export interface SmoothBrushOptions {
  /** Brush center X in native image pixels. */
  x: number;
  /** Brush center Y in native image pixels. */
  y: number;
  /** Brush radius in native image pixels. */
  radius: number;
  /** Smoothing strength from 1 to 100. */
  strength: number;
}

/**
 * Smooths non-transparent pixels within the brush circle and decontaminates
 * edge pixels from whitish or remnant background colors by pulling color from
 * deeper interior pixels. Never modifies transparent pixels (alpha === 0).
 *
 * Returns the dirty rectangle if any pixel changed, or null otherwise.
 */
export function applySmoothStamp(
  workData: ImageData,
  options: SmoothBrushOptions
): { minX: number; minY: number; width: number; height: number } | null {
  const { width: w, height: h, data } = workData;
  const { x, y, radius, strength } = options;

  const minX = Math.max(0, Math.floor(x - radius));
  const maxX = Math.min(w - 1, Math.ceil(x + radius));
  const minY = Math.max(0, Math.floor(y - radius));
  const maxY = Math.min(h - 1, Math.ceil(y + radius));

  if (minX > maxX || minY > maxY) {
    return null;
  }

  const samplePad = 3;
  const readMinX = Math.max(0, minX - samplePad);
  const readMaxX = Math.min(w - 1, maxX + samplePad);
  const readMinY = Math.max(0, minY - samplePad);
  const readMaxY = Math.min(h - 1, maxY + samplePad);

  const rw = readMaxX - readMinX + 1;
  const rh = readMaxY - readMinY + 1;
  const snapshot = new Uint8ClampedArray(rw * rh * 4);
  const isInterior = new Uint8Array(rw * rh);

  // Copy read neighborhood so writes do not bias subsequent pixels in the same stamp
  for (let ry = 0; ry < rh; ry++) {
    const srcRow = (readMinY + ry) * w;
    const dstRow = ry * rw;
    for (let rx = 0; rx < rw; rx++) {
      const sIdx = (srcRow + readMinX + rx) * 4;
      const dIdx = (dstRow + rx) * 4;
      snapshot[dIdx] = data[sIdx];
      snapshot[dIdx + 1] = data[sIdx + 1];
      snapshot[dIdx + 2] = data[sIdx + 2];
      snapshot[dIdx + 3] = data[sIdx + 3];
    }
  }

  // Mark deep interior pixels (opaque pixels not adjacent to transparent pixels)
  for (let ry = 0; ry < rh; ry++) {
    const gy = readMinY + ry;
    const rowOffset = ry * rw;
    for (let rx = 0; rx < rw; rx++) {
      const gx = readMinX + rx;
      const a = snapshot[(rowOffset + rx) * 4 + 3];
      if (a < 235) continue;

      const leftA = gx > 0 ? data[(gy * w + gx - 1) * 4 + 3] : a;
      const rightA = gx < w - 1 ? data[(gy * w + gx + 1) * 4 + 3] : a;
      const topA = gy > 0 ? data[((gy - 1) * w + gx) * 4 + 3] : a;
      const botA = gy < h - 1 ? data[((gy + 1) * w + gx) * 4 + 3] : a;

      if (leftA >= 200 && rightA >= 200 && topA >= 200 && botA >= 200) {
        isInterior[rowOffset + rx] = 1;
      }
    }
  }

  const radiusSq = radius * radius;
  const strengthNorm = Math.max(0.05, Math.min(1, strength / 100));
  let modified = false;

  for (let py = minY; py <= maxY; py++) {
    const dy = py + 0.5 - y;
    const dySq = dy * dy;
    const ry = py - readMinY;

    for (let px = minX; px <= maxX; px++) {
      const dx = px + 0.5 - x;
      const distSq = dx * dx + dySq;
      if (distSq > radiusSq) continue;

      const rx = px - readMinX;
      const snapPos = ry * rw + rx;
      const snapIdx = snapPos * 4;

      const curA = snapshot[snapIdx + 3];
      // Strictly never modify transparent pixels
      if (curA === 0) continue;

      const curR = snapshot[snapIdx];
      const curG = snapshot[snapIdx + 1];
      const curB = snapshot[snapIdx + 2];

      const dist = Math.sqrt(distSq);
      const t = dist / radius;
      const brushFalloff = t <= 0.65 ? 1 : 1 - Math.pow((t - 0.65) / 0.35, 2);

      const isEdge = isInterior[snapPos] === 0;
      const searchRad = isEdge ? 3 : 1;

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let colorWeightSum = 0;

      let sumA = 0;
      let alphaWeightSum = 0;

      const nyStart = Math.max(0, ry - searchRad);
      const nyEnd = Math.min(rh - 1, ry + searchRad);
      const nxStart = Math.max(0, rx - searchRad);
      const nxEnd = Math.min(rw - 1, rx + searchRad);

      for (let ny = nyStart; ny <= nyEnd; ny++) {
        const ndy = ny - ry;
        const nRow = ny * rw;
        for (let nx = nxStart; nx <= nxEnd; nx++) {
          const ndx = nx - rx;
          const nPos = nRow + nx;
          const nIdx = nPos * 4;
          const nA = snapshot[nIdx + 3];

          // Ignore transparent pixels completely so zero/dark RGB never bleeds in
          if (nA === 0) continue;

          const dist2 = ndx * ndx + ndy * ndy;
          const spatialW = 1 / (1 + dist2 * 0.45);
          const opacityW = nA / 255;
          const interiorBoost = isEdge
            ? isInterior[nPos] === 1
              ? 6.0
              : 0.25
            : 1.0;

          const cw = spatialW * opacityW * interiorBoost;
          sumR += snapshot[nIdx] * cw;
          sumG += snapshot[nIdx + 1] * cw;
          sumB += snapshot[nIdx + 2] * cw;
          colorWeightSum += cw;

          if (Math.abs(ndx) <= 1 && Math.abs(ndy) <= 1) {
            const aw = spatialW;
            sumA += nA * aw;
            alphaWeightSum += aw;
          }
        }
      }

      if (colorWeightSum <= 0) continue;

      const targetR = sumR / colorWeightSum;
      const targetG = sumG / colorWeightSum;
      const targetB = sumB / colorWeightSum;

      const blend = strengthNorm * brushFalloff * (isEdge ? 0.78 : 0.32);
      const nextR = Math.round(curR + (targetR - curR) * blend);
      const nextG = Math.round(curG + (targetG - curG) * blend);
      const nextB = Math.round(curB + (targetB - curB) * blend);

      let nextA = curA;
      if (isEdge && curA < 255 && alphaWeightSum > 0) {
        const avgA = sumA / alphaWeightSum;
        nextA = Math.max(1, Math.min(255, Math.round(curA + (avgA - curA) * blend * 0.35)));
      }

      const outIdx = (py * w + px) * 4;
      if (
        nextR !== data[outIdx] ||
        nextG !== data[outIdx + 1] ||
        nextB !== data[outIdx + 2] ||
        nextA !== data[outIdx + 3]
      ) {
        data[outIdx] = nextR;
        data[outIdx + 1] = nextG;
        data[outIdx + 2] = nextB;
        data[outIdx + 3] = nextA;
        modified = true;
      }
    }
  }

  if (!modified) {
    return null;
  }

  return {
    minX,
    minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}
