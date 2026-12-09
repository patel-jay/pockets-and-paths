<p align="center">
  <img src="public/logo-mark.png" alt="Pockets & Paths logo" width="84" height="84" />
</p>

# Pockets & Paths

[![CI](https://github.com/patel-jay/pockets-and-paths/actions/workflows/ci.yml/badge.svg)](https://github.com/patel-jay/pockets-and-paths/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-2e7064.svg)](LICENSE)

A personal budget planner for everyday spending, trips, and events.

Plan your monthly expenses alongside one-time budgets. Keep each budget in its own currency,
record expenses and refunds, and compare what you planned with what you spent.

## Try the live demo

**[Open the Pockets & Paths demo](https://pockets-and-paths-demo.app-26.workers.dev/)**

Click **Enter demo** to open a sample monthly budget and a Japan trip budget. The sign-in details
are already filled in.

- Open **Budgets** to explore a monthly budget in INR and a trip budget in JPY.
- In **Expenses**, add a sample purchase or record a refund on an existing expense.
- Open **Analysis** to compare planned and actual spending. Filter monthly budgets by year and
  period, or see full totals for one-time budgets.

Your changes are saved for this browser. To start over, use **Settings → Reset demo data**.

![Pockets & Paths dashboard showing concurrent monthly and temporary budgets](docs/images/dashboard.png)

<p align="center">
  <img src="docs/images/dashboard-mobile.png" alt="Pockets & Paths dashboard on a mobile screen" width="360" />
</p>

## Product highlights

- Recurring monthly and fixed-date temporary budgets can be active together.
- Budget names, totals, and dates can be edited; completed plans can be archived and restored.
- Expenses inherit their budget’s currency, keeping entry and reporting unambiguous.
- Expense dates place spending into the matching monthly period; entries can be edited, deleted,
  filtered, and paged without rewriting older months.
- Received refunds can be recorded from their original expense as full or partial returns, edited
  or removed when entered incorrectly, and reflected in net budget totals without erasing history.
- Optional category limits show spent, remaining, and overspent percentages without forcing every category into an allocation.
- Expenses are never blocked by an exhausted plan; the app warns first, then records reality and shows the true overspend.
- The dashboard groups remaining and overspent balances by currency instead of presenting a misleading converted total.
- Budget analysis compares planned and actual spending. Monthly budgets have year and period
  filters. One-time budgets show full totals and top categories across all dates.
- Responsive SPA navigation and an installable PWA shell work across phones and larger screens.
- Invite-only personal accounts keep durable data available across devices without opening public registration.
- CSV and JSON downloads make routine analysis and personal backups straightforward.

## Stack

- React 19, React Router 8, TypeScript, Vite
- TanStack Query for server-state caching
- GraphQL Yoga on a Cloudflare Worker
- Cloudflare D1 (SQLite) with prepared statements and migrations
- Recharts, Sass, Lucide icons
- Vitest, Playwright, ESLint, Prettier, GitHub Actions

```mermaid
flowchart LR
  UI[React SPA / PWA] -->|GraphQL over HTTP| API[Cloudflare Worker]
  API --> GQL[GraphQL Yoga schema]
  GQL --> DB[(Cloudflare D1)]
  UI --> CACHE[TanStack Query cache]
```

## Run locally

Prerequisite: Node.js 24+.

```bash
npm ci
npm run dev
```

Open `http://127.0.0.1:4173` on the development computer. The development command applies pending
local D1 migrations before starting. Click **Enter demo** to load the same sample budgets locally.

For local personal-account testing, copy `.dev.vars.example` to `.dev.vars`. The checked-in example uses Cloudflare's published Turnstile test keys; choose your own local invite code and long authentication pepper. Registration creates an empty personal profile rather than copying the demo data.

To preview the app from another device on the same trusted Wi-Fi network, open the `Network` URL printed by Vite (for example, `http://192.168.x.x:4173`). If it is unavailable, allow Node.js through the computer's firewall for private networks. The local IP address may change between connections.

Seed dates are generated relative to the current month, so a newly reset demo always opens with a current monthly plan and an upcoming temporary journey.

Useful commands:

```bash
npm run format:check
npm run typecheck
npm run lint
npm test
npx playwright install chromium
npm run test:integration
npm run test:e2e
npm run build
```

The unit suite covers currency support, parsing, spending positions, grouped currency balances, relative seed dates, and password verification. The integration suite exercises the real Worker, GraphQL endpoint, and local D1 database—including invite-only registration, account sessions, demo isolation, ownership checks, budget editing and archiving, currency inheritance, database reads, and overspending. A browser smoke test verifies the primary demo sign-in and budgeting flow.

## Data and currency model

Money is stored as integer minor units, never as floating-point values. A budget selects its currency when it is created; expenses do not accept a separate currency or exchange rate. The profile’s default currency only preselects new budget forms. On the dashboard and in yearly analysis, balances are summed only when their currency matches and are displayed as separate groups.

Monthly plan snapshots are created through the end of the relevant calendar year, so a month with
no expenses still retains its planned amount and category limits. Period reports use the dates of
payments and refunds. Full standalone budget totals use all records linked to each budget, so an
advance payment can appear in an earlier period and still contribute to the full budget total.

Refunds are recorded only after the money is received. They reduce spending totals for the original
expense’s budget and category. Period analysis shows each refund on the date it was received. Fully
refunded expenses remain visible with a zero net cost and their refund history.

Overall-budget progress can exceed 100%; remaining and overspent amounts are separate, non-negative values. A category with no limit reports spending without inventing a percentage or overspending state.

## Deployment outline

The public demo and personal app run as separate Cloudflare Workers, each with its own D1
database. To host your own copy, follow the [deployment and backup guide](docs/deployment.md) to
create databases, apply migrations, set up your account, and export backups.

The current release intentionally has no email verification or password-recovery workflow, so
retain the account credentials and authentication secrets safely.

See [architecture](docs/architecture.md), [product decisions](docs/product-decisions.md), and [security notes](docs/security.md) for the reasoning behind the implementation. The project is available under the [MIT License](LICENSE).

## Current scope

This is a focused personal budgeting release. Visitors can use the browser-isolated demo, while the owner can create an invite-only personal account protected by Turnstile and request throttling. Email verification, password recovery, multi-factor authentication, external identity, cross-currency expense conversion, collaborative budgets, bank imports, and a durable offline mutation queue are intentionally outside the current release. The PWA caches the application shell; GraphQL data remains network-first.
