# QR Mantraa — System Features, Connectivity & Known Gaps

Last updated: 2026-12-02

## 1. Purpose

This document describes:

- What the web app currently does.
- How the frontend, Supabase, WhatsApp, and browser storage connect.
- What was discovered while investigating the broken login.
- The current migration direction away from Supabase.
- Functional and security loopholes in the existing web features.
- The highest-priority fixes before production use.

The app is still backed by Supabase at the time of writing. The local Node + SQLite replacement is planned but not yet implemented.

### 1.1 System Overview at a Glance

| Layer | Current implementation | Planned local implementation |
| --- | --- | --- |
| UI | Static HTML/CSS/JS pages | Same pages, mostly unchanged |
| Auth | Supabase Auth email/password | Node `crypto` passwords + signed sessions |
| API | Supabase PostgREST client | Node `/api/db/:table` compatibility API |
| RPC | Supabase PostgreSQL functions | Node `/api/rpc/:function` handlers |
| Data | Supabase PostgreSQL | SQLite via `node:sqlite` |
| Policies | PostgreSQL RLS + triggers | Server-side authorization and validation |
| Realtime | Supabase Realtime on `orders` | Polling from the owner dashboard |
| Static host | Vercel/Netlify | Local Node static server on the LAN |
| QR images | `qrcode` CDN library | Same library or vendored locally |
| Order handoff | WhatsApp `wa.me` link | Unchanged |
| Offline state | Browser `localStorage` | Unchanged, with the same limitations |

Current system status:

- Customer menu, ordering, feedback, owner dashboard, staff order view, and admin dashboard are implemented.
- Login works with the documented demo accounts.
- Password recovery UI is fixed locally but uncommitted and not deployed.
- Supabase removal has not started in the backend.
- The biggest functional risk is that order prices and totals are trusted from the browser.

### 1.2 System Overflow and Capacity Behavior

This section describes what happens when the system is used beyond normal limits, under load, or during partial failure.

#### Request and rate-limit overflow

Current defaults from `platform_settings`:

| Limit | Default | Overflow behavior |
| --- | --- | --- |
| Orders per device/IP window | 12 per 10 minutes | Request is rejected with “Too many requests” |
| Feedback per device/IP window | 3 per 60 minutes | Request is rejected with “Too many requests” |
| Subscription grace period | 3 days | Cafe becomes non-public after grace expiry |
| Rate-limit retention | 2 days | Old rate-limit rows are deleted opportunistically |

Weakness:

- The device token is stored in browser `localStorage`, so overflow protection can be bypassed by clearing or rotating it.
- The planned local server must apply rate limits by trusted request identity, not only by a client-supplied token.

#### Order queue overflow

Failed customer orders are queued in `localStorage` under `qrmenu_pending_orders`.

Current behavior:

- The queue keeps only the last 30 payloads: `queued.slice(-30)`.
- If more than 30 orders fail to save, older unsaved orders are silently dropped.
- The queue is per browser, not per user or device account.
- Clearing browser data removes pending orders permanently.

Risk:

- A long offline period or repeated server failure can lose orders without a clear warning.

#### Large menu overflow

Plan-based menu limits:

| Plan | Cafes | Tables per cafe | Items per cafe | Staff per tenant |
| --- | --- | --- | --- | --- |
| Basic | 1 | 15 | 60 | 2 |
| Pro | 10 | 100 | 1,000 | 20 |
| Growth | Unlimited | Unlimited | Unlimited | Unlimited |

Current overflow behavior:

- Plan triggers reject inserts after the limit is reached.
- Growth has no configured upper bound.
- Large menus increase customer page size and Supabase query payload size.
- Menu templates clone the full payload in one transaction.

Risk after SQLite migration:

- Very large menus and CSV exports will consume more memory because the local API will build JSON in memory.
- The local server should enforce response-size and input-size limits.

#### QR code overflow

Current behavior:

- Every table gets a QR image generated at 512×512.
- The QR tab renders all table QR images at once.
- Table numbers are limited to 999.
- QR images exist only in the browser and are not stored in the database.

