# Masterclass paywall: setup

**Status (Dec 7, 2026):** steps 1, 4 and 5 are done (database, live Stripe product/Payment Link/webhook, functions deployed). Still to do: function secrets (in the Supabase dashboard), file upload, auth settings, attendee invites, merge.

These steps put the masterclass behind a login at `2516technologies.com/masterclass/`. They use the Ember Vine Supabase project (`dlbzrdvsfmltpelicemp`), Stripe Payment Links and Resend. Each class costs $49 and is bought separately.

## How it works

1. A buyer clicks **Buy for $49** on `/masterclass/` and pays on a Stripe Payment Link.
2. Stripe sends the `stripe-webhook` Supabase function a `checkout.session.completed` event.
3. The function records access in `class_access` (keyed by email), creates a login if the buyer doesn't have one yet, and emails a **Set my password** link through Resend. Your username is your email.
4. The buyer sets a password and lands on `/masterclass/class.html?c=<slug>`.
5. Row Level Security only shows the class content (video ID, topics, downloads) to emails in `class_access`. The files sit in a private storage bucket, and each click gets a download link that works for 60 seconds.

Comp access (for the Dec 3 attendees, for example) goes through the `grant-access` function. Attendees get the same set-password email.

## Pages

| Page | Purpose |
|---|---|
| `masterclass/index.html` | Public catalog with a Buy button, or "Open class" for buyers |
| `masterclass/login.html` | Email + password login, plus a password-reset link |
| `masterclass/set-password.html` | Where invite and reset emails land |
| `masterclass/class.html?c=<slug>` | The paid class page |
| `masterclass/thanks.html` | Where Stripe sends buyers after paying |

Each page is plain HTML with the same header and footer, so a header change needs making in all five. The shared styles and Supabase setup are in `masterclass/assets/`.

---

## One-time setup

### 1. Database and storage (Supabase SQL editor)

Run `supabase/migrations/20261207_masterclass.sql`. It creates `classes`, `class_content`, `class_access`, the private `classes` bucket and its access rules, and the first class (`small-business-diy`).

### 2. Upload the class files

Go to Supabase → **Storage** → `classes` bucket, create a folder named `small-business-diy`, and upload the five files:

- `Small-Business-Setup-Agent.md`
- `Small-Business-DIY-Summary-Guide.pdf` and `.md`
- `Small-Business-DIY-Transcript.pdf` and `.md`

The file names must match the paths in `class_content.downloads`.

### 3. Auth settings (Supabase → Authentication)

- **URL Configuration → Site URL:** `https://www.2516technologies.com`
- **URL Configuration → Redirect URLs:** add `https://www.2516technologies.com/masterclass/**`
- **Sign In / Providers → Confirm email: ON.** This project is shared with the Ember Vine demo store, which needs public sign-up, so sign-up stays on. Email confirmation is what stops someone registering a buyer's email and getting in.
- **Email → SMTP:** set Resend as custom SMTP (host `smtp.resend.com`, port 465, user `resend`, password = a Resend API key, sender `masterclass@2516technologies.com`). Password-reset emails go through this. Supabase's built-in mailer is heavily rate-limited.

### 4. Stripe

1. Create a product, **Small Business Infrastructure: DIY Masterclass**, as a one-time $49 price.
2. Create a **Payment Link** for it:
   - **After payment:** redirect to `https://www.2516technologies.com/masterclass/thanks.html`
   - **Metadata** (under Advanced): `class_slug` = `small-business-diy`
3. Copy the link URL (`https://buy.stripe.com/...`) and its ID (`plink_...`) into the catalog:

   ```sql
   update public.classes
   set stripe_payment_link_url = 'https://buy.stripe.com/XXXX',
       stripe_payment_link_id  = 'plink_XXXX'
   where slug = 'small-business-diy';
   ```

   The Buy button stays hidden ("Available soon") until this is filled in.
4. **Developers → Webhooks → Add endpoint:**
   - URL: `https://dlbzrdvsfmltpelicemp.supabase.co/functions/v1/stripe-webhook`
   - Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`
   - Copy the **signing secret** (`whsec_...`).

Do all of this in **test mode** first and buy with card `4242 4242 4242 4242`. Repeat it in live mode once the test works.

### 5. Deploy the functions

From the repo folder, with the [Supabase CLI](https://supabase.com/docs/guides/cli):

```bash
supabase login
supabase link --project-ref dlbzrdvsfmltpelicemp

openssl rand -hex 24   # copy this somewhere safe: it is your ADMIN_SECRET

supabase secrets set \
  STRIPE_SECRET_KEY=sk_test_... \
  STRIPE_WEBHOOK_SECRET=whsec_... \
  RESEND_API_KEY=re_... \
  ADMIN_SECRET=paste_the_value_from_above \
  SITE_URL=https://www.2516technologies.com

supabase functions deploy stripe-webhook --no-verify-jwt
supabase functions deploy grant-access   --no-verify-jwt
```

`--no-verify-jwt` is needed because Stripe and your curl call don't carry a Supabase login. The Stripe signature and `ADMIN_SECRET` protect them instead.

### 6. Give the Dec 3 attendees free access

```bash
curl -X POST https://dlbzrdvsfmltpelicemp.supabase.co/functions/v1/grant-access \
  -H "x-admin-secret: YOUR_ADMIN_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"class_slug":"small-business-diy","emails":["first@example.com","second@example.com"]}'
```

Every attendee gets a set-password email. Running it twice for the same person doesn't create a duplicate. They just get another email.

### 7. YouTube

Set the video to **Unlisted** in YouTube Studio. That keeps it out of search, but anyone who has the link can still watch it.

---

## Adding the next class

1. Upload its files to a new folder in the `classes` bucket (named after the slug).
2. Insert a row into `classes` and `class_content` (copy the `small-business-diy` rows as a template).
3. Create a $49 Payment Link with metadata `class_slug` = the new slug and the same thanks-page redirect. Put its URL and ID on the `classes` row.

No code changes are needed. The new class shows up on `/masterclass/` and the webhook handles it.

## Troubleshooting

- **Buyer didn't get an email:** check Supabase → Edge Functions → `stripe-webhook` → Logs, and Stripe → Webhooks → the event's response. Resend's dashboard shows whether the email went out.
- **"Unknown class" in the webhook logs:** the Payment Link is missing the `class_slug` metadata, or `stripe_payment_link_id` isn't filled in.
- **Buyer paid with a different email than their login:** add a row for the login email with the `grant-access` call above.
- **Refund:** delete the buyer's row from `class_access`.
