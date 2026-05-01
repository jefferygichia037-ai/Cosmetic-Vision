# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## Dreamline Cosmetics Artifact

Path: `artifacts/dreamline-cosmetics` (react-vite, served at `/`).

- Brand: luxury Kenyan beauty store. Hero: "Glow the Dreamline Standard" with 4 looping background videos.
- Currency: KES.
- Contact: WhatsApp 0748750338 (intl: 254748750338), IG @ks_dreamline, location: Muindi Mbingu Street, opposite City Market, Shop No. E6, Nairobi.
- Cart state: localStorage key `dreamline-cart-v1`, exposed via `src/lib/cart.tsx` (`CartProvider`, `useCart`).
- Checkout page: `/checkout` — collects contact, delivery zone, address, payment method (M-Pesa STK push / WhatsApp), then POSTs to `/api/orders`.
- WhatsApp confirmation: every order returns a `wa.me` URL with the full order prefilled; floating green WhatsApp button always visible.

## API Server endpoints

- `GET  /api/healthz`
- `GET  /api/business` — business + delivery zones + mpesa config status
- `GET  /api/delivery-zones`
- `POST /api/orders` — creates order, returns whatsappUrl. Always `paymentMethod: "whatsapp"`, `status: "pending"`. Delivery is settled separately on WhatsApp (all zone fees are 0).
- `GET  /api/orders/:id` — order status
- `GET  /api/products` — public product list
- `GET  /api/products/:id` — public product detail
- `POST /api/products` (admin) — create product (name/price/pcs/description/images?[]). Also accepts legacy `image` and `imageDataUrl`/`imageDataUrls`.
- `PATCH /api/products/:id` (admin) — partial update; `images` (string[]) replaces the whole gallery; first item is the cover.
- `POST /api/products/upload` (admin) — `{dataUrl}` → `{url, filename}`. Used by the admin UI to upload each picked file individually before saving the product with the final ordered URL list.
- `POST /api/products/bulk-image-upload` (admin) — `{files: [{filename, dataUrl}]}` → `{results, summary}`. Auto-matches each file by basename (case-insensitive, extension-stripped) against each product's current cover image basename, uploads to Object Storage, and replaces that product's cover (other images on the product are preserved as `images[1..]`). Per-file outcome is reported (`matched`, `productId`, `productName`, `newUrl`, or `error`). Defenses: in-batch duplicate-key detection (second file targeting the same product is skipped), conflict detection on the catalog snapshot (two products sharing the same basename → both excluded), `cleanupOrphanUploads` rollback on DB failure, server cap of 100 files per request, dot-only/empty stems rejected. Used by the admin's "Bulk upload images" modal (`src/components/BulkImageUpload.tsx`), which packs files into ~6 MB chunks to stay under the 8 MB JSON body limit.
- `POST /api/products/bulk-create` (admin) — `{products: [{name, price, pcs, description?}]}` → `{results, summary}`. Validates each row independently (one bad row never blocks the others) and returns per-row outcomes with `index`, `ok`, `rowName`, `product`, and `error`. Server-enforced duplicate detection: the catalog is snapshotted once per request and the request is checked for case-insensitive name collisions both against existing products ("A product with this name already exists.") and against earlier rows in the same batch ("Duplicate name in this import."). Cap of 500 rows per request. Used by the admin's "Import products" modal (`src/components/BulkProductImport.tsx`), which parses CSV / TSV / XLSX / XLS via a lazy-loaded `xlsx` import (file upload or paste tabs), tolerates flexible header names (`name|product|title`, `price|cost|amount`, `pcs|stock|qty|quantity|inventory`, `description|desc|details|notes`), and shows a row-by-row preview with the same duplicate checks before commit.
- `DELETE /api/products/:id` (admin) — delete; cleans up every uploaded file in `images`.
- `GET  /api/uploads/products/:filename` streams admin-uploaded product images from Object Storage (handler in `routes/products.ts`, calls `streamProductImage()` in `lib/product-images.ts`). The legacy `express.static(UPLOADS_DIR, ...)` mount is gone.
- Each product carries both `image` (cover, = `images[0]`, kept for back-compat) and `images: string[]` (full ordered gallery, max 8). Express JSON body limit is bumped to 8 MB to allow base64 image uploads.

### Persistence (May 2026 — autoscale-safe)

