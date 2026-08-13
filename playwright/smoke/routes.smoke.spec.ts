import { expect, test, type ConsoleMessage, type Page, type Request, type Response, type TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { compositeBackground, contrastRatio, parseRgb } from '../helpers/contrast';

type GuardState = {
  consoleErrors: string[];
  requestFailures: string[];
  responseFailures: string[];
};

type Theme = 'light' | 'dark';
type Brand = 'portfolio' | 'fintech' | 'saas' | 'editorial' | 'neon';

const THEMES: Theme[] = ['light', 'dark'];
const BRANDS: Brand[] = ['portfolio', 'fintech', 'saas', 'editorial', 'neon'];

const ROUTES = [
  { name: 'home', path: '/' },
  { name: 'about', path: '/about' },
  { name: 'labs', path: '/labs' },
  { name: 'system core', path: '/labs/core' },
  { name: 'design system build notes', path: '/labs/design-system-build-notes' },
  { name: 'theming build notes', path: '/labs/theming-build-notes' },
  { name: 'yield-flow case study', path: '/labs/yield-flow-case-study' },
];

const isIgnorableRequestFailure = (failureText: string | null): boolean =>
  Boolean(failureText && failureText.includes('ERR_ABORTED'));

const isSameOriginRequest = (url: string): boolean => {
  if (!process.env.PLAYWRIGHT_BASE_URL) {
    return url.startsWith('http://127.0.0.1:4173');
  }
  return url.startsWith(process.env.PLAYWRIGHT_BASE_URL);
};

const setTheme = async (page: Page, theme: Theme) => {
  await page.addInitScript((themeValue: Theme) => {
    window.localStorage.setItem('theme', themeValue);
  }, theme);
};

const setBrand = async (page: Page, brand: Brand) => {
  await page.evaluate((brandValue: Brand) => {
    if (brandValue === 'portfolio') {
      document.documentElement.removeAttribute('data-brand');
    } else {
      document.documentElement.setAttribute('data-brand', brandValue);
    }
  }, brand);
};

const attachRuntimeGuards = (page: Page): GuardState => {
  const guardState: GuardState = {
    consoleErrors: [],
    requestFailures: [],
    responseFailures: [],
  };

  page.on('console', (message: ConsoleMessage) => {
    if (message.type() === 'error') {
      guardState.consoleErrors.push(message.text());
    }
  });

  page.on('requestfailed', (request: Request) => {
    const failureText = request.failure()?.errorText ?? null;
    if (isIgnorableRequestFailure(failureText)) return;
    guardState.requestFailures.push(`${request.method()} ${request.url()} :: ${failureText ?? 'Unknown failure'}`);
  });

  page.on('response', (response: Response) => {
    if (!isSameOriginRequest(response.url())) return;
    if (response.status() >= 400) {
      guardState.responseFailures.push(`${response.status()} ${response.url()}`);
    }
  });

  return guardState;
};

const assertKickerContrast = async (page: Page, routePath: string, theme: Theme, brand: Brand) => {
  if (routePath !== '/labs/design-system-build-notes') return;

  await page.locator('[class*="sectionKicker"]').first().waitFor({ state: 'visible' });

  const result = await page.evaluate(() => {
    const kicker = document.querySelector('[class*="sectionKicker"]') as HTMLElement | null;
    if (!kicker) return null;
    const backgrounds: string[] = [];
    let cur: HTMLElement | null = kicker;
    while (cur) {
      backgrounds.push(getComputedStyle(cur).backgroundColor);
      cur = cur.parentElement;
    }
    return { color: getComputedStyle(kicker).color, backgrounds };
  });

  if (!result) return;
  const fg = parseRgb(result.color);
  if (!fg) return;
  const bg = compositeBackground(result.backgrounds);
  const ratio = contrastRatio(fg, bg);

  expect(
    ratio,
    `Build notes kicker contrast on ${theme} (${brand}): ${ratio.toFixed(2)} < 4.5`
  ).toBeGreaterThanOrEqual(4.5);
};

const assertA11ySmoke = async (
  page: Page,
  routePath: string,
  theme: Theme,
  brand: Brand,
  testInfo: TestInfo
) => {
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('navigation', { name: /main menu/i })).toBeVisible();

  const axeResults = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .exclude('[data-axe-skip]')
    .analyze();

  // NOTE: We keep a narrow suppression path for axe "incomplete" color-contrast items.
  // These are not violations, but unresolved checks caused by layered pseudo-element backgrounds.
  // Revisit this filter after background-layer simplification or when axe/browser handling improves.
  const incompleteContrast = axeResults.incomplete.filter((issue) => issue.id === 'color-contrast');
  const actionableIncompleteContrast = incompleteContrast
    .map((issue) => ({
      ...issue,
      nodes: issue.nodes.filter((node) => {
        // NOTE: This excludes only "pseudoContent" cases tied to pageWrap background layers.
        // It is intentionally scoped; do not broaden without a failing example and manual verification.
        const isPseudoBackgroundUnknown = node.any.some((check) => {
          const messageKey = (check.data as { messageKey?: string } | undefined)?.messageKey;
          const isPseudoContent = messageKey === 'pseudoContent';
          const relatedToPageWrap = (check.relatedNodes ?? []).some((relatedNode) => {
            const byTarget = relatedNode.target.some((selector) => selector.includes('pageWrap'));
            const byHtml = relatedNode.html.includes('pageWrap');
            return byTarget || byHtml;
          });
          return isPseudoContent && relatedToPageWrap;
        });

        return !isPseudoBackgroundUnknown;
      }),
    }))
    .filter((issue) => issue.nodes.length > 0);

  if (actionableIncompleteContrast.length > 0) {
    const details = actionableIncompleteContrast
      .map((issue) => `${issue.id}: ${issue.help} (${issue.nodes.length} node(s))`)
      .join('\n');
    testInfo.annotations.push({
      type: 'a11y-incomplete',
      description: `Axe incomplete color-contrast on ${routePath} (${theme}, ${brand})\n${details}`,
    });
  }

  expect(
    axeResults.violations,
    `Axe violations on ${routePath} (${theme}, ${brand}):\n${axeResults.violations
      .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`)
      .join('\n')}`
  ).toEqual([]);

  await assertKickerContrast(page, routePath, theme, brand);
};

test.describe('Cross-browser smoke checks', () => {
  // Vercel Analytics and Speed Insights inject <script> tags pointing to /_vercel/* paths.
  // These are served by Vercel's infrastructure on real deployments but return 404 from the
  // Vite preview server, generating console errors that would fail the guard assertions.
  test.beforeEach(async ({ page }) => {
    await page.route('**/_vercel/**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
    );
  });

  for (const route of ROUTES) {
    for (const theme of THEMES) {
      for (const brand of BRANDS) {
        test(`sanity on ${route.name} (${theme}, ${brand})`, async ({ page, browserName }, testInfo) => {
          // Brand differences are CSS-only and covered by the full matrix on Chromium
          // (axe + contrast) plus the contrast sweep. Non-Chromium browsers run one brand.
          test.skip(browserName !== 'chromium' && brand !== 'portfolio', 'Reduced brand matrix on non-Chromium browsers');

          await setTheme(page, theme);
          const guardState = attachRuntimeGuards(page);

          await page.goto(route.path, { waitUntil: 'networkidle' });
          await expect(page).toHaveURL(new RegExp(`${route.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
          await expect(page.locator('h1').first()).toBeVisible();

          await setBrand(page, brand);

          if (browserName === 'chromium') {
            await assertA11ySmoke(page, route.path, theme, brand, testInfo);
          }

          expect(
            guardState.consoleErrors,
            `Console errors detected on ${route.path} (${theme}, ${brand}):\n${guardState.consoleErrors.join('\n')}`
          ).toEqual([]);
          expect(
            guardState.requestFailures,
            `Failed requests detected on ${route.path} (${theme}, ${brand}):\n${guardState.requestFailures.join('\n')}`
          ).toEqual([]);
          expect(
            guardState.responseFailures,
            `HTTP >= 400 responses detected on ${route.path} (${theme}, ${brand}):\n${guardState.responseFailures.join('\n')}`
          ).toEqual([]);
        });
      }
    }
  }
});
