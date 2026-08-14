import { expect, test } from '@playwright/test';
import { contrastRatio, parseRgb, thresholdForText } from '../helpers/contrast';

// NOTE: This is a semantic token contract smoke test, not full usage coverage.
// Keep this list focused on high-risk pairs, then periodically update from real UI usage.
type Theme = 'light' | 'dark';

type TokenContrastContract = {
  id: string;
  foregroundToken: string;
  backgroundToken: string;
  fontSizePx: number;
  fontWeight: number;
};

const THEMES: Theme[] = ['light', 'dark'];

const TOKEN_CONTRACTS: TokenContrastContract[] = [
  {
    id: 'body text on base',
    foregroundToken: '--sem-color-text-base',
    backgroundToken: '--sem-color-bg-base',
    fontSizePx: 16,
    fontWeight: 400,
  },
  {
    id: 'muted text on base',
    foregroundToken: '--sem-color-text-muted',
    backgroundToken: '--sem-color-bg-base',
    fontSizePx: 14,
    fontWeight: 400,
  },
  {
    id: 'kicker text on base',
    foregroundToken: '--sem-color-accent-strong',
    backgroundToken: '--sem-color-bg-base',
    fontSizePx: 12,
    fontWeight: 500,
  },
  {
    id: 'text on inset surface',
    foregroundToken: '--sem-color-text-base',
    backgroundToken: '--sem-color-bg-inset',
    fontSizePx: 14,
    fontWeight: 400,
  },
  {
    id: 'strong text on subtle surface',
    foregroundToken: '--sem-color-text-strong',
    backgroundToken: '--sem-color-bg-subtle',
    fontSizePx: 20,
    fontWeight: 600,
  },
];

test.describe('Token contrast contracts', () => {
  for (const theme of THEMES) {
    test(`semantic token contrast contracts pass in ${theme}`, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'Token contrast contracts run in Chromium only.');

      await page.addInitScript((themeValue: Theme) => {
        window.localStorage.setItem('theme', themeValue);
      }, theme);

      await page.goto('/', { waitUntil: 'networkidle' });

      const resolved = await page.evaluate((contracts: TokenContrastContract[]) => {
        const resolveCssColor = (declaration: string): string => {
          const el = document.createElement('span');
          el.style.color = declaration;
          el.style.position = 'absolute';
          el.style.left = '-9999px';
          document.body.appendChild(el);
          const color = getComputedStyle(el).color;
          el.remove();
          return color;
        };

        return contracts.map((contract) => ({
          ...contract,
          foreground: resolveCssColor(`var(${contract.foregroundToken})`),
          background: resolveCssColor(`var(${contract.backgroundToken})`),
        }));
      }, TOKEN_CONTRACTS);

      const failing = resolved.filter((contract) => {
        const fg = parseRgb(contract.foreground);
        const bg = parseRgb(contract.background);
        if (!fg || !bg) return false;
        return contrastRatio(fg, bg) < thresholdForText(contract.fontSizePx, contract.fontWeight);
      });

      expect(
        failing,
        `Token contrast contract failures in ${theme}:\n${failing
          .map((item) => {
            const fg = parseRgb(item.foreground);
            const bg = parseRgb(item.background);
            const ratio = fg && bg ? contrastRatio(fg, bg) : 0;
            const threshold = thresholdForText(item.fontSizePx, item.fontWeight);
            return `${item.id} (${item.foregroundToken} on ${item.backgroundToken}) ratio ${ratio.toFixed(2)} < ${threshold}`;
          })
          .join('\n')}`
      ).toEqual([]);
    });
  }
});
