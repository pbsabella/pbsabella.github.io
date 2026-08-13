import { PNG } from 'pngjs';

export type Rgb = [number, number, number];
export type Rgba = [number, number, number, number];
export type ClipRect = { x: number; y: number; width: number; height: number };

export function oklchToRgb255(str: string): Rgb | null {
  const m = str.match(
    /oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/
  );
  if (!m) return null;
  let L = Number(m[1]);
  if (m[2] === '%') L = L / 100;
  const C = Number(m[3]);
  const H = (Number(m[4]) * Math.PI) / 180;
  const a = C * Math.cos(H);
  const b = C * Math.sin(H);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const ll = l_ * l_ * l_;
  const mm = m_ * m_ * m_;
  const ss = s_ * s_ * s_;
  const r = 4.0767416621 * ll - 3.3077115913 * mm + 0.2309699292 * ss;
  const g = -1.2684380046 * ll + 2.6097574011 * mm - 0.3413193965 * ss;
  const bC = -0.0041960863 * ll - 0.7034186147 * mm + 1.707614701 * ss;
  const gamma = (c: number) =>
    c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return [
    Math.round(Math.min(1, Math.max(0, gamma(r))) * 255),
    Math.round(Math.min(1, Math.max(0, gamma(g))) * 255),
    Math.round(Math.min(1, Math.max(0, gamma(bC))) * 255),
  ];
}

export function parseRgb(color: string): Rgb | null {
  if (!color) return null;
  if (color.startsWith('oklch(')) return oklchToRgb255(color);
  const parts = color.match(/\d+(?:\.\d+)?/g);
  if (!parts || parts.length < 3) return null;
  return [Number(parts[0]), Number(parts[1]), Number(parts[2])];
}

export function parseRgba(color: string): Rgba | null {
  if (!color) return null;
  if (color === 'transparent') return [0, 0, 0, 0];
  if (color.startsWith('oklch(')) {
    const rgb = oklchToRgb255(color);
    if (!rgb) return null;
    const alphaMatch = color.match(/\/\s*([\d.]+)\s*\)/);
    const a = alphaMatch ? Number(alphaMatch[1]) : 1;
    return [rgb[0], rgb[1], rgb[2], Number.isNaN(a) ? 1 : a];
  }
  const parts = color.match(/\d+(?:\.\d+)?/g);
  if (!parts || parts.length < 3) return null;
  const [r, g, b] = [Number(parts[0]), Number(parts[1]), Number(parts[2])];
  const a = parts.length >= 4 ? Number(parts[3]) : 1;
  return [r, g, b, Number.isNaN(a) ? 1 : a];
}

export function blend(fg: Rgba, bg: Rgba): Rgba {
  const [fr, fgC, fb, fa] = fg;
  const [br, bgC, bb, ba] = bg;
  const outA = fa + ba * (1 - fa);
  if (outA <= 0) return [0, 0, 0, 0];
  const outR = (fr * fa + br * ba * (1 - fa)) / outA;
  const outG = (fgC * fa + bgC * ba * (1 - fa)) / outA;
  const outB = (fb * fa + bb * ba * (1 - fa)) / outA;
  return [outR, outG, outB, outA];
}

/**
 * Composite ancestor background-colors (ordered element -> html) onto a base.
 * Handles opaque layers and ancestor opacity via alpha compositing.
 */
export function compositeBackground(ancestorColors: string[], base: Rgba = [255, 255, 255, 1]): Rgb {
  let composite = base;
  for (const color of ancestorColors) {
    const layer = parseRgba(color) ?? [0, 0, 0, 0];
    composite = blend(layer, composite);
  }
  return [Math.round(composite[0]), Math.round(composite[1]), Math.round(composite[2])];
}

const normalize = (v: number): number => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export function luminance(rgb: Rgb): number {
  return 0.2126 * normalize(rgb[0]) + 0.7152 * normalize(rgb[1]) + 0.0722 * normalize(rgb[2]);
}

export function contrastRatio(fg: Rgb, bg: Rgb): number {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function thresholdForText(fontSizePx: number, fontWeight: number): number {
  const isLargeText = fontSizePx >= 24 || (fontSizePx >= 18.66 && fontWeight >= 700);
  return isLargeText ? 3 : 4.5;
}

/**
 * Most frequent opaque color inside a clip of a PNG buffer. The mode ignores
 * text pixels (a minority) so it approximates the rendered background,
 * including gradient and layered pseudo-element backgrounds.
 */
export function dominantColorFromPng(buffer: Buffer, clip: ClipRect): Rgb | null {
  const png = PNG.sync.read(buffer);
  const x0 = Math.max(0, Math.floor(clip.x));
  const y0 = Math.max(0, Math.floor(clip.y));
  const x1 = Math.min(png.width, Math.ceil(clip.x + clip.width));
  const y1 = Math.min(png.height, Math.ceil(clip.y + clip.height));
  if (x1 <= x0 || y1 <= y0) return null;

  const counts = new Map<number, number>();
  let total = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = (y * png.width + x) * 4;
      if (png.data[idx + 3] < 255) continue;
      const key =
        ((png.data[idx] & 0xf0) << 8) |
        ((png.data[idx + 1] & 0xf0) << 4) |
        (png.data[idx + 2] & 0xf0);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      total++;
    }
  }
  if (total === 0) return null;

  let bestKey = -1;
  let bestCount = 0;
  for (const [key, count] of counts) {
    if (count > bestCount) {
      bestKey = key;
      bestCount = count;
    }
  }
  return [
    ((bestKey >> 8) & 0xf0) + 8,
    ((bestKey >> 4) & 0xf0) + 8,
    (bestKey & 0xf0) + 8,
  ];
}