Overflow risk:

- Hundreds of tables can make the QR print page heavy and slow.
- Downloading/printing large table counts is a browser memory task, not a server task.

#### Realtime and polling overflow

Current behavior:

- Supabase Realtime subscribes only to `orders` INSERT/UPDATE for the selected cafe.
- The owner must keep the dashboard open to receive the beep/toast.
- There is no retry/backoff policy in the current code.

Planned local behavior:

- Polling every few seconds when the owner is on `#overview` or `#orders`.
- That creates repeated `/api/db/orders` requests per open owner dashboard.
- Polling must pause when the tab is hidden, back off on errors, and use a `since` timestamp or order ID cursor to avoid re-reading the full order list.

#### Database and storage overflow

Current Supabase behavior:

- PostgreSQL handles concurrent writes.
- Database growth is handled by the hosted service.

Planned SQLite behavior:

- SQLite is single-writer. Concurrent order inserts must be serialized.
- Enable WAL mode for better read/write concurrency.
- The database file grows with orders, feedback, rate limits, and audit logs.
- Backups must copy the SQLite file safely, preferably with the SQLite backup API or by stopping writes during copy.
- The server should periodically delete expired rate-limit rows.
- Audit logs and orders need a retention/export policy before the file becomes large.

#### Failure and degradation behavior

| Failure | Current behavior | Risk |
| --- | --- | --- |
| Supabase/CDN unreachable | Menu may use cached data; login fails | Owner cannot operate |
| Local Node server down | Planned: same as unreachable API | Needs a clearer “server unavailable” message |
| Order save fails | Customer order queued in browser | Queue can drop old entries |
| Order saved, items fail | Retry treats order insert as duplicate and retries items | Partial order may exist between attempts |
| Menu cache stale | Cached menu shown | Prices/availability may be outdated |
| QR library fails to load | Toast shown, no QR images | Owner cannot print QR codes |
| Password reset email missing | UI says email sent | User cannot recover without email |
| Local DB file lost | No recovery unless backed up | All data loss |

---

## 2. System Connectivity

### 2.1 Current Architecture

```text
Customer phone / Owner browser / Admin browser
        |
        | HTTPS
        v
Static HTML/CSS/JS host (Vercel / Netlify)
        |
        | supabase-js loaded from jsDelivr CDN
        v
Supabase
  - Auth (email/password sessions)
  - PostgREST (tables, filters, nested selects)
  - PostgreSQL (schema, RLS, triggers, RPC functions)
  - Realtime (orders INSERT/UPDATE for owner dashboard)
        |
        v
PostgreSQL database

External services:
  - jsDelivr CDN for supabase-js
  - jsDelivr CDN for qrcode
  - WhatsApp wa.me link for order handoff
```

### 2.2 Browser Storage

The frontend stores non-database state in `localStorage`:

| Key | Purpose |
| --- | --- |
| `qrmenu_theme` | Light/dark theme choice |
| `qrmenu_device_token` | Customer device identifier used for orders/feedback/rate limits |
| `qrmenu_owner_cafe` | Last selected owner branch |
| `qrmenu_pending_orders` | Orders queued when saving fails |
| `qrmenu_cache_<slug>` | Cached customer menu for offline display |
| Supabase session storage | Auth session managed by supabase-js |

### 2.3 Target Architecture

The agreed replacement removes Supabase:

```text
Customer phone / Owner browser / Admin browser
        |
        | HTTP/HTTPS on local network
        v
Node.js server (node:http)
  - Static file serving
  - /api/auth/* built-in password auth
  - /api/db/:table compatibility API
  - /api/rpc/:function compatibility API
        |
        v
SQLite database (node:sqlite)
```

Planned characteristics:

- Zero npm dependencies.
- Passwords hashed with Node `crypto.scryptSync`.
- Sessions signed with HMAC.
- SQLite file persisted locally.
- Owner live orders changed from Supabase Realtime to polling.
- Existing frontend kept mostly unchanged through a local `window.supabase.createClient` shim.

