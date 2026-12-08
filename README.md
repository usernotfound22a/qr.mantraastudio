# QR Mantraa

A multi-tenant QR menu and WhatsApp ordering platform for cafes and restaurants. Built with plain HTML/CSS/JS and Supabase (Postgres, Auth, RLS, Realtime). No build step is required.

## What is included

- Customer menu with categories, item options, Nepali/English names, sold-out items, cart, WhatsApp order, saved-order retry, and thank-you/feedback links.
- Feedback page with food/service/overall ratings and basic device/order spam protection.
- Cafe owner dashboard with live orders, status updates, analytics, menu editor, feedback, QR printing, settings, branch management, templates, and staff accounts.
- Super admin dashboard with client onboarding, support links, pause/activate/delete cafes, plan and limit management, payment recording, platform settings, and audit export.
- Full Supabase SQL migration with RLS policies, triggers, plan limits, rate limits, audit logging, starter menu, and demo Pokhara cafe data.
- RLS smoke-test file.

## Pages

| File | Purpose |
| --- | --- |
| `landing.html` | Public marketing landing page with live demo QR. |
| `index.html` | Customer menu/cart/order app. |
| `feedback.html` | Standalone feedback form. |
| `login.html` | Login for owners, staff, and super admin. |
| `owner.html` | Cafe owner/staff dashboard. |
| `admin.html` | Super admin dashboard. |
| `assets/config.js` | Supabase URL and public anon key. Fill this before use. |
| `assets/common.js` | Shared helpers, auth, routing, formatting, CSV/export helpers. |
| `assets/style.css` | Mobile-first light/dark theme and print styles. |
| `assets/landing.css` | Marketing landing page styles. |
| `assets/landing.js` | Landing nav and demo QR code. |
| `assets/customer.js` | Customer menu and ordering logic. |
| `assets/feedback.js` | Feedback form logic. |
| `assets/login.js` | Login logic. |
| `assets/owner.js` | Owner dashboard logic. |
| `assets/admin.js` | Super admin logic. |
| `sql/001_full_setup.sql` | Main setup SQL. The files under `supabase/migrations/` apply the same steps incrementally. |
| `sql/002_menu_images_storage.sql` | Menu photo storage bucket and policies. |
| `sql/002_rls_checks.sql` | RLS checks with placeholder UUIDs. |
| `sql/003_business_profile.sql` | Business profile columns and public cafe profile RPC. |
| `supabase/` | Supabase CLI project config and migrations. |
| `DEPLOYMENT.md` | Beginner setup guide. |
| `ONBOARDING-CHECKLIST.md` | Repeatable client onboarding checklist. |
| `LIMITATIONS.md` | Limits, upgrade path, backups, and growth plan. |

## Customer links

- Menu: `https://your-site.com/#lakeside-cafe`
- Table QR: `https://your-site.com/#lakeside-cafe-table-3`
- Feedback: `https://your-site.com/#lakeside-cafe-feedback`
- Feedback for an order: `https://your-site.com/#lakeside-cafe-feedback-44444444-4444-4444-8444-444444444444`

The slug is permanent. Do not change it after printing QR codes.

## Roles

- `super_admin`: manages the whole platform, onboards clients, controls plans and cafe status.
- `owner`: owns one tenant and can have many cafe branches.
- `staff`: sees orders for assigned cafes and can only update order status.
- Customer: anonymous; can read active menus and submit orders/feedback only.

## Quick start

1. Follow `DEPLOYMENT.md`.
2. Fill `assets/config.js`.
3. Upload this folder to any static host.
4. Log in at `admin.html`.
5. Use **Clients & cafes → Onboard client** to add a cafe.

## Pinned CDN versions

- Supabase JS: `@supabase/supabase-js@2.120.0`
- QR code generator: `qrcode@1.5.4`

## Safety

Only put the Supabase URL and the public anon/publishable key in `assets/config.js`. **Never put the service role key in frontend files.**
