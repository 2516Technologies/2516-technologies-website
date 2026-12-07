// Give free (comp) access, e.g. to live attendees. Protected by the ADMIN_SECRET header.
// Deploy with --no-verify-jwt and call it with curl (see MASTERCLASS_SETUP.md).
import { grantAccess, type GrantResult } from '../_shared/access.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const secret = Deno.env.get('ADMIN_SECRET');
  if (!secret || req.headers.get('x-admin-secret') !== secret) {
    return new Response('Unauthorized', { status: 401 });
  }

  let body: { class_slug?: string; emails?: string[] };
  try {
    body = await req.json();
  } catch {
    return new Response('Send JSON: { "class_slug": "...", "emails": ["..."] }', { status: 400 });
  }

  const classSlug = body.class_slug;
  const emails = [...new Set((body.emails ?? []).map((e) => e.trim().toLowerCase()).filter((e) => e.includes('@')))];
  if (!classSlug || emails.length === 0) {
    return new Response('class_slug and at least one email are required', { status: 400 });
  }

  const results: (GrantResult | { email: string; error: string })[] = [];
  for (const email of emails) {
    try {
      results.push(await grantAccess({ email, classSlug, source: 'comp' }));
    } catch (err) {
      results.push({ email, error: (err as Error).message });
    }
    await new Promise((r) => setTimeout(r, 600)); // stay under Resend's rate limit
  }
  return Response.json({ class_slug: classSlug, results });
});
