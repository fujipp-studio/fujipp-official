# Fujipp frontend

Vue 3 + TypeScript application built with Vite and Bun. Vue Router owns navigation,
Pinia holds session/theme state, and Tailwind CSS v4 consumes the shared design tokens.

## Run locally

Use the Bun version pinned in `.github/workflows/frontend-cd.yml` (currently 1.3.14).

```sh
bun install --frozen-lockfile
cp .env.example .env.local
bun run dev
```

Configure the public Supabase URL/key, Backend URL, Turnstile site key, and site URL
in `.env.local`. Never place private service keys in `VITE_*` variables or commit
real environment files. The normal app needs the Backend and Supabase for signed-in
features; public pages can render without a session.

## Source structure

```text
src/
  features/
    auth/api.ts                  Account API and current-user types
    admin/api/                   Users, bots, packages, runtime administration
    bots/
      api.ts, runtime-api.ts     Bot/license and runtime endpoints
      components/                Config fields, Embed and Components V2 editors
      composables/               Shared settings data and editor controllers
      config/                    Feature-provided field/message descriptions
      models/                    Presentation model helpers
      styles/                    Styles scoped to the feature root
      views/                     Routed pages and persistent settings shell
    store/, topup/, work/        Feature-owned API contracts and UI
  shared/
    api/                         Transport, visible-page collections and visibility polling
    layout/navbar/               Navbar, user menu, mobile navigation
    ui/                          Reusable controls and request-error feedback
  router/                        Lazy routes, nested layouts, authentication/role guards
  stores/                        Shared authentication and theme state
  i18n/locales/{en,th}/           Translation namespaces
  styles/                        Semantic colors, typography, spacing and layout tokens
  __tests__/                     Unit/integration tests and synthetic fixture data
```

`services/seo.ts` remains the document metadata adapter. Feature API consumers import
from the owning feature; there is no all-features Backend barrel.

## Adding or changing a feature

Read [the feature map](ci/feature-map.json) and
[CI/deploy guidance](scripts/ci-affected.README.md) first. Keep source ownership,
routes, dependency relationships and test coverage current in the map so AI and
CI use the same impact information. See [frontend agent instructions](AGENTS.md).

- Keep endpoint paths, DTOs and domain behavior with their feature. Use the shared
  transport for headers, response handling and bounded requests. Do not call an API
  directly from a presentational component.
- Let routed views coordinate focused components and composables. Use local state
  for a single view, provide/inject for a persistent route flow, and Pinia only for
  shared client state such as session/theme. Use feature-owned Vue Query options for
  shared API reads, with one QueryClient per app. Never put editable secret values
  into persistent storage.
- The bot settings shell provides one `useBotSettingsData` instance to its children.
  Loads share an in-flight promise, polls run sequentially every three seconds after
  completion, hidden documents pause polling, and disposed/stale responses cannot
  replace current data. Children update this shared state after successful mutations.
- Settings load and poll `GET /api/v2/bots/{botId}`, which checks ownership on the
  Backend. The My Bot dashboard uses the same visibility-aware polling scheduler;
  requests never overlap within a poll flow and stop when the scope is disposed.
- Work loads the catalog in 100-item cursor pages, then filters and reveals cards locally.
  Work catalog/details and Store catalog stay fresh for five minutes; GitHub activity
  for ten minutes and the donation campaign for 30 seconds. Inactive queries are removed
  after 15 minutes. Home warms Work/GitHub after load during idle time; navigation intent
  prefetches likely destinations. Work editor exit and successful donations invalidate
  the affected queries. Bot reads are keyed by account and cleared on account changes;
  status polling stays visibility-aware. Runtime capacity is checked on entry and again
  before purchase. Purchase requests retain their explicit idempotency/retry flow.
- Admin users and wallet history load 50 rows at a time through
  the existing scroll surface. Wallet v2 returns current balance and cursor metadata
  in one contract. Complete inventories and selectors still aggregate cursor pages.
- Session bootstrap stays in the shared auth store; impersonation controls load
  on demand. Backend API transport installs the impersonation boundary
  only when this mode is opened, while tracking pending requests from initial load.
- Guests can open My Bot from Desktop and Mobile navigation and browse the dashboard
  and Store catalog. Add bot, purchase, and Top up actions open the existing Sign in /
  Sign up dialog. Guest dashboards do not fetch account inventories or poll bots;
  bot settings, wallet pages, and all account mutations still require a session.
