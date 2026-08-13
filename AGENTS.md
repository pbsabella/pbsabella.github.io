# pbsabella.github.io

Personal portfolio that dogfoods its own design system. Every page must consume tokens from `src/styles/tokens.css` and components from `src/components/ui/`.

## Token Architecture

Four-layer token hierarchy defined in `src/styles/tokens.css`:

- **PR** (`--pr-*`) — raw primitives (scale values, no UI meaning)
- **BRAND** (`--brand-*`) — injection interface; brands fill these slots
- **SEM** (`--sem-*`) — usage-based semantic tokens, reads brand anchors
- **COMP** (`--comp-*`) — component-specific tokens (live in CSS Modules)

Cascade layers: `@layer primitives, brand, semantic`. Brands may **only** set `--brand-*` anchors — never `--sem-*` or `--pr-*` overrides. Semantic layer owns dark mode.

## Token Rules

**Never use raw values or primitives in component CSS:**

```css
/* ❌ Wrong */
color: #fff;
color: var(--pr-neutral-100);

/* ✅ Right */
color: var(--sem-text-default);
```

- Components consume **`--sem-`** tokens for UI meaning. Direct `--pr-` is allowed **only** for the stylelint whitelisted categories: `spacing`, `size`, `border-width`, `leading`, `tracking`, `duration`, `easing`, `weight`.
- Raw hex colors are banned in component CSS (stylelint `color-no-hex`).
- Before adding a token, try `oklch()` relative syntax to derive from an existing anchor.
- Every new semantic token requires both light and dark definitions (`[data-theme]` blocks).
- Use `--comp-` tokens only as scoped last-resort exceptions.
- Brands populate only `--brand-` slots — overriding `--sem-` or `--pr-` is prohibited.

**Theme:** `[data-theme="dark"]` on `<body>` · **Brand:** `[data-brand="brandName"]` on `<html>`

## Routing

Use `ROUTES` from `src/constants/routes.ts` — no magic strings.

## Hooks

Prefer existing hooks in `src/hooks/` before writing scroll, focus, or nav logic. Section navigation/anchors use `useActiveSection` / `useScrollToSection` (no global `SECTION_ANCHORS` constant).

## CSS Guardrails (enforced by lint)

- **Breakpoints:** only `421px, 768px, 900px, 1024px` are allowed in media queries
- **CSS Module class names** in `src/components/ui/` must start with the component name in lowerCamelCase (e.g. `Button.module.css` → all classes start with `button`)

## Engineering Rules

- Semantic HTML and accessibility are non-negotiable
- CSS Modules for component styles; global tokens stay in `tokens.css`

## Runtime Requirements

- **Node ≥ 24.15.0** (`.nvmrc` = `24`); npm 11. Older Node breaks the build.
- Vite 8 loads config natively — keep `vite.config.mts` (`.mts`, not `.ts`).

## Testing

See [TESTING_STRATEGY.md](TESTING_STRATEGY.md) for the full strategy and tool matrix.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run check` | Full build + quality + tests + perf |
| `npm run check:quality` | type-check + lint + contrast |
| `npm run check:tests` | unit + Playwright |
| `npm run type-check` | `tsc --noEmit` (TS 7 native `tsc`) |
| `npm run lint` | ESLint + Stylelint + custom CSS prefix/breakpoint checks |
| `npm test` | Vitest unit/integration |
| `npm run build` | Vite production build |
| `npm run pw:smoke` | Playwright smoke tests |

## Dependency Caveats (do not bump blindly)

- ESLint is pinned to 9.x — `eslint-plugin-react` and `eslint-plugin-jsx-a11y` crash on ESLint 10.
- TypeScript 7 runs as the native `tsc` binary via `@typescript/native`, while linting uses the TS 6 module (`typescript`) because `typescript-eslint` peer-caps below 7.
- `npm audit` has advisories via `@percy/cli` (`fast-xml-parser`, `image-size`) and `vercel`'s dependency tree (`path-to-regexp`, `@vercel/node`, etc.) with no safe upstream fix — do not override these.
