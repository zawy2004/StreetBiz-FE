<div align="center">

# StreetBiz Web

**React web client for StreetBiz, the sidewalk-vendor management and marketplace platform for the wards of Đà Nẵng.**

[![CI](https://github.com/zawy2004/StreetBiz-FE/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/zawy2004/StreetBiz-FE/actions/workflows/ci.yml)
[![E2E](https://github.com/zawy2004/StreetBiz-FE/actions/workflows/e2e.yml/badge.svg?branch=develop)](https://github.com/zawy2004/StreetBiz-FE/actions/workflows/e2e.yml)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?logo=tailwindcss&logoColor=white)
![Vercel](https://img.shields.io/badge/Hosted_on-Vercel-000000?logo=vercel&logoColor=white)

[Live site](https://www.streetbiz.id.vn) · [Backend repo](https://github.com/zawy2004/StreetBiz-BE) · [Mobile app repo](https://github.com/zawy2004/StreetBiz-App)

</div>

---

## Contents

- [Overview](#overview)
- [Features by role](#features-by-role)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Scripts and quality checks](#scripts-and-quality-checks)
- [End-to-end journeys](#end-to-end-journeys)
- [Project structure](#project-structure)
- [Routing and access control](#routing-and-access-control)
- [Design system](#design-system)
- [Deployment](#deployment)
- [Install and offline permit (PWA)](#install-and-offline-permit-pwa)
- [Documentation](#documentation)

## Overview

StreetBiz Web is a single-page app for desktop and mobile browsers. It covers every role
in StreetBiz, each with its own route tree and navigation: a bottom tab bar on phones and a
sidebar from 1024 px up, in a light and a dark theme. It talks to [StreetBiz-BE](https://github.com/zawy2004/StreetBiz-BE)
over REST and SignalR. A built-in mock layer also lets the whole app run without a backend
for demos.

## Features by role

| Role | Screens |
| --- | --- |
| **Guest and customer** | Vendor map, permit and food-safety check by QR, public vendor profiles, storefronts and menus, cart and checkout, order tracking, ratings and reports, AI assistant, chat with vendors |
| **Vendor** | Household business registration with its documents and VNPT eKYC, the slot map by street, slot proposals, rentals and renewals, fees and invoices, digital permit and price board, the food-safety (ATTP) dossier and prefilled application form, storefront and menu, incoming orders, payout accounts, household tax |
| **Ward authority** | Registration review queue, slots and pricing zones with street segments and areas on the map, slot tenancy, slot transfers, fee schedules and collection reports, patrol, violations and penalties paid to the State Treasury, food safety |
| **Platform administrator** | Food categories, content moderation, order complaints, accounts, platform dashboard and report export |

All users also get sign-in with a password or an SMS OTP, password reset, email verification,
session management and notifications.

## Tech stack

| Concern | Choice |
| --- | --- |
| Framework | React 19, Vite 8, TypeScript 6 strict (`noUncheckedIndexedAccess`) |
| Routing | React Router 7, role-scoped route trees |
| Server state | TanStack Query 5, Axios |
| Client state | Zustand (session, cart, mock data) |
| Forms | React Hook Form and Zod 4 |
| Real time | `@microsoft/signalr` with polling fallback |
| UI | Tailwind CSS 3, design tokens in `src/theme/`, React Icons, Motion, dnd-kit |
| Maps and QR | Goong Maps (`@goongmaps/goong-map-react`) with Esri tiles as the fallback, `qrcode.react`, `jsqr` |
| Content | React Markdown with GFM for assistant replies |
| Quality | Vitest, React Testing Library, axe-core, Playwright, ESLint, Prettier |

## Getting started

### Prerequisites

- Node.js 22 (the version CI uses) and npm
- For live mode: StreetBiz-BE running locally (see its README)

### Install and run

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Open `http://localhost:5173`.

### Live mode (default)

With `VITE_USE_MOCK_API=false` the app calls the API at `VITE_API_BASE_URL`. Start the backend
first:

```powershell
cd ..\StreetBiz-BE
dotnet run --project src/StreetBiz.API --launch-profile https
```

Sign in with a demo account from the backend seed (password `Password123!`):

| Role | Phone |
| --- | --- |
| Platform administrator | `0900000001` |
| Ward authority | `0983000001` |
| Vendor | `0905000101` |
| Customer | `0905000201` |

> [!NOTE]
> The site's origin must be listed in the backend's `Cors:AllowedOrigins`. Passwords need at
> least 8 characters with upper case, lower case, a digit and a symbol (BR-59).

### Mock mode (no backend)

Set `VITE_USE_MOCK_API=true`. Screens then read and write the in-memory store in `src/mocks/`.
Demo accounts in this mode are `0905000001` to `0905000005` with password `123456`, and the OTP
is always `123456`. In development a role switcher on the sign-in screen jumps straight into
any role.

## Environment variables

Copy `.env.example` to `.env`. Never commit `.env`.

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | API base URL, for example `https://localhost:7147/api`. A build fails without it unless mock mode is on |
| `VITE_USE_MOCK_API` | `true` runs on the mock layer with no backend |
| `VITE_APP_ENV` | `development` shows demo shortcuts. Defaults to the build mode, so a production build is `production` |
| `VITE_ENABLE_AI_COMPLIANCE` | AI suggestion cards |
| `VITE_ENABLE_CHATBOT` | The assistant. On unless set to `false` |
| `VITE_ENABLE_PHASE_2` | Marketplace screens (storefront, menu, cart, checkout) |
| `VITE_ENABLE_PUSH_NOTIFICATIONS` | Browser push notifications |
| `VITE_ENABLE_VOICE_REGISTRATION` | Voice-guided business registration. Off by default |
| `VITE_ENABLE_PAYMENT_SANDBOX` | Sandbox payment buttons, for test environments only |
| `VITE_GOONG_MAPTILES_KEY` | Goong **Maptiles** key (optional). Without it the maps fall back to Esri tiles |
| `VITE_CARTO_API_KEY` | Legacy. No screen reads it any more |
| `VITE_CITY_FEEDBACK_PHONE`, `VITE_CITY_FEEDBACK_URL` | Đà Nẵng's 1022 citizen feedback channel, linked from the public QR page |

> [!CAUTION]
> Every `VITE_*` value ends up in the browser bundle. Never put passwords, tokens, OTP secrets,
> payment or provider keys in them.

## Scripts and quality checks

| Script | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, no output |
| `npm test` | Vitest, run once |
| `npm run test:watch` | Vitest in watch mode |
| `npm run e2e` | Playwright journeys against a running API |
| `npm run e2e:report` | Open the last Playwright report |

Before opening a pull request, run:

```powershell
npm run lint; npm run typecheck; npm test; npm run build
```

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs the same four steps on every
pull request.

## End-to-end journeys

Vitest checks one screen at a time against mocked APIs. The Playwright journeys in [e2e/](e2e/) run
the real web app against a real StreetBiz-BE and SQL Server: vendor onboarding, slot rental,
order pickup, sessions across tabs, concurrent ward decisions and email notifications.
[.github/workflows/e2e.yml](.github/workflows/e2e.yml) builds the whole stack and runs them on every
pull request. [e2e/README.md](e2e/README.md) explains how to run them on your machine.

## Project structure

```text
src/
├── main.tsx · App.tsx · router.tsx   Entry point and the full route tree
├── layouts/        RoleShell: role guard and responsive navigation
├── features/       One folder per capability (screens, API calls, local state)
├── components/     Shared UI: common, forms, layout, status, feedback
├── core/           API client, auth guards, permissions, env config, routing, errors
├── services/       Adapters: camera, map, notification, payment, QR, realtime, upload
├── mocks/          In-memory backend for mock mode
├── store/          Global Zustand stores (auth session, theme)
├── providers/      App providers (React Query)
├── hooks/          Shared hooks (breakpoint, countdown, polling, ...)
├── theme/          Colour, type and spacing tokens
├── types/          Shared types
└── utils/          Pure helpers

tests/              Vitest
├── components/  ├── features/  ├── navigation/
├── a11y/        ├── utils/     ├── build/
└── e2e/            Scripts that smoke-test a live API

e2e/                Playwright journeys (tests, fixtures, support)
```

## Routing and access control

| Prefix | Who can enter |
| --- | --- |
| `/customer` | Customers, and guests for public pages |
| `/vendor` | Vendors |
| `/ward` | Ward authorities |
| `/platform` | Platform administrators |
| `/auth`, `/account` | Shared sign-in and account pages |
| `/q/:token` | Anyone: the public permit check behind a printed QR code |
| `/legal` | Anyone: terms, privacy, slot rules and the legal basis |

`RoleShell` wraps each tree with `RoleGuard`, so a signed-in account can only reach its own
role's routes. The real path tree is [src/router.tsx](src/router.tsx). The role matrix is in
[docs/role-permission-matrix.md](docs/role-permission-matrix.md).

## Design system

The "Phố Việt Đương Đại" palette lives in `src/theme/`. Every colour resolves through a CSS custom
property defined in [src/index.css](src/index.css), once for the light theme and once for the dark
one, and the same tokens feed `tailwind.config.ts`, so the CSS and the TypeScript tokens never drift.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| Primary | `#B53F08` | `#FF8A4C` | Main actions |
| Brand | `#FF6A1F` | `#FF7A33` | Large marks, never small text |
| Secondary | `#FFB703` | `#FFC233` | Advisory and pending states |
| Tertiary | `#0A743D` | `#4ED18A` | Approved and verified states |
| Indigo | `#0A5FA8` | `#7DB6F5` | Civic actions and selected states |

| Font | Use |
| --- | --- |
| Be Vietnam Pro | Interface text |
| Archivo | Display headings, money and codes |
| Newsreader | Editorial text |

Screens follow a few rules: one primary action per screen, four status tones (ok, pending,
danger, neutral), and no raw coordinates or legal citations shown to the user.

## Deployment

The site is deployed on **Vercel** from this repository and served at
[www.streetbiz.id.vn](https://www.streetbiz.id.vn). [vercel.json](vercel.json) sets the Vite build,
the SPA rewrite, the security headers and long-lived caching for hashed `/assets`. The API and
database run on a VPS (see the backend's [docs/deploy-vps.md](https://github.com/zawy2004/StreetBiz-BE/blob/develop/docs/deploy-vps.md)).

| Branch | What Vercel does |
| --- | --- |
| `develop` | **Production.** Every merge goes live on the public site |
| Pull requests and other branches | A preview deployment with its own URL |
| `main` | The release record, kept in step with `develop` by a release pull request |

> [!IMPORTANT]
> Merging into `develop` publishes to production. Release the API first when a change needs a new
> endpoint or field, and merge here only after its `/health` is green.

Set these in *Vercel → Settings → Environment Variables*, then redeploy, because `VITE_*` values
are baked in at build time:

| Variable | Value |
| --- | --- |
| `VITE_API_BASE_URL` | `https://<api-domain>/api`. Must be HTTPS: the build refuses localhost or plain HTTP on Vercel |
| `VITE_APP_ENV` | `production` |
| `VITE_GOONG_MAPTILES_KEY` | Optional |

The API must allow the site's origin (`Cors__AllowedOrigins__N` in the VPS `api.env`).
`Permit__PublicScanBaseUrl` must point at the same domain so printed QR codes open this site.

## Install and offline permit (PWA)

StreetBiz can be added to the home screen ([manifest.webmanifest](public/manifest.webmanifest),
icons in `public/icons`). A small service worker ([public/sw.js](public/sw.js), registered in
production builds only by `src/core/pwa/register-sw.ts`) lets the app open with no signal:

- the page shell is **network-first**, so a connection always gets the newest deploy;
- the hashed files under `/assets/` are **cache-first**;
- nothing else is touched: no API response is ever cached by the worker.

The vendor's digital permit is kept by the app itself (`src/core/pwa/permit-offline-store.ts`,
`localStorage`, per user) after each successful read, and shown with its read time when the API
cannot be reached. It holds only what is printed on the permit (signed code, slot, dates, status),
and it is removed with the tokens on sign-out. A saved "valid" permit past its last day shows as
expired. Offline the permit can be *shown*, not *checked*: the phone that scans it needs a
connection, because validity is decided by the server.

If a bad worker ever ships and visitors are stuck on an old version, copy
[scripts/sw-kill.js](scripts/sw-kill.js) over `public/sw.js` and deploy: it deletes the caches and
unregisters itself on the next visit.

## Documentation

| Document | Contents |
| --- | --- |
| [architecture.md](docs/architecture.md) | Client architecture |
| [project-structure.md](docs/project-structure.md) | Folder conventions |
| [role-permission-matrix.md](docs/role-permission-matrix.md) | Who can see what |
| [route-plan.md](docs/route-plan.md) | Use case to screen mapping |
| [api-integration-plan.md](docs/api-integration-plan.md) | Backend integration |
| [phase-boundary.md](docs/phase-boundary.md) | Core and Phase 2 scope |
| [ward-slot-workflows.md](docs/ward-slot-workflows.md) · [community-vendor-workflows.md](docs/community-vendor-workflows.md) · [commerce-order-workflows.md](docs/commerce-order-workflows.md) · [fee-payment-workflows.md](docs/fee-payment-workflows.md) · [platform-administration-workflows.md](docs/platform-administration-workflows.md) | Feature workflows |

---

<div align="center">
<sub>StreetBiz is a capstone project. The API and mobile app live in their own repositories.</sub>
</div>