---

## 3. User Roles

| Role | Scope | Main abilities |
| --- | --- | --- |
| `super_admin` | Whole platform | Onboard clients, manage plans, pause/activate/delete cafes, mark paid, edit settings, view audit log, support view |
| `owner` | Own tenant/cafes | Orders, menu CRUD, tables/QR, feedback, cafe settings, staff list/add, templates, clone menu |
| `staff` | Own tenant/cafes | View orders, update order status only |
| Anonymous customer | Public cafe menu | View menu, place orders, give feedback |

---

## 4. Feature Inventory

### 4.1 Login and Auth

Files:

- `login.html`
- `assets/login.js`
- `assets/config.js`
- `assets/common.js`

Features:

- Email/password login.
- Session persistence.
- Role-based redirect:
  - `super_admin` → `admin.html`
  - `owner` / `staff` → `owner.html`
- Logout.
- Password reset email request.
- Password recovery screen to set a new password.
- Auth state listener for `PASSWORD_RECOVERY`.

### 4.2 Customer Menu and Ordering

Files:

- `index.html`
- `assets/customer.js`
- `assets/feedback.js`

Features:

- Route parsing from QR hash:
  - `<slug>-table-<number>` opens a table menu.
  - `<slug>-feedback-<orderId>` opens feedback.
  - `<slug>` opens takeaway menu.
- Fetch public cafe status via `cafe_public_status`.
- Fetch cafe tables, categories, items, and item options.
- Display English/Nepali names based on cafe language.
- Item options:
  - `size` = single choice.
  - `addon` = multiple choice.
- Cart:
  - Add/remove items.
  - Quantity controls.
  - Per-item notes.
  - Dine-in or takeaway.
- Save order to database.
- Open WhatsApp with a pre-filled order message.
- Thank-you screen.
- Pending order queue and retry when online.
- Offline menu cache.
- Feedback form with food/service/overall ratings and optional comment/name/phone.

### 4.3 Owner Dashboard

Files:

- `owner.html`
- `assets/owner.js`

Features:

- Branch selector when multiple cafes exist.
- Overview KPIs:
  - Orders count.
  - Revenue.
  - Average order.
  - Feedback average.
  - Subscription status.
  - Top items.
  - Latest orders.
- Date filters: today, yesterday, 7 days, 30 days, custom.
- Orders:
  - Automatic realtime refresh.
  - Status filter.
  - Start preparing / mark served / cancel.
  - CSV export.
- Menu:
  - Categories CRUD.
  - Items CRUD.
  - Item options CRUD.
  - Sold-out toggle.
- Feedback:
  - List and average rating.
  - CSV export.
- QR codes:
  - Generate QR images per table.
  - Copy links.
  - Download PNG.
  - Print sheet.
  - Add/delete tables.
- Settings:
  - Cafe name, WhatsApp, brand color, currency, language, logo, opening hours.
  - Apply menu template.
  - Clone menu from another branch.
- Staff:
  - List tenant staff.
  - Add staff account with temporary password.

### 4.4 Staff Dashboard

Uses `owner.html` with role checks.

Features:

- Orders tab only.
- Update order status.
- Cannot edit menu, settings, feedback, QR/tables, or staff.

### 4.5 Super Admin Dashboard

Files:

- `admin.html`
- `assets/admin.js`

Features:

- Platform overview:
  - Clients count.
  - Cafes count.
  - Orders today.
  - Revenue today.
  - Active/paused cafes.
  - Expiring subscriptions.
  - Recent audit activity.
- Clients and cafes:
  - Onboard new client with owner account, cafe, slug, WhatsApp, tables, plan, paid-until date, template.
  - Mark paid.
  - Pause/activate.
  - Delete cafe.
  - Open support view.
  - Copy menu link.
- Plans:
  - Add/edit/delete plans.
  - Limits for cafes, tables, items, staff.
- Platform settings:
  - Subscription grace days.
  - Order rate limit/window.
  - Feedback rate limit/window.
