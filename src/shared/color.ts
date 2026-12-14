import type { PhotoMatchPalette } from './types';

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/** WCAG 2.1 relative luminance Y in [0, 1] */
export function srgbRelativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

/** Björn Ottosson's linear sRGB -> OKLab -> OKLCH conversion */
export function rgbToOklch(r: number, g: number, b: number): { l: number; c: number; h: number } {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bk = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const C = Math.sqrt(a * a + bk * bk);
  let H = (Math.atan2(bk, a) * 180) / Math.PI;
  if (H < 0) H += 360;

  return {
    l: Math.max(0, Math.min(1, L)),
    c: Math.max(0, C),
    h: Number.isFinite(H) ? H : 230,
  };
}

/**
 * Computes delicate adaptive dark tint alphas for translucent macOS Tahoe Liquid Glass.
 * Stays airy and clear (0.16–0.30 on panels, 0.10–0.22 on pills) while gently compensating
 * for very bright skies/snow; white text contrast is further supported by subtle text-shadow.
 */
export function computeAdaptiveAlphas(wallY: number, wallL: number): {
  panelAlpha: number;
  pillAlpha: number;
  scrimAlpha: number;
} {
  const clampedY = Math.max(0.02, Math.min(0.95, wallY));
  const clampedL = Math.max(0, Math.min(1, wallL));

  // Luminous Tahoe glass: delicate ~0.22 dark under-tint on typical scenes, max 0.30 on bright snow
  const panelAlpha = Math.max(
    0.16,
    Math.min(0.30, 0.16 + Math.max(0, clampedL - 0.25) * 0.24 + Math.max(0, clampedY - 0.35) * 0.08)
  );
  // Pills & small buttons stay extra light and refractive
  const pillAlpha = Math.max(
    0.10,
    Math.min(0.22, 0.10 + Math.max(0, clampedL - 0.25) * 0.18)
  );
  // Subtle full-bleed scrim scales up on bright skies / sunlit snow
  const scrimAlpha = Math.max(0.14, Math.min(0.40, 0.12 + Math.max(0, clampedL - 0.35) * 0.48));

  return {
    panelAlpha: Number(panelAlpha.toFixed(3)),
    pillAlpha: Number(pillAlpha.toFixed(3)),
    scrimAlpha: Number(scrimAlpha.toFixed(3)),
  };
}

export const DEFAULT_PALETTE: PhotoMatchPalette = {
  h: 34,
  c: 0.095,
  l: 0.62,
  wallL: 0.48,
  wallY: 0.22,
  ...computeAdaptiveAlphas(0.22, 0.48),
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Analyzes an ImageBitmap using OffscreenCanvas (safe in both Service Worker and Window).
 * Produces:
 *  - PhotoMatchPalette (OKLCH accent + WCAG 4.5:1+ adaptive glass opacities)
 *  - ~32px WebP base64 LQIP thumbnail for zero-FOUC Frame 0 rendering
 */
export async function analyzeImageBitmap(
  bitmap: ImageBitmap
): Promise<{ palette: PhotoMatchPalette; lqip: string }> {
  const sampleW = 32;
  const sampleH = Math.max(18, Math.round((bitmap.height / Math.max(1, bitmap.width)) * sampleW));
  const canvas = new OffscreenCanvas(sampleW, sampleH);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  if (!ctx) {
    return { palette: DEFAULT_PALETTE, lqip: '' };
  }

  ctx.drawImage(bitmap, 0, 0, sampleW, sampleH);
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

  let sumY = 0;
  let sumL = 0;
  let count = 0;

  // Weighted chromatic accent accumulator (circular mean for hue)
  let hueSin = 0;
  let hueCos = 0;
  let sumC = 0;
  let sumAccentL = 0;
  let accentWeight = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const y = srgbRelativeLuminance(r, g, b);
    const { l, c, h } = rgbToOklch(r, g, b);

    sumY += y;
    sumL += l;
    count++;

    // Weight mid-tone chromatic pixels higher so Photo Match picks natural landscape tones
    if (c > 0.025 && l > 0.18 && l < 0.85) {
      const w = c * (1 - Math.abs(l - 0.52));
      const rad = (h * Math.PI) / 180;
      hueSin += Math.sin(rad) * w;
      hueCos += Math.cos(rad) * w;
      sumC += c * w;
      sumAccentL += l * w;
      accentWeight += w;
    }
  }

  const wallY = count > 0 ? sumY / count : 0.22;
  const wallL = count > 0 ? sumL / count : 0.48;

  let h = 225;
  let c = 0.06;
  let l = 0.64;

  if (accentWeight > 0.001) {
    h = ((Math.atan2(hueSin, hueCos) * 180) / Math.PI + 360) % 360;
    c = Math.max(0.04, Math.min(0.16, sumC / accentWeight));
    l = Math.max(0.56, Math.min(0.76, sumAccentL / accentWeight));
  }

  const adaptive = computeAdaptiveAlphas(wallY, wallL);

  let lqip = '';
  try {
    const webpBlob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.72 });
    const buf = new Uint8Array(await webpBlob.arrayBuffer());
    lqip = `data:image/webp;base64,${bytesToBase64(buf)}`;
  } catch {
    lqip = '';
  }

  return {
    palette: {
      h: Number(h.toFixed(1)),
      c: Number(c.toFixed(4)),
      l: Number(l.toFixed(3)),
      wallL: Number(wallL.toFixed(3)),
      wallY: Number(wallY.toFixed(3)),
      ...adaptive,
    },
    lqip,
  };
}
