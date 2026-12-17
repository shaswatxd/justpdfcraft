/**
 * Pure image analysis for document photos: finds how far the page is tilted
 * and where the paper sits against a darker background. Works on a small
 * grayscale copy so it stays fast on phones; the caller applies the result
 * to the full-size image.
 */

export interface Gray {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScanPlan {
  /** Degrees to rotate the photo clockwise to straighten the text. */
  angle: number;
  /** Paper area after the rotation, as fractions of the rotated image size. */
  crop: Box | null;
}

/** Converts RGBA pixels to luminance. */
export function toGray(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Gray {
  const data = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    data[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }
  return { data, width, height };
}

/** Otsu's threshold: the gray level that best splits dark from light. */
export function otsu(gray: Gray): number {
  const hist = new Array<number>(256).fill(0);
  for (const v of gray.data) hist[v]++;
  const total = gray.data.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let weightB = 0;
  let best = 0;
  let threshold = 128;
  for (let t = 0; t < 256; t++) {
    weightB += hist[t];
    if (!weightB) continue;
    const weightF = total - weightB;
    if (!weightF) break;
    sumB += t * hist[t];
    const meanB = sumB / weightB;
    const meanF = (sum - sumB) / weightF;
    const between = weightB * weightF * (meanB - meanF) ** 2;
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  return threshold;
}

/** Average gray level along the image border, used to fill corners after rotating. */
export function borderLevel(gray: Gray): number {
  const { data, width, height } = gray;
  let sum = 0;
  let n = 0;
  for (let x = 0; x < width; x++) {
    sum += data[x] + data[(height - 1) * width + x];
    n += 2;
  }
  for (let y = 0; y < height; y++) {
    sum += data[y * width] + data[y * width + width - 1];
    n += 2;
  }
  return Math.round(sum / n);
}

/** Rotates clockwise by `angle` degrees around the centre, keeping the size and filling gaps. */
export function rotateGray(gray: Gray, angle: number, fill: number): Gray {
  const { data, width, height } = gray;
  const out = new Uint8Array(width * height).fill(fill);
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Inverse mapping: find the source pixel for this output pixel.
      const dx = x - cx;
      const dy = y - cy;
      const sx = Math.round(cos * dx + sin * dy + cx);
      const sy = Math.round(-sin * dx + cos * dy + cy);
      if (sx >= 0 && sy >= 0 && sx < width && sy < height) out[y * width + x] = data[sy * width + sx];
    }
  }
  return { data: out, width, height };
}

/** Marks pixels that are light enough to be paper. */
function paperMask(gray: Gray, threshold: number): Uint8Array {
  const mask = new Uint8Array(gray.data.length);
  for (let i = 0; i < mask.length; i++) mask[i] = gray.data[i] > threshold ? 1 : 0;
  return mask;
}

/**
 * Picks the dark pixels that sit on paper (text and lines), not the dark
 * background around the page, using the share of paper in a window around each.
 */
function inkPoints(gray: Gray, threshold: number): Array<[number, number]> {
  const { width, height } = gray;
  const mask = paperMask(gray, threshold);
  // Integral image of the paper mask for quick window sums.
  const sat = new Uint32Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += mask[y * width + x];
      sat[(y + 1) * (width + 1) + x + 1] = sat[y * (width + 1) + x + 1] + row;
    }
  }
  const r = Math.max(4, Math.round(Math.min(width, height) / 25));
  const points: Array<[number, number]> = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x]) continue;
      const x0 = Math.max(0, x - r);
      const y0 = Math.max(0, y - r);
      const x1 = Math.min(width, x + r + 1);
      const y1 = Math.min(height, y + r + 1);
      const light =
        sat[y1 * (width + 1) + x1] - sat[y0 * (width + 1) + x1] - sat[y1 * (width + 1) + x0] + sat[y0 * (width + 1) + x0];
      if (light / ((x1 - x0) * (y1 - y0)) >= 0.6) points.push([x, y]);
    }
  }
  return points;
}

/** Spread of the row profile when the ink is turned by `angle`: highest when text lines are level. */
function profileScore(points: Array<[number, number]>, angle: number, height: number): number {
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const pad = height;
  const bins = new Float64Array(height * 3);
  for (const [x, y] of points) {
    // Row of this point after a clockwise turn by `angle`.
    const row = Math.round(x * sin + y * cos) + pad;
    if (row >= 0 && row < bins.length) bins[row]++;
  }
  let score = 0;
  for (let i = 1; i < bins.length; i++) score += (bins[i] - bins[i - 1]) ** 2;
  return score;
}

/** Finds the tilt of the text, between -maxAngle and maxAngle degrees. Returns 0 when unsure. */
export function estimateSkew(gray: Gray, maxAngle = 10): number {
  const threshold = otsu(gray);
  let points = inkPoints(gray, threshold);
  if (points.length < 200) return 0;
  if (points.length > 40000) {
    const step = Math.ceil(points.length / 40000);
    points = points.filter((_, i) => i % step === 0);
  }
  let best = 0;
  let bestScore = -1;
  const level = profileScore(points, 0, gray.height);
  for (let a = -maxAngle; a <= maxAngle + 1e-9; a += 0.5) {
    const s = profileScore(points, a, gray.height);
    if (s > bestScore) {
      bestScore = s;
      best = a;
    }
  }
  for (let a = best - 0.4; a <= best + 0.4 + 1e-9; a += 0.1) {
    const s = profileScore(points, a, gray.height);
    if (s > bestScore) {
      bestScore = s;
      best = a;
    }
  }
  // A weak peak means there is no clear text to go by, so leave the page alone.
  if (bestScore < level * 1.15) return 0;
  return Math.round(best * 10) / 10;
}