- Audit log:
  - View last 300 entries.
  - CSV export.

---

## 5. Database Model

Source of truth: `sql/001_full_setup.sql`.

### 5.1 Tables

| Table | Purpose |
| --- | --- |
| `platform_settings` | Global rate limits and subscription grace period |
| `plans` | Plan names, prices, and feature limits |
| `tenants` | Client/business accounts |
| `profiles` | App user profile and role |
| `cafes` | Cafe/branch details |
| `cafe_tables` | Tables and QR tokens |
| `categories` | Menu categories |
| `items` | Menu items |
| `item_options` | Size/add-on options |
| `subscriptions` | One subscription per cafe |
| `menu_templates` | Reusable menu payloads |
| `orders` | Customer orders |
| `order_items` | Order line items |
| `feedback` | Customer reviews |
| `daily_stats` | Pre-calculated order/revenue stats |
| `rate_limits` | Rate limit events |
| `audit_log` | Admin/action history |

### 5.2 Relationships

```text
tenants 1─* cafes 1─* cafe_tables
tenants 1─* categories 1─* items 1─* item_options
tenants 1─* profiles
cafes   1─1 subscriptions
cafes   1─* orders 1─* order_items
cafes   1─* feedback
plans   1─* subscriptions
```

### 5.3 RPC Functions Used by the Frontend

| Function | Used by |
| --- | --- |
| `cafe_public_status` | Customer menu, feedback |
| `pause_cafe` | Admin |
| `activate_cafe` | Admin |
| `delete_cafe` | Admin |
| `mark_paid` | Admin |
| `create_client` | Admin onboarding |
| `update_platform_settings` | Admin settings |
| `apply_template` | Owner settings |
| `clone_menu` | Owner settings |
| `assign_staff` | Owner staff |
| `log_audit` | Available, not currently called by UI |

---

## 6. What Happened

### 6.1 Reported Problem

The user reported the production login as broken with the symptom:

```text
Invalid login credentials
```

### 6.2 Investigation Result

Checks performed:

- Confirmed production and local files matched.
- Confirmed local asset references existed.
- Ran `node --check assets/*.js`.
- Confirmed Supabase CDN responses were reachable.
- Tested Supabase REST access.
- Tested production and local login in headless Edge.

Findings:

- Owner login worked.
- Staff login worked.
- Super-admin login worked.
- Customer menu rendered.
- The only console error was a missing `favicon.ico`.
- The reported error was consistent with wrong email/password, not a broken login endpoint.

### 6.3 Real Missing Feature Found

The password reset flow did not have a new-password form.

Flow before the fix:

1. Click reset.
2. Supabase sends recovery email.
3. Link returns to `login.html`.
4. No UI appeared to enter a new password.

Local fix applied but not deployed:

- `login.html`: added recovery form fields.
- `assets/login.js`: handles `PASSWORD_RECOVERY`, calls `updateUser({ password })`, validates password length/match, prevents auto-redirect during recovery.
- `assets/style.css`: added `[hidden]` support.

Current Git status:

```text
M assets/login.js
M assets/style.css
M login.html
```

These changes are uncommitted.

### 6.4 Migration Decision

The user then requested removal of Supabase:

```text
make your own database no use of supabase
```

Decisions made:

- Use a local Node server.
- Use SQLite.
- Use built-in password auth.
- Keep existing pages and UI.
- Replace live Supabase Realtime with polling.
- Keep a compatibility layer so the frontend does not need a full rewrite.

The backend has not been implemented yet. Work so far has been investigation, recovery UI, schema reading, and API surface mapping.

---

## 7. Known Loopholes and Gaps

### 7.1 Critical Data Integrity Gaps

#### Client-controlled order prices

Severity: High

The customer browser sends:

- `orders.total_amount`
- `order_items.price`
- `order_items.line_total`

The database does not recompute these values from the cafe menu.

The insert policies only enforce:

- `total_amount >= 0`
- `price >= 0`
- `line_total >= 0`
- `quantity between 1 and 99`

