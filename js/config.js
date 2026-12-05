const SUPABASE_CONFIG = {
  url: "https://hnywhyreineewjpizjgn.supabase.co",
  anonKey: "sb_publishable_pmrcznENzoVFoAxk7x1EOw_8Gj9OwqE",
};

const isSupabaseConfigured =
  SUPABASE_CONFIG.url.startsWith("https://") &&
  Boolean(SUPABASE_CONFIG.anonKey);

const supabaseClient =
  isSupabaseConfigured && window.supabase
    ? window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey)
    : null;
