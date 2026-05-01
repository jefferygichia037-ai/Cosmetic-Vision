# Threat Model

## Project Overview

Dreamline Cosmetics is a pnpm monorepo with a React/Vite storefront in `artifacts/dreamline-cosmetics` and an Express 5 API server in `artifacts/api-server`. The production app is a small e-commerce flow for browsing products, creating customer accounts, placing WhatsApp-confirmed orders, and running a protected admin/investor dashboard with product CRUD and a live order feed. The current production data layer is primarily file-based and in-memory rather than PostgreSQL-backed: products are stored in `artifacts/api-server/data/products.json`, uploaded images are stored on disk under `data/uploads/products/`, and users/orders live in process memory.

Per project assumptions, only production-reachable code matters for this scan. `artifacts/mockup-sandbox` is dev-only and should be ignored unless separately mounted in production.

## Assets

- **Customer order data** — customer names, phone numbers, optional emails, delivery addresses, order contents, and order totals. Exposure would disclose sensitive personal and commercial information.
- **Admin capabilities** — product CRUD, uploaded image management, investor metrics, and the live admin event stream. Abuse would let an attacker modify storefront inventory or monitor live business activity.
- **User sessions and account data** — bearer tokens, user profiles, and account-linked order history. Compromise would let an attacker impersonate users or access their order history.
- **Application secrets and auth configuration** — `SESSION_SECRET`, `ADMIN_TOKEN`, and `ADMIN_EMAILS`. Weak or missing configuration would undermine authentication and admin authorization.
- **Product catalog and uploaded media** — product descriptions, pricing, stock counts, and uploaded product images served publicly from disk. Tampering could deface the storefront or mislead customers.

## Trust Boundaries

- **Browser to API** — every storefront and admin action crosses this boundary. The client is untrusted; all authentication, authorization, pricing, and data scoping decisions must be enforced server-side.
- **Public to authenticated** — account endpoints and account-linked order history must require a valid bearer token.
- **Authenticated to admin** — admin metrics, SSE feeds, and product management must require server-side admin authorization, not just frontend gating.
- **API to local filesystem** — product JSON persistence and image uploads cross from request data into server-controlled files and static serving.
- **API to WhatsApp message generation** — server-generated order messages are consumed by staff as business workflow inputs, so the server must not trust client-supplied commercial fields without validation.
- **Dev to production** — convenience behavior is acceptable only outside production. Production must fail closed when auth/admin secrets are absent.

## Scan Anchors

- **Production entry points:** `artifacts/api-server/src/index.ts`, `artifacts/api-server/src/app.ts`, `artifacts/api-server/src/routes/*.ts`, `artifacts/dreamline-cosmetics/src/main.tsx`, `artifacts/dreamline-cosmetics/src/App.tsx`
- **Highest-risk server areas:** `src/routes/orders.ts`, `src/routes/auth.ts`, `src/routes/admin.ts`, `src/routes/products.ts`, `src/lib/auth.ts`, `src/lib/admin-guard.ts`, `src/lib/products.ts`, `src/lib/store.ts`
- **Public surfaces:** product APIs, business/delivery APIs, order creation, any order lookup endpoints
- **Authenticated surfaces:** `/api/auth/me`, `/api/auth/orders`
- **Admin surfaces:** `/api/admin/*`, `/api/products` mutations, `/api/products/upload`, `/admin` frontend, SSE feed `/api/admin/events`
- **Usually dev-only / out of scope:** `artifacts/mockup-sandbox`, unmounted `routes/mpesa.ts`

## Threat Categories

### Spoofing

The app uses custom HMAC-signed bearer tokens from `artifacts/api-server/src/lib/auth.ts` and email-based admin checks from `artifacts/api-server/src/lib/users.ts`. All protected endpoints must verify tokens with a strong production secret, and production must refuse to start or authenticate if `SESSION_SECRET` is missing rather than falling back to a predictable default. Admin endpoints must only accept credentials that are intended for production use and must not rely on frontend-only restrictions.

### Tampering

The client sends order contents, quantities, and pricing to `POST /api/orders`, and admins can send product/image mutation payloads to product routes. The server must treat all client commercial data as untrusted, derive authoritative prices and totals from server-side product records, and validate filesystem-bound upload data before persistence. Business-critical messages generated for WhatsApp must reflect server-trusted data, not client-supplied totals.

### Information Disclosure

Order data includes customer PII and delivery details, and the admin SSE feed exposes live operational data. Public endpoints must not return another customer’s order details or bulk order history. Account-linked order history must remain scoped to the authenticated user. Uploaded files must only expose intended product media, logs/error responses must avoid leaking secrets, and admin credentials must not be transmitted in URL query strings where infrastructure or browser tooling may retain them.

### Denial of Service

Public auth and order endpoints can be hit repeatedly, and image uploads accept multi-megabyte JSON bodies. Production endpoints should bound expensive operations, especially authentication and upload paths, so unauthenticated users cannot cheaply exhaust CPU, memory, or disk.

### Elevation of Privilege

Admin CRUD, investor metrics, and live event feeds are high-value privileged actions. The server must enforce admin authorization on every admin route, and any weakness that lets an attacker forge tokens, bypass admin checks, or reuse development-only auth behavior in production would be a privilege-escalation issue.