A malicious customer can submit an order with arbitrary low or high prices, or a zero total. This corrupts revenue reports and order totals.

Recommended fix:

- Recompute item price and line total on the server using `items.price` and `item_options.price_extra`.
- Recompute order total from the saved line items.
- Reject any mismatch between submitted and calculated values, or simply ignore submitted prices.

#### Arbitrary order status on public insert

Severity: High

The order insert trigger sets `status` only if it is null. A customer can send a valid but unwanted status such as `served` or `cancelled`.

Recommended fix:

- Force `status = 'new'` for public inserts.
- Never accept order status from the customer payload.

#### Order items are not tied to the cafe menu

Severity: High

`order_items.item_id` references `items(id)`, but there is no validation that the item belongs to the same cafe or is available.

A customer can:

- Reference another cafe's item.
- Submit arbitrary item names and prices.
- Include unavailable items.

Recommended fix:

- Server must load the item and selected options, verify cafe/availability, and build the line item itself.
- Ignore client-supplied names and prices.

#### Order item insertion window is weak

Severity: Medium

`can_insert_order_item` only checks:

- The order exists.
- It belongs to the same tenant/cafe.
- It was created in the last 15 minutes.

It does not verify that the caller is the same device that created the order. Anyone who learns a recent order ID can attempt to append items.

Recommended fix:

- Require the same `device_token` or a signed order token.
- Prefer a single server endpoint that creates the order and items atomically.

#### Feedback is not tied to a real visit

Severity: Medium

Public feedback insertion only verifies the cafe is public and the rating is in range. It does not prove the user ordered.

One feedback per order/device is enforced, but the device token is client-controlled and can be rotated.

Recommended fix:

- Require a valid recent order ID and matching device token or signed receipt.
- Apply stronger server-side rate limiting.

#### Rate limiting can be bypassed by rotating device tokens

Severity: Medium

Rate limits are keyed by IP + `device_token`.

`device_token` is created in browser `localStorage` and can be deleted or replaced. The IP component may also depend on trusting proxy headers.

Recommended fix:

- Rate limit by multiple stable signals.
- Do not rely only on client-provided tokens.
- Keep server-side IP handling behind a trusted proxy.

### 7.2 Authorization and RLS Gaps

#### Owners can update entire orders through direct API calls

Severity: Medium

The UI only changes order status, but the database update policy allows tenant members to update orders. The staff trigger restricts staff to status-only changes, but owners are not similarly restricted.

Recommended fix:

- Restrict owner order updates to fields needed by the UI.
- Enforce status transition rules server-side.

#### Public cafes metadata is readable by anonymous users

Severity: Low

The `cafes` table has an anonymous select policy. This is likely intentional for public menu support, but it allows enumeration of cafe metadata.

Recommended fix:

- Keep only the public fields available anonymously.
- Prefer the `cafe_public_status` RPC for customer access.

#### Admin onboarding is not atomic

Severity: Medium

Onboarding is split across:

1. `db.auth.signUp(...)`
2. `db.rpc('create_client', ...)`

If step 2 fails, an auth user and profile can remain orphaned.

The flow also temporarily signs the admin out and restores the admin session. A failure during restore can leave the admin logged in as the new owner.

Recommended fix:

- Create the auth user and client record in one server transaction.
- Or provide a cleanup path for partial onboarding.

#### Staff creation can leave orphan accounts

Severity: Medium

Staff creation also uses `signUp` followed by `assign_staff`.

If `assign_staff` fails, the new account remains as an unassigned owner profile.

Recommended fix:

- Server-side staff creation in one transaction.
- Or automatic rollback of the created user.

### 7.3 Authentication and Recovery Gaps

#### Recovery UI was missing

Severity: High for users resetting passwords

Fixed locally, but not deployed and not tested against a real recovery email.

Remaining risks:

- The local UI depends on Supabase recovery URL behavior.
- The new local Node backend has no email delivery.
- The reset button still says “Send password reset email”.

