import { expect, test, type Page } from '@playwright/test';
import {
  compositeBackground,
  contrastRatio,
  dominantColorFromPng,
  parseRgb,
  thresholdForText,
} from '../helpers/contrast';

type Theme = 'light' | 'dark';
type Brand = 'portfolio' | 'fintech' | 'saas' | 'editorial' | 'neon';

const THEMES: Theme[] = ['light', 'dark'];
const BRANDS: Brand[] = ['portfolio', 'fintech', 'saas', 'editorial', 'neon'];

const BRAND_LABELS: Record<Brand, string> = {
  portfolio: 'Default',
  fintech: 'Fintech',
  saas: 'SaaS',
  editorial: 'Editorial',
  neon: 'Neon City',
};

const ROUTES = [
  { name: 'home', path: '/' },
  { name: 'about', path: '/about' },
  { name: 'labs', path: '/labs' },
  { name: 'system core', path: '/labs/core' },
  { name: 'design system build notes', path: '/labs/design-system-build-notes' },
  { name: 'theming build notes', path: '/labs/theming-build-notes' },
  { name: 'yield-flow case study', path: '/labs/yield-flow-case-study' },
];

const CANDIDATE_SELECTOR =
  'h1,h2,h3,h4,h5,h6,p,li,a,button,span,small,label,code,strong,em,th,td,caption';

type Candidate = {
  selector: string;
  text: string;
  color: string;
  fontSize: number;
  fontWeight: number;
  backgrounds: string[];
  needsSample: boolean;
};

type Finding = {
  selector: string;
  text: string;
  ratio: number;
  threshold: number;
  fg: string;
  bg: string;
};

const collectCandidates = async (page: Page): Promise<Candidate[]> => {
  return page.evaluate(
    (selector) => {
      const elements = Array.from(document.querySelectorAll(selector)) as HTMLElement[];
      document.querySelectorAll('[data-contrast-sample]').forEach((el) => el.removeAttribute('data-contrast-sample'));

      const isVisible = (el: HTMLElement): boolean => {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
          return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      };

      const alphaOf = (color: string): number => {
        if (color === 'transparent') return 0;
        const rgba = color.match(/rgba?\(([^)]+)\)/i);
        if (rgba) {
          const parts = rgba[1].split(',');
          return parts.length === 4 ? Number(parts[3].trim()) : 1;
        }
        const oklch = color.match(/oklch\(([^)]+)\)/i);
        if (oklch) {
          const parts = oklch[1].split('/');
          return parts.length === 2 ? Number(parts[1].trim()) : 1;
        }
        return 1;
      };

      const results: Array<{
        selector: string;
        text: string;
        color: string;
        fontSize: number;
        fontWeight: number;
        backgrounds: string[];
        needsSample: boolean;
      }> = [];

      for (const el of elements) {
        const text = (el.textContent || '').trim().replace(/\s+/g, ' ');
        if (!text || !isVisible(el)) continue;

        const cs = getComputedStyle(el);
        const backgrounds: string[] = [];
        let needsSample = false;
        let cur: HTMLElement | null = el;
        while (cur) {
          const curStyle = getComputedStyle(cur);
          const bg = curStyle.backgroundColor;
          backgrounds.push(bg);
          if (curStyle.backgroundImage !== 'none' || alphaOf(bg) < 1) needsSample = true;
          cur = cur.parentElement;
        }

        if (needsSample) el.setAttribute('data-contrast-sample', '');

        const tag = el.tagName.toLowerCase();
        const id = el.id ? `#${el.id}` : '';
        const classes =
          el.className && typeof el.className === 'string'
            ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
            : '';

        results.push({
          selector: `${tag}${id}${classes}`,
          text: text.slice(0, 90),
          color: cs.color,
          fontSize: Number.parseFloat(cs.fontSize || '16'),
          fontWeight: Number.parseInt(cs.fontWeight || '400', 10) || 400,
          backgrounds,
          needsSample,
        });
      }

      return results;
    },
    CANDIDATE_SELECTOR
  );
};