- Bot settings **Money** (`/my-bot/:botId/settings/money`, plus the Admin equivalent)
  uses one Wallet per Discord customer per bot, with provider-filtered TrueMoney/SlipOK
  history and read-only review statuses. Lists load by cursor only for the active tab;
  stale bot/account requests are aborted. See [Wallet top-up](../docs/wallet-topup.md#bot-settings--money)
  and the `bot-money` feature scope for its API and coverage.
- `useFeatureSettings` handles configuration loading/saving and field conversion;
  `usePresentationEditor` handles message edits. Their typed context lives only within
  the feature editor tree. The editor CSS is nested under `.feature-settings` so it
  applies to extracted children without leaking to other pages.
- Admin Users can start a 15-minute impersonation session for an active non-admin
  account. The global banner returns to the administrator; a full reload also
  returns to the real account. Identity switches abort pending API reads/writes,
  clear account caches, and remount routed views. See [Authentication API](../docs/auth-api.md#administrator-impersonation).
- Admin pages are children of the persistent Admin layout. Add a lazy child route
  with `adminSection` metadata instead of another manual component switch.
- Add UI copy to matching EN/TH namespaces and register new route namespaces in
  `i18n/index.ts`. The router loads required copy before rendering, and language changes
  prepare both selected-language messages and English fallbacks before switching.
  Feature-specific overrides for labels
  supplied by the Backend are kept in `bots/config/feature-editor.ts`.
- Use Semantic color tokens and shared spacing/radius/layout tokens. Keep mobile as
  the default and use `tablet`, `desktop`, `wide`. Preserve keyboard focus and
  reduced-motion support. Run `check:tokens` to catch nonexistent Semantic references.

Price Reader 3.1.0 adds separate single-item/bundle tables for standard and Nitro
prices, with an owner-selected mode and Gemini classification. Pricing, AI tests
and result design load their controls on demand. Channel settings render only
while their category is active; status-message controls load on first use.
Each screen's bundle profile includes its required asynchronous controls.
The guard reports exact byte overages as well as rounded sizes. Check a build
with CI's public `VITE_*` configuration or synthetic equivalents because these
values can change bundled code and compression. See [Price Reader](../docs/price-reader.md).

## Verification

```sh
bun run type-check
bun run test:unit --run
bun run lint
bun run check:tokens
bun run build
bun run performance:bundle
```

Lint applies fixes; review its diff. Unit/integration tests cover session refresh and
logout races, route roles, API cancellation/errors, shared bot requests and stale
responses, configuration serialization, secrets and failed saves, plus the existing
wallet, authentication UI, inventory and presentation tests.
They also check sequential/hidden-tab polling, stale page cancellation, lazy translation
loading, and internal-link keyboard/modifier/disabled behavior.

For deterministic browser tests without a real account or Backend:

```sh
bunx playwright install chromium
bun run test:smoke
```

The smoke suite runs Chromium at Desktop and Mobile sizes. It covers role guards,
Admin navigation/account edits, checkout retry idempotency, configuration/message
saving, load-error retry, navigation and Light/Dark themes. CI runs this suite.
It also checks Home-to-Work navigation without a document reload, Work Load more/filter
behavior, and scroll-driven Admin users and wallet history pagination.

To inspect the same synthetic UI manually:

```sh
bun run dev:smoke
```

Open `http://127.0.0.1:5176/admin` or
`http://127.0.0.1:5176/my-bot/fixture-bot/settings/packages/fixture-license`.
The fixture bootstrap defaults to a fake Admin; append `?role=USER` or `?role=GUEST`
to check access behavior. This separate Vite config serves only on loopback and is
not used by production builds. It does not call Supabase, process payments, or write
real user data. Browser smoke tests do **not** replace the real local email-auth E2E
suite documented in [e2e/README.md](e2e/README.md).

Before committing UI changes, also inspect the affected Desktop/Mobile pages in
Light/Dark and capture screenshots. Automated smoke assertions do not measure
pixel-level visual parity, contrast, or screen-reader usability.

## Resume

`/resume` reads the published PDF on Desktop and Mobile. `/resume.pdf` downloads
that same active file. Administrators use `/admin/resume` to preview, upload and
publish versions; Software Engineer is the initial choice among the six supplied
variants. See [Resume](../docs/resume.md) for API, storage and first-release order.

## Production and performance

Vue, Vue Router, Pinia and Vue I18n already belong to the initial shell. Production
builds group them into one framework chunk to improve compression and keep the
existing per-route budgets as session features grow. The auth dialog and impersonation
modules remain asynchronous; the bundle guard still counts the full session SDK
for authenticated routes.

The normal `bun run build` uses `index.html`; it does not include the fixture entry
or fixture middleware. Keep SPA history fallback enabled (`public/.htaccess`).

`bun run performance` performs the optional performance build and bundle budget
check. CI also runs the budget check against the normal build. Initial JS must stay at
or below 180 KiB gzip and CSS at or below 50 KiB gzip. Route JS limits are Home 150,
Work 160, My Bot 230, Feature config 250 and Presentation editor 260 KiB gzip; each
includes both languages, required async components and the session SDK where needed.
Bot settings load the compact `botRuntime` namespace for their shared status and
control labels; the complete `myBots` inventory and guest copy loads only on the
Dashboard. Bundle profiles include both languages of the namespaces each screen uses.
The check also keeps the Auth dialog out of the initial bundle. Images, fonts, API
payloads and browser responsiveness need separate measurement.

Original artwork that is no longer served lives in `artwork/archive/`; it is retained
for editing without being copied into `dist/`. See the measured baseline and outcome
in [the frontend performance audit](../docs/frontend-performance-audit.md).

Release the Backend endpoints before this Frontend: `/api/v2/works/overview`,
`/api/v2/bots/{botId}`, and wallet-history v2 metadata. No database migration is needed.

Production hosting should serve hashed `/assets/*` with
`Cache-Control: public, max-age=31536000, immutable`, `index.html` with
`Cache-Control: no-cache`, and enable Brotli/gzip. These headers belong to the web
server/CDN; the current deployment uploads static files over FTPS.

Feature health is available in bot Packages settings for owners and admins, with
diagnostics, configuration links and validated startup retry. See
[Feature health](../docs/feature-health.md) for recovery limits and coverage.

Price Reader 3.2 adds ten count-specific tables, sender confirmation for unclear
counts, and a separate TH/EN bot response setting. Counted helpers, pricing and
confirmation controls load only for the counted version. Each screen and the
remaining OCR test flow keep explicit bundle coverage within the existing limits.
See [Price Reader 3.2](../docs/price-reader.md#version-32-counted-bundles-and-thaienglish-replies).


Price Reader 3.2 Status messages includes editable Both-mode Discord/shop formats
and missing-image-price wording, with a live preview and individual automatic resets.
The confirmed full standard-message reset is grouped there as well. Per-image
layout and wrapping remain in Result text; formats never alter numeric matching.


Price Reader Quote options selects AUTO/standard/Nitro/Both independently from
SHOP/GIFT/BOTH output and edits optional Gift amounts on the existing ten tables.
Counted validation and processing samples load first; quote helpers load when a
quote or result preview is requested. Wallet and Robux editor copy load only for their own licenses.
All required providers remain included in their corresponding bundle profiles.

About's technology section groups the existing tools into three concentric orbits.
Adjacent rings rotate in opposite directions while logos stay upright. Hovering or
focusing a logo pauses the rings; the explicit pause/resume button works independently.
Reduced-motion preferences render a static diagram. The shared animation visibility
helper pauses all transforms offscreen and in hidden tabs. Logos expose their tool
names to keyboard and screen-reader users, with the selected name shown below the
orbits. The About browser coverage in `frontend.smoke.spec.ts` checks motion controls,
visibility, opposing rotations and the Desktop/Mobile Light/Dark layouts.

About's profile gallery uses 20 optimized WebP images under
`public/images/about/gallery/`, listed in the feature's `config/profile-photos.ts`.
The portrait uses a centered card deck: the active card is largest, and three
progressively smaller cards remain visible on each side. Changing photos transforms
each complete card, including its image, border and shadow. Clicking or tapping an
exposed card brings that specific photo to the center. Swipes and arrow keys also
navigate the deck; dragging does not trigger a second click selection.
Photos advance every five seconds while visible and pause on
hover/focus; Space pauses or resumes playback. The gallery has no visible control
bar, counter or thumbnail strip. Reduced motion disables automatic advancement
and card transitions. Progressive loading keeps the first portrait eager and
warms adjacent cards as needed; tall photos and illustrations retain their full framing.