Products and uploaded product images are now durable across redeploys (the project deploys as **Autoscale**, so anything written to local FS is wiped on every release).

- **Product catalog** lives in PostgreSQL: `productsTable` in `lib/db/src/schema/products.ts` (`id text PK`, `name`, `price int`, `pcs int`, `description text?`, `images text[]`, timestamptz `createdAt`/`updatedAt`). All product CRUD goes through Drizzle in `artifacts/api-server/src/lib/products.ts` — every export is async.
- **Product images** live in Replit Object Storage (GCS). Upload/delete/stream helpers are in `artifacts/api-server/src/lib/product-images.ts`. Objects are stored under `${PRIVATE_OBJECT_DIR}/products/<safe-filename>`. The public-facing URL shape stays `/api/uploads/products/<filename>` (so the storefront's `resolveProductImage` and the path-traversal validator `isValidImageReference` keep working unchanged). Product images are intentionally **public** (no per-user ACL) — they render on the open storefront. Filename strict-allowlist + path-traversal rejection is the only gate on the read route.
- **Safety on writes**: `routes/products.ts` rolls back orphan object uploads if a DB insert/update fails (compensating cleanup via `cleanupOrphanUploads`). `lib/products.ts` ref-counts image URLs against the rest of the catalog before deleting, so a manually-shared URL can't be deleted while another product still references it.
- **Seed**: the catalog is no longer auto-seeded on a fresh deploy — the admin populates it via the `/admin` UI. The 17-product Korean skincare catalog was bulk-loaded once via `.local/seed-products.mjs` (admin API + bash, since `ADMIN_PASSWORD` is in the bash env). Re-running the script will append, not duplicate-detect.
- **Still in-memory and NOT yet persistent**: orders (`lib/store.ts`) and user accounts (`lib/users.ts`). Both reset on redeploy. Migrating these to Postgres is a recommended follow-up.

Business config + delivery zones in `artifacts/api-server/src/lib/business.ts` (static — config-as-code).

## Payment flow (Apr 2026 update)

M-Pesa STK push has been **removed** from the storefront. Customers pay via M-Pesa Paybill manually (`paybill 400200`, account `1139754`) and confirm by WhatsApp. The `routes/mpesa.ts` file is left in place but is intentionally **not mounted** in `routes/index.ts` so there is no callback path that can spoof order status.

## Products & Admin CRUD (Apr 2026)

- Storefront grid (`FeaturedProducts.tsx`) and `ProductModal` now load from `/api/products`. `ApiProduct.id` is a string (`p_NNNN`); cart and wishlist were updated accordingly. The wishlist storage key was bumped to `dreamline-wishlist-v2` with a one-time migration that converts old numeric ids to `p_0001` style strings.
- `ProductsAdmin` component (`src/components/ProductsAdmin.tsx`) is rendered inside `/admin` and lets admins list/search/create/edit/delete products. The editor supports up to 8 images per product: each picked file is uploaded individually via `POST /api/products/upload`, then the form submits the final ordered URL list as `images: string[]`. Per-thumbnail controls (always visible) are remove (X), move left/right, and "Set as cover" (star) — the first image is the cover. Description is a freeform textarea shown verbatim in the product modal when present, otherwise the modal falls back to the auto-generated copy from `productDetails.ts`.
- Image URL resolution is centralised in `src/lib/productImage.ts` (`resolveProductImage`) and used by every component that renders a product image (cart drawer, wishlist drawer, featured grid, modal, checkout, admin table).

## Auth, account, and live ops (Apr 2026)

- User auth: `/api/auth/signup`, `/api/auth/login`, `/api/auth/me`, `/api/auth/orders` — in-memory user store with scrypt password hashing, HMAC bearer tokens (signed with `SESSION_SECRET`, 30-day expiry). Frontend AuthProvider in `src/lib/auth.tsx`, token in `localStorage` key `dreamline-auth-token-v1`.
- Pages: `/login`, `/signup`, `/account` (shows user profile + their orders by email/phone match).
- Navbar: hamburger opens a slide-out `SideMenu` (links to all sections + sign-in/account + WhatsApp/Instagram/TikTok/address). Account icon links to `/login` or `/account` depending on auth state.
- Floating buttons: WhatsApp (bottom-6, green), TikTok `@bestskincareinkenya` (bottom-24, black), Instagram `@ks_dreamline` (bottom-[10.5rem], gradient) stack on the right.
- Live order feed: `GET /api/admin/events` is an SSE stream (`text/event-stream`) emitted by `lib/events.ts` (EventEmitter) on order create/update/paid. Admin page (`/admin`) subscribes via EventSource, shows a live status pill and a real-time activity ticker. When `ADMIN_TOKEN` is set, SSE accepts the token via `?token=` query param (EventSource can't set custom headers).
- Checkout pre-fills name/email/phone from the logged-in user and sends the bearer token so the order can be matched to the account.

## Wishlist + Product modal (Apr 2026)

- Wishlist: `src/lib/wishlist.tsx` (`WishlistProvider`, `useWishlist`) persists to localStorage `dreamline-wishlist-v1`. Heart toggle on every product card and inside `ProductModal`. Navbar shows a count badge next to the heart icon. `WishlistDrawer` slides in from the right with per-item "Move to bag" + remove, plus a bulk "Move all to bag" that opens the cart drawer.
- ProductModal: opens when a product card image/title is clicked. Image gallery with thumbnails (carousel + arrows hidden when only one image), star rating, KES price, stock badge, qty stepper, Add to bag, Save to wishlist, About / Benefits / How to use copy from `src/lib/productDetails.ts` (categorized by product name keywords), and a WhatsApp consultation CTA. Closes on Esc/backdrop, locks body scroll while open.
- ImageLightbox (`src/components/ImageLightbox.tsx`): Jumia-style fullscreen image viewer rendered above ProductModal at `z-[100]`. Centered 16:9 frame (`max-w-[1200px]`, `aspectRatio: "16/9"`), prev/next chevrons, "X / N" counter at top, thumbnail strip at bottom, close on X / backdrop / Esc. Opens when the user clicks the modal hero image or any modal thumbnail; the modal hero shows a `cursor-zoom-in` and a subtle hover scale to telegraph the affordance. The lightbox uses capture-phase keyboard listeners that `stopPropagation`, and ProductModal's keydown handler additionally short-circuits while the lightbox is open, so Esc/Arrow keys only operate on whichever overlay is on top. The lightbox renders as a sibling of (not a child of) ProductModal's `AnimatePresence` so closing it never unmounts the modal.
- AboutKSDreamline section: dark band between Testimonials and Newsletter with brand description and 3 services (free consultations, personalized recommendations, ongoing follow-ups) + "Book a free consultation" WhatsApp CTA.

## Admin lockdown (Apr 2026)

- A user is admin if their email matches a comma-separated entry in the `ADMIN_EMAILS` env var (`isAdminUser` in `artifacts/api-server/src/lib/users.ts`). The `publicUser` payload now includes `isAdmin`.
- New endpoint: `GET /api/auth/verify` returns `{ valid, user }` for the current bearer token.
- `adminGuard` (`routes/admin.ts`) accepts: (1) the legacy `ADMIN_TOKEN` header/query param, (2) a signed-in admin user's bearer JWT. **Fail-closed in production**: if neither `ADMIN_TOKEN` nor `ADMIN_EMAILS` is configured, the guard denies — the dev convenience that leaves it open only applies when `NODE_ENV !== "production"`.
- `/admin` page: when signed in as admin, automatically uses `auth.token`. Otherwise shows an "Admins only" lock screen with a Sign in CTA (preserves `?redirect=/admin`) and a collapsible legacy admin-token form fallback. Login page sanitises the `redirect` param to same-origin paths only.

## Admin login email alerts (May 2026 — pending decision)

- `lib/admin-notify.ts` is wired into `POST /api/auth/login` and fires `notifyAdminLogin()` whenever an admin email signs in (captures IP + user agent, sends to ksdreamline@gmail.com and jefferygichia037@gmail.com).
- The notifier dynamically imports `./gmail-client` so the route stays alive even if email is unconfigured. **`lib/gmail-client.ts` is currently a stub that throws** — no email actually goes out.
- The user **dismissed** the Replit Gmail connector (`ccfg_google-mail_B959E7249792448ABBA58D46AF`) on 2026-05-01, so the integration path is unavailable until they retry it.
- Options to revive this feature: (a) ask the user to re-attempt the Replit Gmail integration, (b) collect Gmail SMTP app-password credentials as plain secrets and replace the stub with a `nodemailer` client, or (c) drop the feature. No action taken yet — waiting on user direction.
