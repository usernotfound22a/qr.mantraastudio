# Limitations, upgrade path, backups, and growth plan

## Current limits

- **WhatsApp uses `wa.me` links.** The customer must tap the generated link and send the message. This is free and works on any phone, but it is not automatic delivery. For automatic kitchen notifications, upgrade to the WhatsApp Business API later.
- **No online payments.** Prices and totals are informational; payment happens at the counter or by your own process.
- **No email/SMS notifications.** Only in-app live order updates and WhatsApp links are included.
- **No kitchen display system.** Staff update order status manually in the dashboard.
- **Slug is immutable.** This is intentional so printed QR codes never break.
- **Staff are read-restricted.** They see orders only; they cannot see feedback, analytics, subscriptions, menu editing, or settings.
- **Staff removal needs super admin.** Owners can add staff but cannot delete or promote them because of RLS safeguards.
- **Offline is partial.** The menu can be cached in the browser and failed order saves are queued locally, but browsing a completely new cafe requires internet.
- **Rate limits are device-token based.** A determined user can clear browser storage to get a new token. Server-side CAPTCHA/Cloudflare turnstile can be added later.
- **Free static hosting and Supabase free tier have limits.** Watch database size, monthly active users, bandwidth, and Realtime connections.
- **No per-cafe custom domains yet.** All cafes share one deployment domain with separate slugs.
- **No white-label branding for owner dashboards yet.** Customer-facing cafe branding is included.

## What can be changed safely

Safe to change at any time:

- Cafe name, logo, brand color, opening hours
- Menu categories, items, prices, photos, availability, options
- WhatsApp number, currency, language
- Plan, paid-until date, cafe pause/activate status
- Staff accounts
- Platform rate limits and grace days

Do not change:

- Cafe slug after QR codes are printed
- Table numbers after QR codes are printed
- The Supabase anon key without redeploying `config.js`

## Upgrade path

When the platform grows, keep the database and RLS model and upgrade the edges:

1. **WhatsApp Business API**: add an Edge Function or small server with a service role key to send messages automatically instead of opening `wa.me`.
2. **Payments**: add payment provider webhooks and an `order_payments` table.
3. **Kitchen display**: add a dedicated KDS screen using the existing Realtime order channel.
4. **Email/SMS**: add provider notifications for new orders and renewals.
5. **Image hosting**: use Supabase Storage with per-tenant folders and RLS instead of external photo URLs.
6. **Custom domains**: map `cafe.yourdomain.com` or client-owned domains through Cloudflare/Netlify.
7. **Caching**: cache public cafe/menu responses at the CDN edge with short TTLs.
8. **Observability**: add structured logs, error reporting, and alerting around failed order saves.
9. **Scale**: move heavy reporting to scheduled rollups, add read replicas, and keep the browser client limited to anon-key operations.

Never move the service role key into browser files. If server-side work is needed, use Supabase Edge Functions or a backend you control.

## Backup plan

1. Enable scheduled database backups in Supabase (paid plans) and keep at least 7 days of retention.
2. Export orders and feedback CSVs from owner dashboards before major data cleanup.
3. Export the audit log CSV from `admin.html` monthly.
4. Keep a copy of `sql/001_full_setup.sql` with each deployment.
5. Before large migrations, duplicate the Supabase project or take a manual backup.
6. Test restore procedure once every few months in a separate project.

## Growth plan to hundreds of cafes

- Onboard each cafe through the admin form; do not hand-edit SQL per cafe.
- Use templates for common menu types (cafe, restaurant, bakery).
- Use plans to enforce table/item/staff limits.
- Review expiring subscriptions weekly from the admin overview.
- Use support links instead of sharing the super admin password.
- Monitor RLS checks after every migration.
- Keep QR slugs short and readable, for example `pokhara-lakeside`.
- If a single deployment slows down, split into multiple static deployments pointing to the same Supabase project, or add edge caching before changing the database model.

## Security notes

- RLS is the security boundary. Do not disable it.
- Only public anon/publishable keys belong in `assets/config.js`.
- Audit logs record admin actions.
- Public users can insert orders/feedback but cannot read them.
- Staff order status updates are guarded by a trigger.
- Plan limits are enforced by database triggers, not only by the UI.
