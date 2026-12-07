// Shared logic: record access to a class, create the login if needed, and email the buyer.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SITE = Deno.env.get('SITE_URL') ?? 'https://www.2516technologies.com';
const FROM = Deno.env.get('MASTERCLASS_FROM') ?? '2516 Technologies <masterclass@2516technologies.com>';
const REPLY_TO = Deno.env.get('MASTERCLASS_REPLY_TO') ?? 'mark@2516technologies.com';

export const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

export interface GrantInput {
  email: string;
  classSlug: string;
  source: 'stripe' | 'comp';
  stripeSessionId?: string;
  amountCents?: number;
}

export interface GrantResult {
  email: string;
  status: 'granted' | 'already_had_access' | 'duplicate_payment_event';
  emailed: 'invite' | 'access_added' | 'none';
}

export async function grantAccess(input: GrantInput): Promise<GrantResult> {
  const email = input.email.trim().toLowerCase();

  const { data: cls, error: clsErr } = await admin
    .from('classes').select('slug, title').eq('slug', input.classSlug).single();
  if (clsErr || !cls) throw new Error(`Unknown class: ${input.classSlug}`);

  // Already processed this exact Stripe event? Stripe retries webhooks, so stay idempotent.
  if (input.stripeSessionId) {
    const { data: dup } = await admin
      .from('class_access').select('id').eq('stripe_session_id', input.stripeSessionId).maybeSingle();
    if (dup) return { email, status: 'duplicate_payment_event', emailed: 'none' };
  }

  const { data: existing } = await admin
    .from('class_access').select('id').ilike('email', email).eq('class_slug', cls.slug).maybeSingle();

  if (!existing) {
    const { error } = await admin.from('class_access').insert({
      email,
      class_slug: cls.slug,
      source: input.source,
      stripe_session_id: input.stripeSessionId ?? null,
      amount_cents: input.amountCents ?? null,
    });
    if (error) throw new Error(`Could not record access: ${error.message}`);
  }

  // Try to create a login. If the email already has one, tell them the class was added.
  const classUrl = `${SITE}/masterclass/class.html?c=${encodeURIComponent(cls.slug)}`;
  const { data: link, error: linkErr } = await admin.auth.admin.generateLink({
    type: 'invite',
    email,
    options: { data: { source: 'masterclass' }, redirectTo: `${SITE}/masterclass/set-password.html?next=${encodeURIComponent(classUrl)}` },
  });

  if (!linkErr && link?.properties?.action_link) {
    await sendEmail(email, `Your access to ${cls.title}`, inviteHtml(cls.title, link.properties.action_link));
    return { email, status: existing ? 'already_had_access' : 'granted', emailed: 'invite' };
  }

  await sendEmail(email, `${cls.title} is in your account`, accessAddedHtml(cls.title, classUrl));
  return { email, status: existing ? 'already_had_access' : 'granted', emailed: 'access_added' };
}

async function sendEmail(to: string, subject: string, html: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, subject, html }),
  });
  if (!res.ok) throw new Error(`Resend error ${res.status}: ${await res.text()}`);
}

const shell = (body: string) => `
<div style="font-family:Inter,Arial,sans-serif;background:#fbf9f5;padding:32px 16px;color:#2b2926">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e6dfd3;border-radius:6px;padding:32px">
    <p style="font-family:Georgia,serif;font-size:13px;letter-spacing:3px;text-transform:uppercase;color:#5e6b52;margin:0 0 24px">2516 Technologies</p>
    ${body}
    <p style="font-size:13px;color:#7a746a;margin:32px 0 0">Questions? Reply to this email.</p>
  </div>
</div>`;

const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#b5654a;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:3px;font-size:14px;font-weight:600">${label}</a>`;

function inviteHtml(title: string, actionLink: string) {
  return shell(`
    <h1 style="font-family:Georgia,serif;font-weight:400;font-size:24px;margin:0 0 16px">You're in.</h1>
    <p style="font-size:15px;line-height:1.6">You now have access to <strong>${title}</strong>. Choose a password to finish setting up your login. Your username is this email address.</p>
    <p style="margin:24px 0">${button(actionLink, 'Set my password')}</p>
    <p style="font-size:13px;color:#7a746a;line-height:1.6">This link works once and expires. If it has expired, use “Forgot password” on the login page.</p>`);
}

function accessAddedHtml(title: string, classUrl: string) {
  return shell(`
    <h1 style="font-family:Georgia,serif;font-weight:400;font-size:24px;margin:0 0 16px">New class added</h1>
    <p style="font-size:15px;line-height:1.6"><strong>${title}</strong> is now in your account. Log in with your existing email and password.</p>
    <p style="margin:24px 0">${button(classUrl, 'Open the class')}</p>`);
}
