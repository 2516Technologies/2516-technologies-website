// Shared Supabase client and helpers for the masterclass pages.
// The anon key is public by design; Row Level Security decides what each visitor can read.
const SUPABASE_URL = 'https://kgfmwlpqyxrvlitzjrml.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtnZm13bHBxeXhydmxpdHpqcm1sIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njg4NDQ3NTMsImV4cCI6MjA4NDQyMDc1M30.MR0zZeRdglsSrbK8jxmZL6fx79Ca4WEangbr7OARbMU';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, detectSessionInUrl: true, storageKey: 'mc-2516-auth' },
});

const MC_BASE = '/masterclass/';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showMsg(el, text, kind) {
  el.textContent = text;
  el.className = `msg show ${kind}`;
}

// Only allow redirects back into the masterclass area (no open redirects).
function safeNext(fallback) {
  const next = new URLSearchParams(location.search).get('next');
  if (!next) return fallback;
  try {
    const u = new URL(next, location.origin);
    if (u.origin === location.origin && u.pathname.startsWith(MC_BASE)) return u.pathname + u.search;
  } catch (_) { /* ignore */ }
  return fallback;
}

async function currentSession() {
  const { data } = await sb.auth.getSession();
  return data.session;
}

// Fill the nav with "Log in" or "My classes · Log out".
async function setupNav() {
  const slot = document.getElementById('nav-auth');
  if (!slot) return;
  const session = await currentSession();
  if (session) {
    slot.innerHTML = `<a href="${MC_BASE}">My classes</a><button type="button" id="logout">Log out</button>`;
    document.getElementById('logout').addEventListener('click', async () => {
      await sb.auth.signOut();
      location.href = MC_BASE;
    });
  } else {
    slot.innerHTML = `<a href="${MC_BASE}login.html">Log in</a>`;
  }
}

function formatPrice(cents) {
  return `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
}
