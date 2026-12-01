# Client onboarding checklist

Use this every time a new cafe signs up.

## Before you start

Collect:

- Client/business name
- Owner full name
- Owner email
- Cafe name
- Permanent slug, lowercase letters/numbers/hyphens only
- WhatsApp number with country code, digits only
- Number of tables
- Plan
- Paid-until date
- Menu template choice, if not using the starter menu

Remind the client: the slug is permanent because printed QR codes depend on it.

## In the admin dashboard

1. Open `admin.html`.
2. Go to **Clients & cafes**.
3. Click **Onboard client**.
4. Fill every field.
5. Save.
6. Copy the temporary password and send it privately to the owner.

## Verify the owner account

1. Open `login.html` in a private window.
2. Log in with the owner email and temporary password.
3. Confirm the correct cafe name appears in the branch box.
4. Ask the owner to change the password under Supabase Auth or profile settings once available.

## Verify the menu

1. Open **Menu** in the owner dashboard.
2. Replace the starter items with the client's real items and prices.
3. Add Nepali names if needed.
4. Set language to English-first or Nepali-first under **Settings**.
5. Mark unavailable items as sold out instead of deleting them during the day.
6. Open the customer link and visually check a table QR link.

## Verify ordering

1. From the customer page, add an item with an option.
2. Add an item note.
3. Send the order.
4. Confirm WhatsApp opens with cafe name, table number, item names, options, note, and total.
5. Confirm the order appears instantly in the owner dashboard **Orders** tab.
6. Move the order New → Preparing → Served.

## Verify feedback

1. Open the thank-you page feedback link.
2. Submit ratings and a comment.
3. Confirm it appears in owner **Feedback**.

## Print and deliver

1. Open owner **QR codes**.
2. Print the sheet on A4 or download PNGs.
3. Laminate or place in table stands.
4. Give the owner the customer menu link and the owner login link.

## Billing and status

1. Confirm the plan and paid-until date in **Clients & cafes**.
2. Use **Mark paid** on renewal.
3. Use **Pause** only for temporary stops; customers will see a friendly paused message.
4. Use **Support** to open the cafe through super admin RLS when helping.

## Record keeping

- Save the slug and menu link in your client sheet.
- Save the plan, paid date, and table count.
- Do not save passwords in shared spreadsheets.
- Note any custom branding or opening hours.
