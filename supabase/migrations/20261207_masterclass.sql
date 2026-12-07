-- 2516 Technologies masterclass paywall
-- Run once in the Supabase SQL editor for project dlbzrdvsfmltpelicemp (Ember Vine).

-- 1. Classes: the public catalog (title, price, buy link). Anyone can read it.
create table if not exists public.classes (
  slug                    text primary key,
  title                   text not null,
  blurb                   text,
  price_cents             integer not null default 4900,
  stripe_payment_link_url text,          -- https://buy.stripe.com/...
  stripe_payment_link_id  text unique,   -- plink_... (used by the webhook to know which class was bought)
  published               boolean not null default true,
  sort_order              integer not null default 0,
  created_at              timestamptz not null default now()
);

-- 2. Class content: the paid part (video, topics, downloads). Buyers only.
create table if not exists public.class_content (
  slug        text primary key references public.classes(slug) on delete cascade,
  youtube_id  text,
  topics      jsonb not null default '[]'::jsonb,  -- [{ "title": "", "text": "" }]
  big_idea    jsonb not null default '[]'::jsonb,  -- [{ "title": "", "text": "" }]
  downloads   jsonb not null default '[]'::jsonb   -- [{ "title": "", "text": "", "links": [{ "label": "PDF", "path": "slug/file.pdf" }] }]
);

-- 3. Who has access to which class. Keyed by email so access can be granted before the login exists.
create table if not exists public.class_access (
  id                bigint generated always as identity primary key,
  email             text not null,
  class_slug        text not null references public.classes(slug) on delete cascade,
  source            text not null check (source in ('stripe', 'comp')),
  stripe_session_id text unique,
  amount_cents      integer,
  created_at        timestamptz not null default now()
);
create unique index if not exists class_access_email_slug on public.class_access (lower(email), class_slug);

alter table public.classes       enable row level security;
alter table public.class_content enable row level security;
alter table public.class_access  enable row level security;

-- Helper: does the signed-in user have access to this class?
create or replace function public.has_class_access(p_slug text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.class_access a
    where a.class_slug = p_slug
      and lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
grant execute on function public.has_class_access(text) to authenticated;

drop policy if exists "catalog is public" on public.classes;
create policy "catalog is public" on public.classes
  for select to anon, authenticated using (published);

drop policy if exists "content for buyers" on public.class_content;
create policy "content for buyers" on public.class_content
  for select to authenticated using (public.has_class_access(slug));

drop policy if exists "see own access" on public.class_access;
create policy "see own access" on public.class_access
  for select to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
-- No insert/update/delete policies: only the edge functions (service role) write access rows.

-- 4. Private storage bucket for class files. Files go in a folder named after the class slug.
insert into storage.buckets (id, name, public)
values ('classes', 'classes', false)
on conflict (id) do update set public = false;

drop policy if exists "class files for buyers" on storage.objects;
create policy "class files for buyers" on storage.objects
  for select to authenticated
  using (bucket_id = 'classes' and public.has_class_access((storage.foldername(name))[1]));

-- 5. The first class.
insert into public.classes (slug, title, blurb, price_cents, sort_order)
values (
  'small-business-diy',
  'Small Business Infrastructure: DIY Masterclass',
  'See how the pieces of a small business app fit together, using Ember Vine, an invented hot sauce company, as the example. Recording, setup agent, summary guide and transcript.',
  4900,
  1
)
on conflict (slug) do nothing;

insert into public.class_content (slug, youtube_id, topics, big_idea, downloads)
values (
  'small-business-diy',
  'fTpQWKlIUnQ',
  '[
    {"title":"Plan with Claude","text":"Turn a business idea and a spreadsheet into a clear build prompt."},
    {"title":"Build the backend","text":"Set up tables, security and files in Supabase."},
    {"title":"Create the app","text":"Use Bolt to put a working storefront on top of your data."},
    {"title":"Keep and connect it","text":"Save your code in GitHub and send order emails with Resend."}
  ]'::jsonb,
  '[
    {"title":"One source of truth","text":"Products, customers and orders live in linked tables. The website only presents them."},
    {"title":"Plan in chat first","text":"Get the build prompt about 90% right in Claude before pasting it into the builder."},
    {"title":"Build, then edit outside the builder","text":"Use it for the scaffolding, move the code to GitHub, and make later changes with Claude Code."}
  ]'::jsonb,
  '[
    {"title":"Small Business Setup Agent","text":"Attach it to a Claude chat and type \"Start my setup.\"","links":[{"label":"Markdown","path":"small-business-diy/Small-Business-Setup-Agent.md"}]},
    {"title":"Summary guide","text":"Tools, costs, build steps, security essentials and Q&A.","links":[{"label":"PDF","path":"small-business-diy/Small-Business-DIY-Summary-Guide.pdf"},{"label":"Markdown","path":"small-business-diy/Small-Business-DIY-Summary-Guide.md"}]},
    {"title":"Transcript","text":"Machine transcription of the session, not yet proofread.","links":[{"label":"PDF","path":"small-business-diy/Small-Business-DIY-Transcript.pdf"},{"label":"Markdown","path":"small-business-diy/Small-Business-DIY-Transcript.md"}]}
  ]'::jsonb
)
on conflict (slug) do nothing;

-- 6. Masterclass buyers share this project's logins with the Ember Vine demo store.
--    Keep them out of the demo store's customer list (they still get a profile row).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  insert into public.profiles (user_id) values (new.id);
  if coalesce(new.raw_user_meta_data->>'source', '') <> 'masterclass' then
    insert into public.customers (first_name, last_name, email, source, user_id)
    values (coalesce(new.raw_user_meta_data->>'first_name', ''),
            coalesce(new.raw_user_meta_data->>'last_name', ''),
            coalesce(new.email, ''), 'Website signup', new.id);
  end if;
  return new;
end $function$;