/** Finds the paper against a darker background. Returns null when the photo is already just the page. */
export function findPaper(gray: Gray): Box | null {
  const { width, height } = gray;
  const threshold = otsu(gray);
  const mask = paperMask(gray, threshold);
  const rows = new Float64Array(height);
  const cols = new Float64Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x]) {
        rows[y]++;
        cols[x]++;
      }
    }
  }
  const span = (counts: Float64Array, size: number): [number, number] | null => {
    let start = -1;
    let end = -1;
    for (let i = 0; i < counts.length; i++) {
      if (counts[i] / size >= 0.5) {
        if (start < 0) start = i;
        end = i;
      }
    }
    return start < 0 ? null : [start, end];
  };
  const ys = span(rows, width);
  const xs = span(cols, height);
  if (!ys || !xs) return null;
  const box = { x: xs[0], y: ys[0], width: xs[1] - xs[0] + 1, height: ys[1] - ys[0] + 1 };
  const share = (box.width * box.height) / (width * height);
  // Too small means no clear page; nearly everything means there is nothing to trim.
  if (share < 0.2 || share > 0.95) return null;
  // Is the trimmed-off area really darker than the paper? Otherwise keep the whole photo.
  let inside = 0;
  for (let y = box.y; y < box.y + box.height; y++) for (let x = box.x; x < box.x + box.width; x++) inside += mask[y * width + x];
  const outsideArea = width * height - box.width * box.height;
  let total = 0;
  for (const v of mask) total += v;
  const outsideLight = (total - inside) / outsideArea;
  if (inside / (box.width * box.height) < 0.75 || outsideLight > 0.35) return null;
  // Pull in a little to drop the shadowed edge of the sheet.
  const inset = Math.round(Math.min(box.width, box.height) * 0.01);
  return {
    x: (box.x + inset) / width,
    y: (box.y + inset) / height,
    width: (box.width - inset * 2) / width,
    height: (box.height - inset * 2) / height,
  };
}

/** Works out the straightening angle and the paper crop for one photo. */
export function planScan(gray: Gray, options: { straighten: boolean; crop: boolean }): ScanPlan {
  const angle = options.straighten ? estimateSkew(gray) : 0;
  let crop: Box | null = null;
  if (options.crop) {
    const turned = Math.abs(angle) >= 0.3 ? rotateGray(gray, angle, borderLevel(gray)) : gray;
    crop = findPaper(turned);
  }
  return { angle: Math.abs(angle) >= 0.3 ? angle : 0, crop };
}

/** Turns a page photo into clean black and white, adapting to uneven light. */
export function adaptiveThreshold(gray: Gray, offset = 12): Uint8Array {
  const mean = localMean(gray, Math.max(8, Math.round(Math.min(gray.width, gray.height) / 30)));
  const out = new Uint8Array(gray.data.length);
  for (let i = 0; i < out.length; i++) out[i] = gray.data[i] < mean[i] - offset ? 0 : 255;
  return out;
}

/** Box-blurred copy, used as an estimate of the paper's own brightness under uneven light. */
function localMean(gray: Gray, r: number): Float32Array {
  const { data, width, height } = gray;
  // 32-bit sums hold 255 x 16 million pixels, the largest canvas phones allow.
  const sat = new Uint32Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += data[y * width + x];
      sat[(y + 1) * (width + 1) + x + 1] = sat[y * (width + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height, y + r + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width, x + r + 1);
      out[y * width + x] =
        (sat[y1 * (width + 1) + x1] - sat[y0 * (width + 1) + x1] - sat[y1 * (width + 1) + x0] + sat[y0 * (width + 1) + x0]) /
        ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/** Evens out the light, brightens the paper to white and deepens the ink, keeping gray tones. */
export function whitenLevels(gray: Gray): Uint8Array {
  const n = gray.data.length;
  const mean = localMean(gray, Math.max(10, Math.round(Math.min(gray.width, gray.height) / 12)));
  // Text pulls the local mean down a little, so treat paper as a bit brighter than the mean.
  // Values are kept in place in `mean` to save memory, as brightness relative to the paper, 0 to 1.2.
  const BINS = 1200;
  const hist = new Uint32Array(BINS + 1);
  for (let i = 0; i < n; i++) {
    const v = Math.min(1.2, gray.data[i] / Math.max(1, mean[i] * 1.06));
    mean[i] = v;
    hist[Math.round((v / 1.2) * BINS)]++;
  }
  const level = (share: number) => {
    let seen = 0;
    for (let b = 0; b <= BINS; b++) {
      seen += hist[b];
      if (seen >= n * share) return (b / BINS) * 1.2;
    }
    return 1.2;
  };
  const black = level(0.01);
  const white = Math.max(black + 0.1, Math.min(1, level(0.3)));
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const v = ((mean[i] - black) / (white - black)) * 255;
    out[i] = v <= 0 ? 0 : v >= 255 ? 255 : v;
  }
  return out;
}
