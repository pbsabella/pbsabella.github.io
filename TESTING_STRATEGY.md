# 🧪 Testing Strategy

**For quick reference and scripts:** See [README.md](README.md#testing-strategy)

This document provides detailed testing philosophy and examples.

---

## 🏗 The Testing Pyramid

The strategy is built on the **Testing Trophy** model, prioritizing integration over isolation to ensure high confidence with maintainable test suites.

### Layer 1: Static Analysis (TypeScript & ESLint)

- **Goal:** Catch type mismatches, code quality issues before runtime
- **Tools:** TypeScript strict mode, ESLint, Stylelint
- **Requirement:** `npm run type-check && npm run lint` must pass
- **Scope:** 100% of codebase

### Layer 2: Unit & Integration Tests (Vitest + React Testing Library)

- **Goal:** Verify business logic, hooks, and state transitions
- **Tools:** Vitest (runner), @testing-library/react (DOM utilities)
- **Mandatory coverage:**
  - Custom Hooks (`src/hooks/**/*.{test,spec}.{ts,tsx}`)
  - Context Providers (`src/context/**/*.{test,spec}.{ts,tsx}`)
  - Complex UI components with state
- **Command:** `npm run test` (single run) or `npm run test:watch` (development)
- **Speed:** ~18s for full suite (jsdom, transform-heavy)

### Layer 3: End-to-End Tests (Playwright)

- **Goal:** Validate critical user workflows in a real browser
- **Tools:** Playwright (`@playwright/test`)
- **Coverage:** Navigation, theme persistence, focus management
- **Command:** `npm run pw:test` (full suite) or `npm run pw:headed` (interactive debugging)
- **Focus:** Only test behavior that requires user interaction

### Layer 4: Visual Regression (Percy)

- **Goal:** Prevent CSS regressions across device sizes
- **Tools:** Percy (via `@percy/playwright`)
- **Coverage:** Snapshots in `playwright/smoke/percy.snapshots.spec.ts`
- **Viewports:** Mobile (375px), Tablet (768px), Desktop (1280px)
- **Command:**
  - `npm run percy:test` (build + test)
  - `npm run percy:baseline` (update baseline on production)

### Layer 5: Performance (Lighthouse CLI)

- **Goal:** Track and enforce performance, accessibility, SEO scores
- **Tools:** Lighthouse CLI (multi-route runner)
- **Thresholds:** Performance ≥0.90 (warn), Accessibility = 1.0 (fail), Best Practices/SEO ≥0.90 (fail)
- **Command:** `npm run lighthouse` (uses `npm run preview` under the hood)
- **Quick check:** `npm run lighthouse:quick` (1 run per route)

### Layer 6: Cross-Browser Smoke (Playwright)

- **Goal:** Catch runtime issues Vitest/Lighthouse may miss across browser engines
- **Tools:** Playwright (Chromium, Firefox, WebKit)
- **Coverage:** Route load sanity, console errors, failed requests, accessibility checks across light/dark + brand variants, and semantic token contrast contracts
- **Note:** A narrow filter excludes only `axe` `incomplete` color-contrast nodes tied to pseudo-content/page-wrap layering; hard failures still come from axe violations + explicit contrast assertions
- **Command:**
  - `npm run pw:install` (first-time browser install)
  - `npm run pw:smoke` (cross-browser smoke suite)
  - `npm run pw:test` (full Playwright suite)

### Layer 7: Contrast Sweep (Automated)

- **Goal:** Independently verify text contrast via rendered pixel sampling + alpha compositing across route/theme/brand combinations
- **Tool:** `playwright/helpers/contrast.ts` + `playwright/smoke/contrast.smoke.spec.ts`
- **Command:** runs as part of `npm run pw:test`; CI gate in `jekyll.yml`
- **Role:** Replaces the old manual audit script — deterministic and run in every pipeline, not just locally

---

## ⚖️ Test Inclusion Criteria

To maintain velocity, apply this decision matrix:

| Component Type        | Test Method          | Why                                |
| :-------------------- | :------------------- | :--------------------------------- |
| **Pure logic/utils**  | Unit (Vitest)        | Fast, isolated, deterministic      |
| **Context/state**     | Integration (Vitest) | Verify provider logic              |
| **Static layouts**    | Visual (Percy)       | Catches unintended shifts          |
| **User interactions** | E2E (Playwright)  | Only behavior needs manual testing |
| **Cross-browser runtime** | Smoke (Playwright) | Catches engine-specific regressions |
| **Contrast verification** | Contrast sweep | Deterministic pixel-level check in CI |
| **Third-party libs**  | Skip                 | Assume stable, trust maintainers   |
| **Accessibility**     | Lighthouse CLI       | Automated a11y checks via axe      |

---

## 🚦 CI/CD Pipeline

### Main Workflow: `jekyll.yml`

Runs on push to `master` or pull requests. Deploys only after all stages pass.

**Quality Checks** (parallel) → **Build** → **Server-Based Tests** (parallel) → **Deploy**

- Type checking, unit tests, linting
- Lighthouse performance audits
- Playwright suite: smoke (Chromium, Firefox, WebKit), interaction E2E, a11y, contrast sweep
- Percy visual regression: CI runs it only via manual `workflow_dispatch` with the `upload_percy_snapshots` flag (or a `/percy` PR comment — not path-triggered)

### Deploy Workflow: `deploy-vercel.yml`

Runs after `jekyll.yml` succeeds on `master`, deploys the prebuilt output to Vercel production.

### Security: `codeql.yml`

- CodeQL static analysis (JavaScript/TypeScript, Actions)
- Runs weekly + on push/PR (non-blocking)

---

## 📋 What to Test: Decision Guide

### ✅ DO TEST

- Navigation flows and routing
- Theme toggle persistence (state management)
- Focus management (side nav focus trap)
- Form submissions and validation
- Custom hooks
- Context providers
- Critical user journeys

### ❌ DON'T TEST

- Third-party library behavior (Percy is enough for visual)
- Styling details (Lighthouse CLI + Percy handle this)
- Heading hierarchy (ESLint + Lighthouse handle this)
- Link text/labels (ESLint a11y plugin handles this)
- Built-in React/browser APIs

---

## 🔍 Accessibility Testing

Accessibility is verified at multiple layers:

| Layer           | Tool              | Check                                   |
| --------------- | ----------------- | --------------------------------------- |
| **Static**      | ESLint (jsx-a11y) | Missing alt text, bad ARIA, semantics   |
| **Interactive** | Playwright E2E    | Keyboard navigation, focus trapping     |
| **Audit**       | Lighthouse CLI    | Color contrast, WCAG violations via axe |
| **Smoke**       | Playwright        | Missing accessible names + landmark sanity |
| **Contrast**    | Contrast sweep    | Deterministic route/theme contrast verification |
| **Visual**      | Percy             | Layout breaks that hurt readability     |

---

## 📚 Test Examples

### Unit Test (Hook)

```typescript
// src/hooks/__tests__/useHeaderScroll.test.ts
it('should return header classes based on scroll position', () => {
  const { result } = renderHook(() => useHeaderScroll());
  expect(result.current.headerClass).toBe('');
});
```

### E2E Test (Interaction)

```typescript
// playwright/smoke/interactions.smoke.spec.ts
test('should trap focus in mobile side nav', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.getByRole('button', { name: /open mobile menu/i }).click();
  await expect(page.getByRole('button', { name: /close mobile menu/i })).toBeFocused();
});
```

### Visual Test (Percy)

```typescript
// playwright/smoke/percy.snapshots.spec.ts
await percySnapshot(page, 'Homepage', { widths: [375, 768, 1280] });
```

---

## ❓ FAQ

**Q: Why skip unit tests for layout components?**
A: Percy visual tests catch 90% of issues with less maintenance. Unit tests for layout are brittle.

**Q: When should I use `npm run pw:headed` vs `npm run pw:test`?**
A: Use `pw:headed` for interactive debugging. Use `pw:test` for final verification before pushing and in CI.

**Q: Do I need to update Percy baseline after every styling change?**
A: Only after intentional design changes. Use `npm run percy:baseline` and commit on master.

**Q: What if Lighthouse fails?**
A: Check the CLI output in `lighthouse-reports/*.json`. Performance warnings won’t fail the build, but accessibility/best-practices/SEO errors will. Run `npm run lighthouse` locally to debug.
