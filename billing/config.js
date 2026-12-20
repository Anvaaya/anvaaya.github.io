// Anvaaya Billing - site configuration. Both values are PUBLIC by design (Supabase anon key, same as /crm/config.js).
// Row Level Security decides what a signed-in user may see; this key alone reads nothing.
// NEVER put the service_role / secret key here.
window.BILL_CONFIG = {
  SUPABASE_URL: 'https://gocmqvtumgyrtifivdgi.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdvY21xdnR1bWd5cnRpZml2ZGdpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4OTQzNTUsImV4cCI6MjExMjQ3MDM1NX0.ey0Z2-85r4ibbM3fOU1iSngHzVs20cBuJTvVegPCeLY'
};
