// =====================================================================
// Long-distance booth storage (Supabase). See SETUP.md for how to get these.
// The "anon public" key is meant to be in website code; it can only do what
// the rules in supabase-setup.sql allow (add booth photos, nothing else).
// Leave these empty and the long-distance booth says it isn't set up yet.
// =====================================================================
const SUPABASE_URL = "https://auzuzafbznstvkbtmkao.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF1enV6YWZiem5zdHZrYnRta2FvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxNzk2OTgsImV4cCI6MjExMjc1NTY5OH0.zDuRvG8urTKUWxzDZxbaIrYUfWSRMDjJUme7xPN-sak"; // the public "anon" key
const SUPABASE_BUCKET = "booths";