const selectBrand = async (page: Page, brand: Brand): Promise<void> => {
  if (brand === 'portfolio') {
    await page.evaluate(() => document.documentElement.removeAttribute('data-brand'));
    await settle(page);
    return;
  }

  const toggle = page.locator('#theme-toggle:visible, #theme-toggle-mobile:visible').first();
  await toggle.click();
  const dialog = page.getByRole('dialog', { name: 'Brand and theme settings' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: BRAND_LABELS[brand], exact: true }).click();
  await page.waitForFunction(
    (b) => document.documentElement.getAttribute('data-brand') === b,
    brand,
    { timeout: 10_000 }
  );
  await settle(page);
};

// Wait until all CSS transitions/animations have finished so pixel sampling
// captures the settled design state instead of a mid-transition frame.
const settle = async (page: Page): Promise<void> => {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState === 'idle' || a.playState === 'finished')
  );
  await page.waitForTimeout(50);
};

const checkPage = async (page: Page, routeName: string, theme: Theme, brand: Brand): Promise<Finding[]> => {
  const candidates = await collectCandidates(page);

  const sampleLocators = await page.locator('[data-contrast-sample]').all();
  const samples: Array<{ r: number; g: number; b: number } | null> = [];
  for (const sample of sampleLocators) {
    try {
      const box = await sample.boundingBox();
      if (!box) {
        samples.push(null);
        continue;
      }
      const buffer = await sample.screenshot({
        animations: 'disabled',
        timeout: 5_000,
      });
      samples.push(dominantColorFromPng(buffer, { x: 0, y: 0, width: box.width, height: box.height }));
    } catch {
      // Element detached mid-render (brand/theme transition). Fall back to
      // computed-style compositing for this candidate below.
      samples.push(null);
    }
  }

  const findings: Finding[] = [];
  let sampleIndex = 0;

  for (const candidate of candidates) {
    const fg = parseRgb(candidate.color);
    if (!fg) continue;

    let bg: [number, number, number] | null = null;
    if (candidate.needsSample) {
      bg = samples[sampleIndex] ?? null;
      sampleIndex++;
    }
    bg = bg ?? compositeBackground(candidate.backgrounds);

    const ratio = contrastRatio(fg, bg);
    const threshold = thresholdForText(candidate.fontSize, candidate.fontWeight);
    if (ratio < threshold) {
      findings.push({
        selector: candidate.selector,
        text: candidate.text,
        ratio: Number(ratio.toFixed(2)),
        threshold,
        fg: candidate.color,
        bg: `rgb(${bg[0]}, ${bg[1]}, ${bg[2]})`,
      });
    }
  }

  if (findings.length > 0) {
    return findings.map((f) => ({
      ...f,
      selector: `${routeName} (${theme}, ${brand}): ${f.selector}`,
    }));
  }
  return findings;
};

test.describe('Rendered text contrast', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  // 5 brands x per-element pixel sampling is heavy; give it headroom.
  test.setTimeout(180_000);

  // Freeze CSS transitions/animations so screenshots sample the settled design
  // deterministically instead of a mid-transition color frame.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const style = document.createElement('style');
      style.dataset.pwFreezeMotion = '';
      style.textContent =
        '*, *::before, *::after { transition: none !important; animation: none !important; }';
      document.head.appendChild(style);
    });
  });

  for (const route of ROUTES) {
    for (const theme of THEMES) {
      test(`${route.name} (${theme}) across all brands`, async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'Contrast sweep runs in Chromium only.');

        await page.addInitScript((t: Theme) => {
          window.localStorage.setItem('theme', t);
        }, theme);
        await page.goto(route.path, { waitUntil: 'networkidle' });
        await expect(page.locator('h1').first()).toBeVisible();

        const allFindings: Finding[] = [];
        for (const brand of BRANDS) {
          await selectBrand(page, brand);
          const findings = await checkPage(page, route.name, theme, brand);
          allFindings.push(...findings);
        }

        expect(
          allFindings,
          `Contrast failures on ${route.name} (${theme}):\n${allFindings
            .map((f) => `${f.selector} ratio ${f.ratio} < ${f.threshold} | "${f.text}"`)
            .join('\n')}`
        ).toEqual([]);
      });
    }
  }
});
