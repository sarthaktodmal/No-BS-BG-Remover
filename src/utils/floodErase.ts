export interface FloodEraseOptions {
  /** Color similarity tolerance from 0 (exact match) to 100 (wide match). */
  tolerance: number;
  /** Optional boundary anti-aliasing / feathering from 0 to 100. */
  edgeSoftness: number;
}

/**
 * Performs an iterative 4-connected scanline flood-erase ("reverse flood fill")
 * starting at (startX, startY), removing all contiguous pixels matching the
 * sampled color within tolerance by setting their alpha channel to 0.
 *
 * Returns true if at least one pixel was modified.
 */
export function floodErase(
  imageData: ImageData,
  startX: number,
  startY: number,
  options: FloodEraseOptions
): boolean {
  const { width, height, data } = imageData;
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);

  if (sx < 0 || sx >= width || sy < 0 || sy >= height) {
    return false;
  }

  const startIdx = (sy * width + sx) * 4;
  const tr = data[startIdx];
  const tg = data[startIdx + 1];
  const tb = data[startIdx + 2];
  const ta = data[startIdx + 3];

  // Already transparent — nothing to remove
  if (ta === 0) {
    return false;
  }

  // Max Euclidean distance in RGBA space (~441.67 for RGB)
  const maxDist = (Math.max(0, Math.min(100, options.tolerance)) / 100) * 441.673;
  const maxDistSq = maxDist * maxDist;

  const colorDistSq = (idx: number): number => {
    const dr = data[idx] - tr;
    const dg = data[idx + 1] - tg;
    const db = data[idx + 2] - tb;
    const da = data[idx + 3] - ta;
    return dr * dr + dg * dg + db * db + da * da * 0.5;
  };

  const matches = (pos: number): boolean => {
    const idx = pos * 4;
    if (data[idx + 3] === 0) return false;
    return colorDistSq(idx) <= maxDistSq;
  };

  const total = width * height;
  const visited = new Uint8Array(total);
  const removed = new Uint8Array(total);
  const stack: number[] = [sx, sy];
  let removedCount = 0;

  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    const rowOffset = y * width;

    if (visited[rowOffset + x] || !matches(rowOffset + x)) {
      continue;
    }

    let lx = x;
    while (lx > 0 && !visited[rowOffset + lx - 1] && matches(rowOffset + lx - 1)) {
      lx--;
    }

    let spanAbove = false;
    let spanBelow = false;

    for (let cx = lx; cx < width; cx++) {
      const pos = rowOffset + cx;
      if (visited[pos] || !matches(pos)) break;

      visited[pos] = 1;
      removed[pos] = 1;
      removedCount++;

      if (y > 0) {
        const abovePos = pos - width;
        const aboveMatch = !visited[abovePos] && matches(abovePos);
        if (!spanAbove && aboveMatch) {
          stack.push(cx, y - 1);
          spanAbove = true;
        } else if (spanAbove && !aboveMatch) {
          spanAbove = false;
        }
      }

      if (y < height - 1) {
        const belowPos = pos + width;
        const belowMatch = !visited[belowPos] && matches(belowPos);
        if (!spanBelow && belowMatch) {
          stack.push(cx, y + 1);
          spanBelow = true;
        } else if (spanBelow && !belowMatch) {
          spanBelow = false;
        }
      }
    }
  }

  if (removedCount === 0) {
    return false;
  }

  // Clear alpha on all flood-matched pixels
  for (let pos = 0; pos < total; pos++) {
    if (removed[pos] === 1) {
      data[pos * 4 + 3] = 0;
    }
  }

  // Soften immediate border pixels for cleaner anti-aliased cutouts
  const featherMargin = (Math.max(0, Math.min(100, options.edgeSoftness)) / 100) * 90;
  if (featherMargin > 0) {
    const feathered = new Uint8Array(total);

    const softenNeighbor = (nPos: number) => {
      if (removed[nPos] === 1 || feathered[nPos] === 1) return;
      const idx = nPos * 4;
      const alpha = data[idx + 3];
      if (alpha === 0) return;

      const dist = Math.sqrt(colorDistSq(idx));
      if (dist < maxDist + featherMargin) {
        const factor = Math.max(0, Math.min(1, (dist - maxDist) / featherMargin));
        data[idx + 3] = Math.round(alpha * factor);
      }
      feathered[nPos] = 1;
    };

    for (let y = 0; y < height; y++) {
      const rowOffset = y * width;
      for (let x = 0; x < width; x++) {
        const pos = rowOffset + x;
        if (removed[pos] !== 1) continue;
        if (x > 0) softenNeighbor(pos - 1);
        if (x < width - 1) softenNeighbor(pos + 1);
        if (y > 0) softenNeighbor(pos - width);
        if (y < height - 1) softenNeighbor(pos + width);
      }
    }
  }

  return true;
}
