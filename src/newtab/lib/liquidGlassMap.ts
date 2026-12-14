/**
 * Generates an optical convex rounded-rectangle bezel displacement map for Chromium's
 * native `backdrop-filter: url(#filter-id)` Liquid Glass refraction.
 *
 * Red channel = horizontal displacement (128 = neutral)
 * Green channel = vertical displacement (128 = neutral)
 */

export interface LiquidGlassMapEntry {
  key: string;
  filterId: string;
  width: number;
  height: number;
  radius: number;
  bezelWidth: number;
  scale: number;
  dataUrl: string;
}

const mapCache = new Map<string, LiquidGlassMapEntry>();

function quantize(value: number, step: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, value));
  return Math.round(clamped / step) * step;
}

/** Signed distance function for a centered rounded box (negative inside, positive outside). */
function sdRoundedBox(px: number, py: number, bx: number, by: number, r: number): number {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - r;
}

/**
 * Computes deterministic bezel-only refraction geometry parameters.
 * Exported for unit verification of bezel bounds and flat interior invariants.
 */
export function computeBezelMetrics(rawWidth: number, rawHeight: number, rawRadius: number) {
  const wStep = rawWidth > 200 ? 16 : 8;
  const hStep = rawHeight > 160 ? 16 : 6;
  const width = quantize(rawWidth, wStep, 24, 520);
  const height = quantize(rawHeight, hStep, 24, 640);
  const maxR = Math.floor(Math.min(width, height) / 2);
  const radius = Math.min(maxR, quantize(rawRadius, 4, 6, maxR));

  const minDim = Math.min(width, height);
  // Strict ~10-14px bezel band on panels (12px); proportional 6-12px rim on small pills/buttons
  // so the entire center stays 100% flat and optically distortion-free.
  const bezelWidth =
    minDim >= 96 ? 12 : Math.max(6, Math.min(12, Math.round(minDim * 0.24)));
  const scale =
    minDim >= 96 ? 22 : Math.max(10, Math.min(16, Math.round(minDim * 0.3)));

  return { width, height, radius, bezelWidth, scale };
}

/**
 * Generates raw RGBA pixel data for the bezel-only displacement map.
 * Every interior pixel deeper than `bezelWidth` is strictly neutral (128, 128, 128, 255).
 */
export function generateBezelDisplacementRgba(
  width: number,
  height: number,
  radius: number,
  bezelWidth: number
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  const hx = width / 2;
  const hy = height / 2;
  const eps = 0.75;

  for (let y = 0; y < height; y++) {
    const py = y + 0.5 - hy;
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - hx;
      const dist = sdRoundedBox(px, py, hx, hy, radius);
      const idx = (y * width + x) * 4;

      // Refract ONLY within the outer glass bezel; interior stays 100% flat (neutral 128)
      if (dist <= 0 && -dist < bezelWidth) {
        const t = 1 - -dist / bezelWidth; // 0 at inner bezel boundary, 1 at outer rim
        // Smooth convex lens profile: zero slope entering flat center, crisp bend near rim
        const lensStrength = Math.pow(t, 1.75) * (1 - 0.1 * t);

        // Outward surface normal via finite difference of SDF
        const gx =
          sdRoundedBox(px + eps, py, hx, hy, radius) -
          sdRoundedBox(px - eps, py, hx, hy, radius);
        const gy =
          sdRoundedBox(px, py + eps, hx, hy, radius) -
          sdRoundedBox(px, py - eps, hx, hy, radius);
        const len = Math.hypot(gx, gy) || 1;
        const nx = gx / len;
        const ny = gy / len;

        // Displace inward toward glass body (convex rim magnification, never samples outside bounds)
        const dx = -nx * lensStrength;
        const dy = -ny * lensStrength;

        data[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 127)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 127)));
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      } else {
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      }
    }
  }

  return data;
}

/**
 * Creates or returns a cached displacement map tailored to a component's size and corner radius.
 */
export function getLiquidGlassMap(
  rawWidth: number,
  rawHeight: number,
  rawRadius: number
): LiquidGlassMapEntry {
  const { width, height, radius, bezelWidth, scale } = computeBezelMetrics(
    rawWidth,
    rawHeight,
    rawRadius
  );

  const key = `${width}x${height}r${radius}`;
  const cached = mapCache.get(key);
  if (cached) return cached;

  let dataUrl = '';
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      const rgba = generateBezelDisplacementRgba(width, height, radius, bezelWidth);
      const img = new ImageData(new Uint8ClampedArray(rgba), width, height);
      ctx.putImageData(img, 0, 0);
      dataUrl = canvas.toDataURL('image/png');
    }
  }

  const entry: LiquidGlassMapEntry = {
    key,
    filterId: `lg-refract-${key}`,
    width,
    height,
    radius,
    bezelWidth,
    scale,
    dataUrl,
  };

  mapCache.set(key, entry);
  return entry;
}
