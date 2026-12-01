window.QRMENU = {
  SUPABASE_URL: 'https://bonokzbzykkcvelivsom.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_DyZfDzbSMypLo1Eb4_C-Xg_z_ymClIh',
  SITE_BASE_URL: 'https://qrmantraastudio.vercel.app'
};

window.QRMENU.db = window.supabase.createClient(
  window.QRMENU.SUPABASE_URL,
  window.QRMENU.SUPABASE_ANON_KEY,
  {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  }
);
