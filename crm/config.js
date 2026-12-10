// Anvaaya CRM - site configuration. The ONLY file you edit before upload.
// Both values below are PUBLIC by design (Supabase "anon" / "publishable" key). Row Level Security in
// schema.sql decides what a signed-in user may see; the anon key alone reads nothing.
// NEVER put the service_role / secret key here - it stays on the PC in %USERPROFILE%\.anvaaya\supabase.json.
window.CRM_CONFIG = {
  // true  = preview with the anonymised sample in mock/mock-data.json (no backend, nothing is saved)
  // false = live: sign in against Supabase
  MOCK: false,
  SUPABASE_URL: 'https://gocmqvtumgyrtifivdgi.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdvY21xdnR1bWd5cnRpZml2ZGdpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4OTQzNTUsImV4cCI6MjExMjQ3MDM1NX0.ey0Z2-85r4ibbM3fOU1iSngHzVs20cBuJTvVegPCeLY',
  MOCK_DATA_URL: 'mock/mock-data.json',
  // Analytics tab (optional - these are the defaults)
  TARGETS: { mumbai: 12000, hyderabad: 8000, india: 100000 },   // lead-count targets
  DAILY_SEND_CAP: 200,         // emails a day across both mailboxes (100 + 100 once the second mailbox has ramped up)
  LEADS_PER_DAY_PLAN: 2000     // planned new leads a day
};
