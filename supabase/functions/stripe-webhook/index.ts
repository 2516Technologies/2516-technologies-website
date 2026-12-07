// Stripe calls this after a successful checkout. Deploy with --no-verify-jwt (Stripe has no Supabase token).
import Stripe from 'npm:stripe@17';
import { admin, grantAccess } from '../_shared/access.ts';

// Only signature checking is used, so no secret API key is needed.
const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? 'sk_not_needed');
const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET')!;
const cryptoProvider = Stripe.createSubtleCryptoProvider();

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const signature = req.headers.get('stripe-signature');
  if (!signature) return new Response('Missing signature', { status: 400 });

  let event: Stripe.Event;
  try {
    const body = await req.text();
    event = await stripe.webhooks.constructEventAsync(body, signature, webhookSecret, undefined, cryptoProvider);
  } catch (err) {
    return new Response(`Bad signature: ${(err as Error).message}`, { status: 400 });
  }

  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.async_payment_succeeded') {
    return new Response('Ignored', { status: 200 });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  if (session.payment_status !== 'paid') return new Response('Not paid yet', { status: 200 });

  const email = session.customer_details?.email ?? session.customer_email;
  if (!email) return new Response('No email on session', { status: 400 });

  // Which class? Prefer the class_slug metadata on the Payment Link; fall back to the link id in the classes table.
  let classSlug = session.metadata?.class_slug ?? null;
  if (!classSlug && session.payment_link) {
    const linkId = typeof session.payment_link === 'string' ? session.payment_link : session.payment_link.id;
    const { data } = await admin.from('classes').select('slug').eq('stripe_payment_link_id', linkId).maybeSingle();
    classSlug = data?.slug ?? null;
  }
  if (!classSlug) {
    console.error('Could not tell which class was bought', session.id, session.payment_link);
    return new Response('Unknown class', { status: 400 }); // Stripe will retry; fix the link setup and it will go through
  }

  try {
    const result = await grantAccess({
      email,
      classSlug,
      source: 'stripe',
      stripeSessionId: session.id,
      amountCents: session.amount_total ?? undefined,
    });
    console.log('granted', session.id, result);
    return Response.json(result);
  } catch (err) {
    console.error('grant failed', session.id, err);
    return new Response((err as Error).message, { status: 500 }); // Stripe retries on 5xx
  }
});