Recommended fix for local migration:

- Implement local reset tokens.
- Show the generated reset link in the UI or server console for local use.
- Or configure an SMTP provider if email reset is required.

#### No email service in the planned local backend

Severity: Medium

SQLite plus a Node server does not send email by itself. Password reset, onboarding notices, and temp-password delivery will need either:

- Manual link sharing.
- SMTP integration.
- A deliberately local-only reset flow.

#### Session revocation is limited

Severity: Medium

Supabase sessions are JWT-based. For the planned local backend, signed tokens will also remain valid until expiry unless a server-side revocation list is added.

Recommended fix:

- Keep token lifetimes short.
- Add a token version or session table for logout-all and password-change invalidation.

### 7.4 Realtime and Offline Gaps

#### Realtime is Supabase-only

Severity: High for migration

`assets/owner.js` uses:

```js
db.channel('owner-orders-' + state.cafe.id)
  .on('postgres_changes', { ... })
  .subscribe();
```

SQLite does not provide Supabase Realtime. The planned shim must emulate this with polling.

Recommended fix:

- Poll `orders` every few seconds when the owner is on overview/orders.
- Detect new order IDs and fire the same beep/toast behavior.
- Stop polling when the tab is hidden.

#### Pending orders are browser-local

Severity: Medium

`qrmenu_pending_orders` is stored in `localStorage`.

Risks:

- Clearing browser data loses queued orders.
- Another device cannot recover them.
- The queue is per-browser, not per-user.

Recommended fix:

- Accept this for a local-first app, but warn users.
- Or retry through a service worker/background sync if available.

#### Offline menu cache can become stale

Severity: Low

The customer menu cache is used when the network fails.

Risks:

- Prices/availability may be outdated.
- Old cache is shown without a clear “last updated” timestamp.

Recommended fix:

- Add cache timestamp and a visible “saved menu” notice.
- Invalidate cache by cafe version or update time.

### 7.5 Configuration and Deployment Gaps

#### `SITE_BASE_URL` currently points to production

Severity: High for local migration

`assets/config.js` contains:

```js
SITE_BASE_URL: 'https://qr.mantraastudio.com'
```

QR codes and shared links will point to production even when the app is served locally.

Recommended fix:

- Set `SITE_BASE_URL` to empty for automatic origin detection.
- Or make it configurable per environment.

#### Supabase CDN dependency remains in every HTML page

Severity: High for migration

The following pages load Supabase from CDN:

- `index.html`
- `login.html`
- `owner.html`
- `admin.html`
- `feedback.html`

The local migration must replace these script tags with the local compatibility shim.

#### QR library is also loaded from CDN

Severity: Low

`owner.js` expects `QRCode` from jsDelivr. If the CDN is blocked, QR generation fails. The app shows a toast, but the owner cannot print QR codes.

Recommended fix:

- Vendor the QR library locally.
- Or implement the small QR generation dependency in the local server.

#### Missing favicon

Severity: Low

Production logs show:

```text
404 /favicon.ico
```

This is cosmetic but noisy.

#### Admin settings still contain Supabase instructions

Severity: Low for current app, high after migration

`assets/admin.js` includes text telling the operator to create users in the Supabase Dashboard and run SQL there. This becomes incorrect after the local migration.

#### Docs are still Supabase-oriented

Severity: Medium after migration

Files needing updates:

- `README.md`
- `DEPLOYMENT.md`
- `LOGIN-DETAILS.md`
- `LIMITATIONS.md`

### 7.6 UX and Error-Handling Gaps

#### Network errors are mapped to “No internet connection”

Severity: Low

`Q.friendlyError` treats any fetch/network failure as an internet problem. A stopped local server would produce the same message.

Recommended fix:

- Distinguish “server unreachable” from “offline”.
- Include the API base URL in development diagnostics.

#### Reset button label is misleading in local mode

Severity: Low

The button says “Send password reset email” even if the local backend creates a link instead.

#### Plan-limit errors depend on database triggers

Severity: Medium for migration

