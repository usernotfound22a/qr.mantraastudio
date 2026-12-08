# Deployment guide

This guide assumes no prior Supabase or static hosting experience.

## 1. Create a Supabase project

1. Go to your Supabase dashboard and create a new project.
2. Save the database password somewhere safe. You will not need it in the frontend.
3. Wait until the project status is ready.

## 2. Run the database setup

### CLI method (recommended)

Use a dedicated Supabase project. Do not push this migration into a project that already has unrelated `public` tables; conflicting table names such as `subscriptions` will fail.

```bash
npx --yes supabase@3.4.0 login
npx --yes supabase@3.4.0 link --project-ref YOUR_PROJECT_REF
npx --yes supabase@3.4.0 db push --remote --dry-run
npx --yes supabase@3.4.0 db push --remote --yes
```

For local testing:

```bash
npx --yes supabase@3.4.0 start
npx --yes supabase@3.4.0 db reset
npx --yes supabase@3.4.0 db lint
```

### Dashboard method

1. Open **SQL Editor → New query**.
2. Paste the full contents of `sql/001_full_setup.sql`.
3. Click **Run**.
4. You should see success. The script is safe to re-run.
5. Run `sql/002_menu_images_storage.sql` next. It creates the `menu-images` storage bucket and the owner-only upload policies that menu photos need. Safe to re-run.
6. Run `sql/003_business_profile.sql`. It adds the business profile columns (tagline, about, address, contact, socials, banner) and updates `cafe_public_status`. Safe to re-run.
7. Run `sql/002_rls_checks.sql` only as a test. Replace the placeholder UUIDs with your real tenant/cafe/user IDs first, or leave it unrun.

The migration creates tables, indexes, RLS policies, triggers, functions, starter plans, a starter menu template, and one demo cafe named **Lakeside Cafe** with slug `lakeside-cafe`.

## 3. Create the first super admin

1. In Supabase, open **Authentication → Users → Add user**.
2. Enter your email and a strong password.
3. Open **SQL Editor → New query** and run:

```sql
update public.profiles
set role = 'super_admin'
where lower(email) = lower('you@example.com');
```

Replace `you@example.com` with the email you created.

4. Log in at `admin.html`.

Do not make regular cafe owners super admins.

## 4. Authentication settings

In **Authentication → Providers → Email**:

- For the easiest onboarding, leave email confirmation **off**. The admin form can then create the owner account and finish setup in one step.
- If email confirmation is **on**, the owner must click the confirm link and sign in once before staff/owner profile assignment can fully settle. The admin form still creates the auth user and client record.

In **Authentication → URL Configuration**, set the site URL to your deployed site, for example `https://qr.example.com`.

## 5. Configure the frontend

Open `assets/config.js` and set your hosted values:

```js
window.QRMENU = {
  SUPABASE_URL: 'https://YOUR-PROJECT.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR-PUBLIC-ANON-OR-PUBLISHABLE-KEY',
  SITE_BASE_URL: 'https://YOUR-SITE-URL'
};
```

Never paste the service role key here. The anon/publishable key is safe for browser use because RLS protects the data.

## 6. Deploy the static files

Any static host works. Examples:

### Netlify

1. Drag and drop this folder onto Netlify.
2. Or connect a GitHub repository. `netlify.toml` is included.
3. Set the custom domain if you have one.
4. Update `SITE_BASE_URL` in `assets/config.js` to that domain.

### GitHub Pages

1. Push the folder to a repository.
2. In **Settings → Pages**, publish from the branch root.
3. Your URL will be like `https://username.github.io/repository/`.
4. Set `SITE_BASE_URL` to that exact URL with no trailing slash.

### Cloudflare Pages

1. Create a Pages project from the folder or repository.
2. No build command is needed.
3. Set `SITE_BASE_URL` to the deployed domain.

After changing `config.js`, redeploy or re-upload that file.

## 7. Onboard the first real client

1. Open `admin.html`.
2. Go to **Clients & cafes → Onboard client**.
3. Fill the owner email, cafe name, slug, WhatsApp number, table count, plan, and paid-until date.
4. Save. The form creates the owner login, tenant, first cafe, tables, subscription, and starter menu.
5. Share the temporary password with the owner privately.
6. Ask the owner to log in at `login.html` and change the password.

See `ONBOARDING-CHECKLIST.md` for the repeatable process.

## 8. Print QR codes

1. Log in as the cafe owner.
2. Open **QR codes**.
3. Print the sheet or download individual PNGs.
4. Place one QR on each table.

Keep table numbers stable. Do not delete and recreate the same table number unless you want to replace its QR code.

## 9. Test a customer order

1. Open the cafe menu link, for example `https://your-site.com/#lakeside-cafe-table-3`.
2. Add items, open the cart, and send the order.
3. Confirm the WhatsApp message opens with the cafe name, table, items, options, notes, and total.
4. Confirm the order appears in `owner.html → Orders`.
5. Submit feedback from the thank-you page and confirm it appears in **Feedback**.

## 10. Optional: automatic subscription pausing

By default, `cafe_is_public()` already hides a menu after the paid date plus the configured grace days. To physically set expired cafes to paused:

1. Enable the `pg_cron` extension in Supabase.
2. Uncomment the `cron.schedule` block near the end of `sql/001_full_setup.sql`.
3. Run that block in SQL Editor.

## 11. Backups

Use Supabase Dashboard → Database → Backups and enable scheduled backups on a paid plan. Also export orders/feedback CSVs from the owner dashboard before major changes.

See `LIMITATIONS.md` for the backup and growth plan.

## Common problems

- **Blank page / config toast**: `assets/config.js` still has placeholders.
- **No menu items**: cafe is paused, subscription expired, or the menu is empty.
- **Login redirects to the wrong dashboard**: the profile role is wrong; fix it as super admin.
- **Staff cannot see feedback/settings**: expected. Staff can only use Overview and Orders.
- **Order saved but WhatsApp did not open**: browser popup blocker. Use the thank-you page's **Open WhatsApp again** button.
- **RLS permission error**: confirm you ran the full migration and signed in with the correct user.
