window.QRMENU = {
  SUPABASE_URL: 'PASTE_SUPABASE_URL_HERE',
  SUPABASE_ANON_KEY: 'PASTE_SUPABASE_PUBLISHABLE_OR_ANON_KEY_HERE',
  SITE_BASE_URL: 'PASTE_DEPLOYED_SITE_URL_HERE'
};

window.QRMENU.db = window.supabase.createClient(
  window.QRMENU.SUPABASE_URL,
  window.QRMENU.SUPABASE_ANON_KEY,
  {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  }
);