The frontend expects messages like:

```text
Plan limit reached for ...
```

The local server must reproduce these checks for cafes, tables, items, and staff, or those limits disappear silently.

#### Staff can only see orders, but feedback read policy is owner-only

Severity: Low

This matches the UI’s intent. If staff ever needs feedback access, both UI and backend policy must change together.

---

## 8. Feature Completeness Matrix

| Feature | Current Status | Notes |
| --- | --- | --- |
| Customer QR menu | Working | Supabase-backed |
| Customer ordering | Working, insecure pricing | Client controls totals |
| WhatsApp order handoff | Working | External `wa.me` link |
| Customer feedback | Working | Weak visit proof |
| Owner login | Working | Supabase Auth |
| Password recovery | Locally fixed, undeployed | No local email service yet |
| Owner dashboard | Working | Realtime via Supabase |
| Owner menu CRUD | Working | RLS protected |
| Owner QR codes | Working | CDN dependency |
| Owner feedback/export | Working | Owner-only |
| Owner staff add | Working, partial failure risk | Non-atomic |
| Staff order view | Working | Status-only guard |
| Admin overview | Working | Supabase queries |
| Admin onboarding | Working, partial failure risk | Non-atomic |
| Admin plans/settings | Working | Super-admin only |
| Admin audit log | Working | Super-admin only |
| Supabase removal | Not started in backend | Planned Node + SQLite |
| Local polling for orders | Not implemented | Required after Supabase removal |
| Local password reset | Not implemented | Needs token or SMTP |
| Local deployment docs | Not updated | Still Supabase-oriented |

---

## 9. Recommended Fix Order

### Priority 1 — Before accepting real orders

1. Recompute order and line-item prices server-side.
2. Force public order status to `new`.
3. Validate items and options against the cafe menu.
4. Validate feedback against a recent order.
5. Replace client-trusted device tokens where possible.

### Priority 2 — Before local migration

1. Build the Node server and SQLite schema.
2. Build the `window.supabase.createClient` compatibility shim.
3. Implement auth, profiles, RLS-equivalent checks, RPCs, and nested selects.
4. Replace Supabase CDN script tags.
5. Set `SITE_BASE_URL` to local/origin behavior.
6. Implement owner order polling.

### Priority 3 — Operational hardening

1. Make onboarding and staff creation atomic.
2. Add local reset-token flow or SMTP.
3. Vendor the QR library.
4. Update README, deployment, login, and limitations docs.
5. Add favicon.
6. Improve error messages for local server failures.
7. Add database backup instructions for `data/qrmenu.db`.

---

## 10. Known Files

| File | Role |
| --- | --- |
| `login.html` | Login and recovery UI |
| `assets/login.js` | Auth and recovery logic |
| `assets/config.js` | App configuration and database client creation |
| `assets/common.js` | Shared helpers, auth guard, formatting, errors |
| `assets/customer.js` | Customer menu/cart/order flow |
| `assets/feedback.js` | Customer feedback flow |
| `assets/owner.js` | Owner/staff dashboard |
| `assets/admin.js` | Super-admin dashboard |
| `sql/001_full_setup.sql` | Current Supabase schema, RLS, triggers, RPCs, seed data |
| `sql/002_rls_checks.sql` | RLS verification queries |
| `README.md` | Project overview |
| `DEPLOYMENT.md` | Current deployment instructions |
| `LIMITATIONS.md` | Current limitations |
| `LOGIN-DETAILS.md` | Demo credentials (gitignored) |

---

## 11. Summary

The current app is feature-complete for a Supabase-hosted demo, but it has two major classes of problems:

1. **Data trust problems:** customers can influence prices, order status, item identity, and feedback validity.
2. **Migration problems:** Supabase Realtime, Auth, RLS, triggers, RPCs, CDN scripts, and production URLs are still embedded throughout the app.

The login issue was not a broken login endpoint. It was a combination of user credential error and a missing recovery-password screen. The recovery screen is fixed locally but not deployed. The database replacement is the next major engineering task.
